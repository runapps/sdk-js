import { APIError } from "./errors.js";
import type { Transport } from "./transport.js";

/**
 * Server functions: code the app's creator keeps under `.private/server/`
 * in the bundle, run by the platform and never sent to a page.
 *
 *   const r = await client.server.call("score", { text });
 *
 * A call runs as the signed-in user: what the function spends on models is
 * the user's, exactly as if the page had made the calls itself. It may run
 * for a long time (up to two hours); `call` waits through that with short
 * requests, so nothing depends on one connection staying open.
 *
 *   // a long job: with a key, calling again after a reload attaches to
 *   // the run in progress instead of starting (and paying for) another
 *   const r = await client.server.call("make", { idea }, {
 *     key: "make:" + projectId,
 *     onProgress: (p) => show(p),      // what the function passed to ctx.progress()
 *   });
 *
 * Routes the bundle declares on the app's own address are ordinary URLs;
 * `client.server.fetch("/api/export?id=1")` requests one with the user's
 * token when there is one.
 */

/** A call that ended with an error: the function threw, hit a limit, was
 *  cancelled, or was lost when the function runner restarted. */
export class ServerFunctionError extends Error {
  /** "error" (the function threw), "timeout", "cancelled", "call_lost",
   *  "limit_…" (which limit), "load", "not_json", "stalled", "nondeterminism". */
  readonly code: string;
  /** The call's id. */
  readonly call?: string;
  /** The function's console output; only the app's creator receives it. */
  readonly logs?: ServerLogLine[];
  /** The error's name inside the function, e.g. "TypeError". */
  readonly errorName?: string;
  /** The function's stack; only the app's creator receives it. */
  readonly remoteStack?: string;

  constructor(code: string, message: string, extra: { call?: string; logs?: ServerLogLine[]; name?: string; stack?: string } = {}) {
    super(message);
    this.name = "ServerFunctionError";
    this.code = code;
    if (extra.call !== undefined) this.call = extra.call;
    if (extra.logs !== undefined) this.logs = extra.logs;
    if (extra.name !== undefined) this.errorName = extra.name;
    if (extra.stack !== undefined) this.remoteStack = extra.stack;
  }
}

export interface ServerLogLine {
  t: number;
  level: "log" | "warn" | "error";
  text: string;
}

export interface ServerCallOptions {
  /** Names this run: while a call with the same key is running, calling
   *  again attaches to it; once it has ended, the next caller collects its
   *  result (within an hour) and the key is free again. */
  key?: string;
  /** Receives each value the function passes to `ctx.progress()`. */
  onProgress?: (progress: unknown) => void;
  /** Receives the function's console output when the call ends. Only the
   *  app's creator gets any. */
  onLogs?: (logs: ServerLogLine[]) => void;
  /** Stops waiting. The call itself keeps running; use `cancel` to end it. */
  signal?: AbortSignal;
}

export interface ServerRunningCall {
  id: string;
  fn: string;
  key?: string;
  started_at: string;
  cost: number;
  progress?: unknown;
}

interface Envelope {
  call: string;
  status: "running" | "done" | "error" | "cancelled";
  fn?: string;
  progress?: unknown;
  progress_n: number;
  result?: unknown;
  error?: { code: string; message: string; name?: string; stack?: string };
  logs?: ServerLogLine[];
}

const WAIT_SECONDS = 50;

export class ServerService {
  constructor(
    private readonly transport: Transport,
    private readonly project?: string,
  ) {}

  private base(): string {
    return this.project ? `/v1/p/${encodeURIComponent(this.project)}/fn` : "/v1/fn";
  }

