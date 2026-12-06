/**
 * "Report a problem": what a user of an app sends to the app's creator
 * from the badge (`client.report.open()`), or the app sends for them
 * (`client.report.send()`).
 *
 * Nothing leaves the page by itself. The SDK only REMEMBERS, in memory,
 * the last few uncaught errors of the page and the last few platform
 * calls (`ProblemRecorder`), so that a report the user decides to send
 * can say what had just happened. A report is the user's words, an
 * optional screenshot they attach and look at first, the app's version,
 * the page's path, and that record. `POST /v1/reports`, multipart.
 */

import type { RequestEndEvent, RequestErrorEvent, SDKEvents } from "./events.js";
import type { Transport } from "./transport.js";
import { SDK_VERSION } from "./version.js";

/** How many errors and how many calls are remembered. */
const KEEP = 20;
/** How long an uncaught error counts as "just now" for the badge. */
export const FRESH_ERROR_MS = 5 * 60_000;
/** The server takes a context of 64 KB; stay under it. */
const MAX_CONTEXT_BYTES = 60_000;

/** An uncaught error or unhandled rejection of the page. */
export interface RecordedError {
  /** ISO time it was last seen. */
  at: string;
  kind: "error" | "rejection";
  message: string;
  stack?: string;
  /** file:line:column, when the browser said. */
  source?: string;
  /** How many times in a row (absent: once). */
  count?: number;
}

/** A platform call that ended. */
export interface RecordedCall {
  at: string;
  capability: string;
  model: string;
  ok: boolean;
  status?: number;
  ms: number;
  error?: string;
}

/** What rides along with a report. */
export interface ReportContext {
  sdk: string;
  lang?: string;
  viewport?: [number, number];
  dpr?: number;
  online?: boolean;
  /** Seconds the page had been open. */
  open_s: number;
  errors: RecordedError[];
  calls: RecordedCall[];
}

const clip = (s: string, n: number): string => (s.length > n ? `${s.slice(0, n)}…` : s);

/**
 * URLs without their query and fragment. A stack names the page's own
 * address in every frame, an error message often names the one that
 * failed, and what follows "?" or "#" can be what the user typed, or a
 * token. The line:column a stack puts after the address stays.
 */
