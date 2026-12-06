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
import { SDK_VERSION } from "./version.js";
/** How many errors and how many calls are remembered. */
const KEEP = 20;
/** How long an uncaught error counts as "just now" for the badge. */
export const FRESH_ERROR_MS = 5 * 60_000;
/** The server takes a context of 64 KB; stay under it. */
const MAX_CONTEXT_BYTES = 60_000;
const clip = (s, n) => (s.length > n ? `${s.slice(0, n)}…` : s);
/**
 * URLs without their query and fragment. A stack names the page's own
 * address in every frame, an error message often names the one that
 * failed, and what follows "?" or "#" can be what the user typed, or a
 * token. The line:column a stack puts after the address stays.
 */
export function withoutQueries(text) {
    return text.replace(/(\b[a-z][a-z0-9+.-]*:\/\/[^\s()?#]+)[?#][^\s()]*?(?=(?::\d+){0,2}(?:[\s()]|$))/gi, "$1");
}
/** Errors that say nothing about the app: a fetch the page itself
 *  cancelled, the layout notice every browser logs. */
function isNoise(name, message) {
    return name === "AbortError" || /^ResizeObserver loop/.test(message);
}
/**
 * The page's recent trouble, kept in memory: the last uncaught errors
 * and unhandled rejections, and the last platform calls with how they
 * ended. Sent only inside a report the user chose to send.
 */
export class ProblemRecorder {
    errors = [];
    calls = [];
    lastErrorAt = 0;
    handledAt = 0;
    startedAt = Date.now();
    listeners = new Set();
    /** Listen to the page's uncaught errors. Returns the way to stop. */
    watch(target) {
        const onError = (e) => {
            const ev = e;
            // A resource that failed to load is an Event on its element, with
            // no message: not this record's business.
            if (typeof ev.message !== "string" || !ev.message)
                return;
            const err = ev.error;
            this.addError({
                kind: "error",
                name: typeof err?.name === "string" ? err.name : "",
                message: ev.message,
                ...(typeof err?.stack === "string" && { stack: err.stack }),
                ...(ev.filename && { source: `${withoutQueries(ev.filename)}:${ev.lineno ?? 0}:${ev.colno ?? 0}` }),
            });
        };
        const onRejection = (e) => {
            const reason = e.reason;
            const r = reason;
            let message;
            if (r && typeof r === "object" && typeof r.message === "string")
                message = r.message;
            else if (typeof reason === "string")
                message = reason;
            else {
                try {
                    message = JSON.stringify(reason) ?? String(reason);
                }
                catch {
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
    attach(events) {
        const offs = [
            events.on("request:end", (e) => {
                // File calls are many and say little when they work.
                if (e.capability === "files")
                    return;
                this.addCall({ at: new Date().toISOString(), capability: e.capability, model: e.model, ok: true, ms: Math.round(e.latencyMs) });
            }),
            events.on("request:error", (e) => {
                // Apps probe for files that may not be there.
                if (e.capability === "files" && e.statusCode === 404)
                    return;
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
            for (const off of offs)
                off();
        };
    }
    /** Record an error (also what `watch` calls). */
    addError(e) {
        if (isNoise(e.name ?? "", e.message))
            return;
        const message = clip(withoutQueries(e.message), 500);
        const at = new Date().toISOString();
        const last = this.errors[this.errors.length - 1];
        if (last && last.message === message && last.kind === e.kind) {
            last.count = (last.count ?? 1) + 1;
            last.at = at;
        }
        else {
            this.errors.push({
                at,
                kind: e.kind,
                message,
                ...(e.stack && { stack: clip(withoutQueries(e.stack), 1500) }),
                ...(e.source && { source: clip(withoutQueries(e.source), 300) }),
            });
            if (this.errors.length > KEEP)
                this.errors.shift();
        }
        this.lastErrorAt = Date.now();
        this.notify();
    }
    addCall(c) {
        this.calls.push(c);
        if (this.calls.length > KEEP)
            this.calls.shift();
    }
    /** An uncaught error happened in the last few minutes and no report
     *  was opened since: the badge offers to report it. */
    hasFreshError(now = Date.now()) {
        return this.lastErrorAt > this.handledAt && now - this.lastErrorAt < FRESH_ERROR_MS;
    }
    /** The user opened the report window (or sent one): stop offering. */
    markHandled() {
        this.handledAt = Date.now();
        this.notify();
    }
    /** Oldest first. */
    snapshot() {
        return { errors: this.errors.map((e) => ({ ...e })), calls: this.calls.map((c) => ({ ...c })) };
    }
    /** What a report carries, small enough for the server to take. */
    context() {
        const { errors, calls } = this.snapshot();
        const w = typeof window !== "undefined" ? window : undefined;
        const nav = typeof navigator !== "undefined" ? navigator : undefined;
        const ctx = {
            sdk: SDK_VERSION,
            ...(nav?.language && { lang: nav.language }),
            ...(w && typeof w.innerWidth === "number" && { viewport: [w.innerWidth, w.innerHeight] }),
            ...(w && typeof w.devicePixelRatio === "number" && { dpr: w.devicePixelRatio }),
            ...(nav && typeof nav.onLine === "boolean" && { online: nav.onLine }),
            open_s: Math.round((Date.now() - this.startedAt) / 1000),
            errors,
            calls,
        };
        return fitContext(ctx);
    }
    onChange(cb) {
        this.listeners.add(cb);
        return () => this.listeners.delete(cb);
    }
    notify() {
        for (const cb of this.listeners) {
            try {
                cb();
            }
            catch {
                /* a listener's own trouble is not the recorder's */
            }
        }
    }
}
const byteLength = (s) => (typeof TextEncoder !== "undefined" ? new TextEncoder().encode(s).length : s.length * 3);
/** Drop the oldest errors, then their stacks, then the oldest calls,
 *  until the context fits what the server takes. */
export function fitContext(ctx, max = MAX_CONTEXT_BYTES) {
    const out = { ...ctx, errors: [...ctx.errors], calls: [...ctx.calls] };
    const tooBig = () => byteLength(JSON.stringify(out)) > max;
    while (tooBig() && out.errors.length > 3)
        out.errors.shift();
    if (tooBig())
        out.errors = out.errors.map(({ stack: _stack, ...rest }) => rest);
    while (tooBig() && out.calls.length > 0)
        out.calls.shift();
    while (tooBig() && out.errors.length > 0)
        out.errors.shift();
    return out;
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
    transport;
    opts;
    /** What the page remembers for a report. */
    recorder;
    constructor(transport, recorder, opts = {}) {
        this.transport = transport;
        this.opts = opts;
        this.recorder = recorder;
    }
    /** The app's build, as the client was told. */
    get appVersion() {
        return this.opts.appVersion ?? "";
    }
    /** The path a report says it came from. Never the query or the hash:
     *  they can hold what the user typed. */
    page() {
        try {
            return typeof location !== "undefined" ? location.pathname : "";
        }
        catch {
            return "";
        }
    }
    /** Open the SDK's report window. Does nothing outside a browser. */
    open(prefill) {
        this.opts.openDialog?.(this, prefill);
    }
    /** Send a report to the app's creator. Needs the app's own sign-in. */
    async send(input, init) {
        const message = input.message.trim();
        if (!message)
            throw new Error("runapps: a report needs a message");
        const form = new FormData();
        form.append("message", message);
        form.append("app_version", this.appVersion);
        form.append("page", input.page ?? this.page());
        form.append("context", JSON.stringify(this.recorder.context()));
        if (input.screenshot) {
            const ext = input.screenshot.type === "image/png" ? "png" : input.screenshot.type === "image/webp" ? "webp" : "jpg";
            form.append("screenshot", input.screenshot, `screenshot.${ext}`);
        }
        const res = await this.transport.postMultipart("/v1/reports", form, init);
        this.recorder.markHandled();
        return res;
    }
}
//# sourceMappingURL=report.js.map