  /**
   * Call a function the bundle lists under `server.functions`, wait for it
   * to end and return what it returned (any JSON value). Throws
   * `ServerFunctionError` when the call fails, `APIError` when it could
   * not be started (not signed in, no such function, the platform busy).
   */
  async call<T = unknown>(name: string, data?: unknown, opts: ServerCallOptions = {}): Promise<T> {
    const start = () =>
      this.transport.fetchAuthed(`${this.base()}/run/${name.split("/").map(encodeURIComponent).join("/")}?wait=${WAIT_SECONDS}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ data: data === undefined ? null : data, ...(opts.key ? { key: opts.key } : {}) }),
        ...(opts.signal ? { signal: opts.signal } : {}),
      });
    // Starting again is only safe when a key makes it the same run.
    let env = await this.envelope(opts.key ? await retrying(start, opts.signal) : await start());
    let seen = 0;
    for (;;) {
      if (env.progress_n > seen && env.progress !== undefined) {
        seen = env.progress_n;
        try { opts.onProgress?.(env.progress); } catch { /* the app's handler */ }
      }
      if (env.status !== "running") break;
      const id = env.call, n = env.progress_n;
      env = await this.envelope(
        await retrying(
          () => this.transport.fetchAuthed(`${this.base()}/calls/${encodeURIComponent(id)}?wait=${WAIT_SECONDS}&progress_n=${n}`, opts.signal ? { signal: opts.signal } : {}),
          opts.signal,
        ),
        id,
      );
    }
    if (env.logs?.length) {
      try { opts.onLogs?.(env.logs); } catch { /* the app's handler */ }
    }
    if (env.status === "done") return env.result as T;
    const e = env.error ?? { code: env.status, message: "the call " + env.status };
    throw new ServerFunctionError(e.code, e.message, {
      call: env.call,
      ...(env.logs ? { logs: env.logs } : {}),
      ...(e.name ? { name: e.name } : {}),
      ...(e.stack ? { stack: e.stack } : {}),
    });
  }

  /** A response as a call's state, or the error it is. */
  private async envelope(resp: Response, call?: string): Promise<Envelope> {
    const text = await resp.clone().text();
    let body: Partial<Envelope> & { code?: string; error?: unknown } = {};
    try { body = JSON.parse(text); } catch { /* not JSON: an error below */ }
    if (typeof body.call === "string" && typeof body.status === "string" && body.code !== "call_lost") {
      return body as Envelope;
    }
    if (body.code === "call_lost") {
      throw new ServerFunctionError("call_lost", typeof body.error === "string" ? body.error : "this call is gone", call ? { call } : {});
    }
    throw await this.transport.errorOf(resp);
  }

  /** This user's running calls in this app (those started by `call`). */
  async running(init?: { signal?: AbortSignal }): Promise<ServerRunningCall[]> {
    const r = await this.transport.getJSON<{ calls: ServerRunningCall[] }>(`${this.base()}/calls`, init);
    return r.calls ?? [];
  }

  /** End a running call. False when it had already ended. */
  async cancel(id: string): Promise<boolean> {
    const r = await this.transport.postJSON<{ cancelled: boolean }>(`${this.base()}/calls/${encodeURIComponent(id)}/cancel`, {});
    return !!r.cancelled;
  }

  /**
   * The address of a path on the app's own host, where its routes are:
   * `client.server.url("/p/42")`. Relative on the app's own page.
   */
  url(path: string): string {
    const p = path.startsWith("/") ? path : "/" + path;
    const here = typeof location !== "undefined" ? location.origin : "";
    if (/^https:\/\/[a-z0-9-]+\.runapps\.dev$/.test(here) || /^http:\/\/[a-z0-9-]+\.localhost(:\d+)?$/.test(here)) return here + p;
    if (!this.project) throw new Error("runapps: off the app's own address, server.fetch needs the client's `project` option");
    const local = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(this.transport.baseURL);
    return (local ? `http://${this.project}.localhost:8080` : `https://${this.project}.runapps.dev`) + p;
  }

  /**
   * Request one of the app's routes. The user's token goes along when the
   * client already holds one, so a route with `auth: "optional"` knows the
   * user and a public one works signed out; `auth: true` signs the user in
   * first (for a route declared `auth: "required"`). `token` sends a file
   * token (`client.files.sign`) as `X-RunApps-Token`, for a route declared
   * `auth: "token"`; then no user token goes along.
   */
  async fetch(path: string, init: RequestInit & { auth?: boolean; token?: string } = {}): Promise<Response> {
    const { auth, token: fileToken, headers, ...rest } = init;
    const h = new Headers(headers);
    if (fileToken) {
      h.set("X-RunApps-Token", fileToken);
      return fetch(this.url(path), { ...rest, headers: h });
    }
    const token = auth ? await this.transport.bearerToken() : this.transport.heldToken();
    if (token && !h.has("Authorization")) h.set("Authorization", `Bearer ${token}`);
    return fetch(this.url(path), { ...rest, headers: h });
  }
}

/** Run a request again while the network or the server is briefly away
 *  (a deploy): up to about a minute. */
async function retrying(run: () => Promise<Response>, signal?: AbortSignal): Promise<Response> {
  const delays = [1000, 2000, 4000, 8000, 15000, 15000, 15000];
  for (let i = 0; ; i++) {
    try {
      const r = await run();
      if ((r.status !== 502 && r.status !== 503 && r.status !== 504) || i >= delays.length) return r;
      // A 503 that says why (the feature is off, the platform is busy) is an answer.
      const t = await r.clone().text();
      if (/"code"\s*:/.test(t)) return r;
    } catch (e) {
      if (signal?.aborted || (e instanceof Error && e.name === "AbortError") || e instanceof APIError || i >= delays.length) throw e;
    }
    await new Promise<void>((resolve, reject) => {
      const t = setTimeout(resolve, delays[i]);
      signal?.addEventListener("abort", () => { clearTimeout(t); reject(signal.reason ?? new DOMException("aborted", "AbortError")); }, { once: true });
    });
  }
}
