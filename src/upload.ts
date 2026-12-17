// Sending bytes: upload progress, and large files that go straight to the
// storage near the user instead of through the platform's server.

import { APIError } from "./errors.js";

/** What `onProgress` is told: bytes sent so far, of how many. */
export interface UploadProgress {
  loaded: number;
  total: number;
}

export type OnUploadProgress = (p: UploadProgress) => void;

/** No byte leaves for this long: the connection is taken for dead. */
const STALL_MS = 30_000;
/** All bytes are out; the answer may take this long. */
const ANSWER_MS = 120_000;

/** Whether this runtime can tell how much of a body has been sent
 *  (`fetch` cannot). */
export function canReportUpload(): boolean {
  return typeof XMLHttpRequest !== "undefined";
}

function abortError(signal?: AbortSignal | null): unknown {
  return signal?.reason ?? new DOMException("The operation was aborted.", "AbortError");
}

/** `fetch` for a PUT, over XMLHttpRequest: the same answer and the same
 *  errors, with the progress of the body. `stall` gives up on a
 *  connection that no longer moves. */
export function xhrPut(
  url: string,
  init: { headers: Record<string, string>; body: BodyInit; signal?: AbortSignal | null },
  onProgress?: OnUploadProgress,
  stall = false,
): Promise<Response> {
  return new Promise((resolve, reject) => {
    if (init.signal?.aborted) return reject(abortError(init.signal));
    const xhr = new XMLHttpRequest();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const watch = (ms: number) => {
      if (!stall) return;
      clearTimeout(timer);
      timer = setTimeout(() => { finish(); xhr.abort(); reject(new TypeError("upload stalled")); }, ms);
    };
    const onAbort = () => { finish(); xhr.abort(); reject(abortError(init.signal)); };
    const finish = () => {
      clearTimeout(timer);
      init.signal?.removeEventListener("abort", onAbort);
    };
    xhr.open("PUT", url);
    for (const [k, v] of Object.entries(init.headers)) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) => {
      watch(STALL_MS);
      report(onProgress, e.loaded, e.total);
    };
    xhr.upload.onload = () => watch(ANSWER_MS);
    xhr.onload = () => {
      finish();
      const headers = new Headers();
      for (const line of xhr.getAllResponseHeaders().trim().split(/[\r\n]+/)) {
        const i = line.indexOf(":");
        if (i > 0) headers.append(line.slice(0, i).trim(), line.slice(i + 1).trim());
      }
      const empty = xhr.status === 204 || xhr.status === 205 || xhr.status === 304;
      resolve(new Response(empty ? null : xhr.responseText, { status: xhr.status, statusText: xhr.statusText, headers }));
    };
    xhr.onerror = () => { finish(); reject(new TypeError("Failed to fetch")); };
    init.signal?.addEventListener("abort", onAbort, { once: true });
    watch(STALL_MS);
    xhr.send(init.body as XMLHttpRequestBodyInit);
  });
}

/** An app's callback never breaks the upload it watches. */
export function report(cb: OnUploadProgress | undefined, loaded: number, total: number): void {
  if (!cb) return;
  try {
    cb({ loaded, total });
  } catch (e) {
    console.error("[runapps] onProgress threw", e);
  }
}

/** The connection failed, or a server in between did: worth asking again. */
export function isTransient(e: unknown): boolean {
  if (e instanceof APIError) return e.statusCode === 502 || e.statusCode === 503 || e.statusCode === 504;
  return e instanceof TypeError;
}

/** `fn`, tried again after each of `waits` ms while it fails in passing
 *  and `goOn` allows it. */
export async function retryTransient<T>(fn: () => Promise<T>, waits: number[], signal?: AbortSignal, goOn: () => boolean = () => true): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (i >= waits.length || signal?.aborted || !isTransient(e)) throw e;
      await new Promise<void>((resolve, reject) => {
        const onAbort = () => { clearTimeout(t); reject(abortError(signal)); };
        const t = setTimeout(() => { signal?.removeEventListener("abort", onAbort); resolve(); }, waits[i]);
        signal?.addEventListener("abort", onAbort, { once: true });
      });
      if (!goOn()) throw e;
    }
  }
}

const latest = new Map<string, number>();
let turns = 0;

/** A page's writes of one file in the order they were asked for: a write
 *  that has to be sent again is given up when a later one has begun, so
 *  that old content never lands on top of new. */
export class WriteTurn {
  private readonly n = ++turns;

  constructor(private readonly file: string) {
    latest.set(file, this.n);
  }

  /** No later write of the file has begun. */
  newest(): boolean {
    return latest.get(this.file) === this.n;
  }

  end(): void {
    if (this.newest()) latest.delete(this.file);
  }

  /** Every file whose name begins with `prefix` was written or removed. */
  static passUnder(prefix: string): void {
    for (const f of latest.keys()) if (f.startsWith(prefix)) latest.delete(f);
  }
}