export function withoutQueries(text: string): string {
  return text.replace(/(\b[a-z][a-z0-9+.-]*:\/\/[^\s()?#]+)[?#][^\s()]*?(?=(?::\d+){0,2}(?:[\s()]|$))/gi, "$1");
}

/** Errors that say nothing about the app: a fetch the page itself
 *  cancelled, the layout notice every browser logs. */
function isNoise(name: string, message: string): boolean {
  return name === "AbortError" || /^ResizeObserver loop/.test(message);
}

/**
 * The page's recent trouble, kept in memory: the last uncaught errors
 * and unhandled rejections, and the last platform calls with how they
 * ended. Sent only inside a report the user chose to send.
 */
export class ProblemRecorder {
  private errors: RecordedError[] = [];
  private calls: RecordedCall[] = [];
  private lastErrorAt = 0;
  private handledAt = 0;
  private readonly startedAt = Date.now();
  private listeners = new Set<() => void>();

  /** Listen to the page's uncaught errors. Returns the way to stop. */
  watch(target: Pick<Window, "addEventListener" | "removeEventListener">): () => void {
    const onError = (e: Event) => {
      const ev = e as ErrorEvent;
      // A resource that failed to load is an Event on its element, with
      // no message: not this record's business.
      if (typeof ev.message !== "string" || !ev.message) return;
      const err = ev.error as { name?: unknown; stack?: unknown } | undefined;
      this.addError({
        kind: "error",
        name: typeof err?.name === "string" ? err.name : "",
        message: ev.message,
        ...(typeof err?.stack === "string" && { stack: err.stack }),
        ...(ev.filename && { source: `${withoutQueries(ev.filename)}:${ev.lineno ?? 0}:${ev.colno ?? 0}` }),
      });
    };
    const onRejection = (e: Event) => {
      const reason = (e as PromiseRejectionEvent).reason as unknown;
      const r = reason as { name?: unknown; message?: unknown; stack?: unknown } | undefined;
      let message: string;
      if (r && typeof r === "object" && typeof r.message === "string") message = r.message;
      else if (typeof reason === "string") message = reason;
      else {
        try {
          message = JSON.stringify(reason) ?? String(reason);
        } catch {
          message = String(reason);
        }
      }
      this.addError({
        kind: "rejection",
        name: r && typeof r === "object" && typeof r.name === "string" ? r.name : "",
        message,
        ...(r && typeof r === "object" && typeof r.stack === "string" && { stack: r.stack }),
      });
    };
    target.addEventListener("error", onError);
    target.addEventListener("unhandledrejection", onRejection);
    return () => {
      target.removeEventListener("error", onError);
      target.removeEventListener("unhandledrejection", onRejection);
    };
  }

  /** Listen to the SDK's own calls. Returns the way to stop. */
  attach(events: SDKEvents): () => void {
    const offs = [
      events.on("request:end", (e: RequestEndEvent) => {
        // File calls are many and say little when they work.
        if (e.capability === "files") return;
        this.addCall({ at: new Date().toISOString(), capability: e.capability, model: e.model, ok: true, ms: Math.round(e.latencyMs) });
      }),
      events.on("request:error", (e: RequestErrorEvent) => {
        // Apps probe for files that may not be there.
        if (e.capability === "files" && e.statusCode === 404) return;
        this.addCall({
          at: new Date().toISOString(),
          capability: e.capability,
          model: e.model,
          ok: false,
          ...(e.statusCode !== undefined && { status: e.statusCode }),
          ms: Math.round(e.latencyMs),
          error: clip(withoutQueries(e.error?.message ?? ""), 300),
        });
      }),
    ];
    return () => {
      for (const off of offs) off();
    };
  }

  /** Record an error (also what `watch` calls). */
  addError(e: { kind: "error" | "rejection"; name?: string; message: string; stack?: string; source?: string }): void {
    if (isNoise(e.name ?? "", e.message)) return;
    const message = clip(withoutQueries(e.message), 500);
    const at = new Date().toISOString();
    const last = this.errors[this.errors.length - 1];
    if (last && last.message === message && last.kind === e.kind) {
      last.count = (last.count ?? 1) + 1;
      last.at = at;
    } else {
      this.errors.push({
        at,
        kind: e.kind,
        message,
        ...(e.stack && { stack: clip(withoutQueries(e.stack), 1500) }),
        ...(e.source && { source: clip(withoutQueries(e.source), 300) }),
      });
      if (this.errors.length > KEEP) this.errors.shift();
    }
    this.lastErrorAt = Date.now();
    this.notify();
  }

  private addCall(c: RecordedCall): void {
    this.calls.push(c);
    if (this.calls.length > KEEP) this.calls.shift();
  }

  /** An uncaught error happened in the last few minutes and no report
   *  was opened since: the badge offers to report it. */
  hasFreshError(now = Date.now()): boolean {
    return this.lastErrorAt > this.handledAt && now - this.lastErrorAt < FRESH_ERROR_MS;
  }

  /** The user opened the report window (or sent one): stop offering. */
  markHandled(): void {
    this.handledAt = Date.now();
    this.notify();
  }

  /** Oldest first. */
  snapshot(): { errors: RecordedError[]; calls: RecordedCall[] } {
    return { errors: this.errors.map((e) => ({ ...e })), calls: this.calls.map((c) => ({ ...c })) };
  }

  /** What a report carries, small enough for the server to take. */
  context(): ReportContext {
    const { errors, calls } = this.snapshot();
    const w = typeof window !== "undefined" ? window : undefined;
    const nav = typeof navigator !== "undefined" ? navigator : undefined;
    const ctx: ReportContext = {
      sdk: SDK_VERSION,
      ...(nav?.language && { lang: nav.language }),
      ...(w && typeof w.innerWidth === "number" && { viewport: [w.innerWidth, w.innerHeight] as [number, number] }),
      ...(w && typeof w.devicePixelRatio === "number" && { dpr: w.devicePixelRatio }),
      ...(nav && typeof nav.onLine === "boolean" && { online: nav.onLine }),
      open_s: Math.round((Date.now() - this.startedAt) / 1000),
      errors,
      calls,
    };
    return fitContext(ctx);
  }

  onChange(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  private notify(): void {
    for (const cb of this.listeners) {
      try {
        cb();
      } catch {
        /* a listener's own trouble is not the recorder's */
      }
    }
  }
}

const byteLength = (s: string): number => (typeof TextEncoder !== "undefined" ? new TextEncoder().encode(s).length : s.length * 3);

/** Drop the oldest errors, then their stacks, then the oldest calls,
 *  until the context fits what the server takes. */
export function fitContext(ctx: ReportContext, max = MAX_CONTEXT_BYTES): ReportContext {
  const out: ReportContext = { ...ctx, errors: [...ctx.errors], calls: [...ctx.calls] };
  const tooBig = () => byteLength(JSON.stringify(out)) > max;
  while (tooBig() && out.errors.length > 3) out.errors.shift();
  if (tooBig()) out.errors = out.errors.map(({ stack: _stack, ...rest }) => rest);
  while (tooBig() && out.calls.length > 0) out.calls.shift();
  while (tooBig() && out.errors.length > 0) out.errors.shift();
  return out;
}

/** A report as `client.report.send` takes it. */
export interface ReportInput {
  /** The user's words: what went wrong. */
  message: string;
  /** A picture of the screen (JPEG, PNG or WebP), when the user attached one. */
  screenshot?: Blob;
  /** The page it is about; `location.pathname` when unsaid. */
  page?: string;
}

export interface ReportOptions {
  /** What the app calls its build ("1.4.2", a git describe…). */
  appVersion?: string;
  /** Opens the report window (the browser build wires its own). */
  openDialog?: (service: ReportService, prefill?: { message?: string }) => void;
}

/**
 * `client.report`: let the user tell the app's creator what went wrong.
 *
 * ```ts
 * client.report.open();                       // the SDK's own window
 * await client.report.send({ message: "…" }); // or the app's own form
 * ```
 */
export class ReportService {
  /** What the page remembers for a report. */
  readonly recorder: ProblemRecorder;

  constructor(
    private readonly transport: Transport,
    recorder: ProblemRecorder,
    private readonly opts: ReportOptions = {},
  ) {
    this.recorder = recorder;
  }

  /** The app's build, as the client was told. */
  get appVersion(): string {
    return this.opts.appVersion ?? "";
  }

  /** The path a report says it came from. Never the query or the hash:
   *  they can hold what the user typed. */
  page(): string {
    try {
      return typeof location !== "undefined" ? location.pathname : "";
    } catch {
      return "";
    }
  }

  /** Open the SDK's report window. Does nothing outside a browser. */
  open(prefill?: { message?: string }): void {
    this.opts.openDialog?.(this, prefill);
  }

  /** Send a report to the app's creator. Needs the app's own sign-in. */
  async send(input: ReportInput, init?: { signal?: AbortSignal }): Promise<{ id: string }> {
    const message = input.message.trim();
    if (!message) throw new Error("runapps: a report needs a message");
    const form = new FormData();
    form.append("message", message);
    form.append("app_version", this.appVersion);
    form.append("page", input.page ?? this.page());
    form.append("context", JSON.stringify(this.recorder.context()));
    if (input.screenshot) {
      const ext = input.screenshot.type === "image/png" ? "png" : input.screenshot.type === "image/webp" ? "webp" : "jpg";
      form.append("screenshot", input.screenshot, `screenshot.${ext}`);
    }
    const res = await this.transport.postMultipart<{ id: string }>("/v1/reports", form, init);
    this.recorder.markHandled();
    return res;
  }
}
