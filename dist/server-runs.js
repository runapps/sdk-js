import { APIError } from "./errors.js";
const WAIT_SECONDS = 50;
export class ServerRun {
    transport;
    base;
    id;
    constructor(transport, base, 
    /** The run's id. */
    id) {
        this.transport = transport;
        this.base = base;
        this.id = id;
    }
    path(suffix = "") {
        return `${this.base}/runs/${encodeURIComponent(this.id)}${suffix}`;
    }
    /** Where it stands now. */
    async status(init) {
        return answer(this.transport, await retrying(() => this.transport.fetchAuthed(this.path(), signalOf(init)), init?.signal));
    }
    /** Follow its events: those that have happened, then each as it comes. */
    subscribe(opts = {}) {
        let cursor = opts.cursor ?? "";
        let ended = false, closed = false;
        const queue = [];
        const stop = new AbortController();
        opts.signal?.addEventListener("abort", () => stop.abort(opts.signal?.reason), { once: true });
        const keep = typeof opts.filter === "function" ? opts.filter
            : opts.filter ? ((list) => (e) => list.includes(e.type))(opts.filter)
                : () => true;
        const fetchMore = async () => {
            const q = `?cursor=${encodeURIComponent(cursor)}&wait=${WAIT_SECONDS}`;
            const r = await answer(this.transport, await retrying(() => this.transport.fetchAuthed(this.path("/events" + q), { signal: stop.signal }), stop.signal));
            for (const e of r.events) {
                const ev = { instanceId: this.id, ...e };
                if (keep(ev))
                    queue.push(ev);
            }
            cursor = r.cursor;
            ended = r.done;
        };
        const sub = {
            get cursor() { return cursor; },
            close() { closed = true; stop.abort(); },
            async next() {
                for (;;) {
                    if (queue.length)
                        return { done: false, value: queue.shift() };
                    if (ended || closed || stop.signal.aborted)
                        return { done: true, value: undefined };
                    try {
                        await fetchMore();
                    }
                    catch (e) {
                        if (closed || stop.signal.aborted)
                            return { done: true, value: undefined };
                        throw e;
                    }
                }
            },
            [Symbol.asyncIterator]() {
                return { next: () => sub.next(), return: async () => { sub.close(); return { done: true, value: undefined }; } };
            },
        };
        return sub;
    }
    /** Give a waiting `step.waitForEvent` its event. An event no wait has
     *  asked for yet is kept for the first that does (up to 20, 64 KB each). */
    async sendEvent(event) {
        return this.act("/events", { type: event.type, payload: event.payload ?? null });
    }
    /** Pause it, as `instance.pause()` of Cloudflare Workflows: nothing is
     *  interrupted — what it has in hand finishes (`waitingForPause`), a sleep
     *  or a wait goes on counting — and it stands still before its next
     *  request (`paused`, reason `user`) until `resume()`. It spends nothing
     *  while paused, holds across restarts and may stay paused as long as the
     *  run may last. */
    async pause() {
        return this.act("/pause", {});
    }
    /** Let a paused run go on: after `pause()`, after a top-up, or with a
     *  higher `maxCost` (up to the app's limit) when its spending limit
     *  stopped it. */
    async resume(opts = {}) {
        return this.act("/resume", opts.maxCost !== undefined ? { maxCost: opts.maxCost } : {});
    }
    /** Run a failed run's failed step again; what came before it is kept,
     *  not redone and not paid for again. Only while `retryable`. */
    async retry() {
        return this.act("/retry", {});
    }
    /** End it. What it spent stays spent; what it wrote stays written. */
    async terminate() {
        return this.act("/terminate", {});
    }
    /** End it if need be and forget it: `get` and `list` no longer find it. */
    async delete() {
        await answer(this.transport, await retrying(() => this.transport.fetchAuthed(this.path(), { method: "DELETE" }), undefined, true));
    }
    async act(suffix, body) {
        // Asked again only when the platform says it never got to the run.
        const r = await retrying(() => this.transport.fetchAuthed(this.path(suffix), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }), undefined, true);
        return answer(this.transport, r);
    }
}
/** `client.server.create`, `get` and `list`. */
export class ServerRuns {
    transport;
    base;
    constructor(transport, base) {
        this.transport = transport;
        this.base = base;
    }
    async create(name, opts = {}) {
        const body = JSON.stringify({
            fn: name,
            ...(opts.id !== undefined ? { id: opts.id } : {}),
            ...(opts.params !== undefined ? { params: opts.params } : {}),
            ...(opts.maxCost !== undefined ? { maxCost: opts.maxCost } : {}),
        });
        const start = () => this.transport.fetchAuthed(`${this.base()}/runs`, {
            method: "POST", headers: { "Content-Type": "application/json" }, body, ...signalOf(opts),
        });
        // Starting again is only safe when an id makes it the same run.
        const r = await answer(this.transport, await retrying(start, opts.signal, opts.id === undefined));
        return new ServerRun(this.transport, this.base(), r.id);
    }
    /** A run by its id. Throws `APIError` (`no_run`, 404) when there is none. */
    async get(id, init) {
        const run = new ServerRun(this.transport, this.base(), id);
        await run.status(init);
        return run;
    }
    /** This user's runs in this app, newest first: going, and ended ones for
     *  30 days unless deleted. Without `steps`, `output` or `logs`. */
    async list(init) {
        const r = await answer(this.transport, await retrying(() => this.transport.fetchAuthed(`${this.base()}/runs`, signalOf(init)), init?.signal));
        return r.runs ?? [];
    }
}
function signalOf(init) {
    return init?.signal ? { signal: init.signal } : {};
}
async function answer(transport, resp) {
    if (!resp.ok)
        throw await transport.errorOf(resp);
    return (await resp.json());
}
/** Ask again while the platform is briefly away (a deploy, the function
 *  runner restarting): about a minute. With `offlineOnly`, only an answer
 *  that says the request never reached the run is asked again — a lost
 *  connection may have delivered it. */
export async function retrying(run, signal, offlineOnly = false) {
    const delays = [1000, 2000, 4000, 8000, 15000, 15000, 15000];
    for (let i = 0;; i++) {
        try {
            const r = await run();
            const away = offlineOnly ? r.status === 503 : r.status === 502 || r.status === 503 || r.status === 504;
            if (!away || i >= delays.length)
                return r;
            // A 503 that says why (the feature is off, the platform is busy) is an answer.
            const t = await r.clone().text();
            if (/"code"\s*:/.test(t))
                return r;
        }
        catch (e) {
            if (offlineOnly || signal?.aborted || (e instanceof Error && e.name === "AbortError") || e instanceof APIError || i >= delays.length)
                throw e;
        }
        await new Promise((resolve, reject) => {
            const t = setTimeout(resolve, delays[i]);
            signal?.addEventListener("abort", () => { clearTimeout(t); reject(signal.reason ?? new DOMException("aborted", "AbortError")); }, { once: true });
        });
    }
}
//# sourceMappingURL=server-runs.js.map