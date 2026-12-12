import { ServerRuns, retrying } from "./server-runs.js";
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
 *
 * A function declared `"durable": true` is started as a run that outlives
 * the page and is followed from anywhere: `create`, `get`, `list` (see
 * server-runs.ts).
 */
/** A call that ended with an error: the function threw, hit a limit, was
 *  cancelled, or was lost when the function runner restarted. */
export class ServerFunctionError extends Error {
    /** "error" (the function threw), "timeout", "cancelled", "call_lost",
     *  "limit_…" (which limit), "load", "not_json", "stalled", "nondeterminism". */
    code;
    /** The call's id. */
    call;
    /** The function's console output; only the app's creator receives it. */
    logs;
    /** The error's name inside the function, e.g. "TypeError". */
    errorName;
    /** The function's stack; only the app's creator receives it. */
    remoteStack;
    constructor(code, message, extra = {}) {
        super(message);
        this.name = "ServerFunctionError";
        this.code = code;
        if (extra.call !== undefined)
            this.call = extra.call;
        if (extra.logs !== undefined)
            this.logs = extra.logs;
        if (extra.name !== undefined)
            this.errorName = extra.name;
        if (extra.stack !== undefined)
            this.remoteStack = extra.stack;
    }
}
const WAIT_SECONDS = 50;
export class ServerService {
    transport;
    project;
    runs;
    constructor(transport, project) {
        this.transport = transport;
        this.project = project;
        this.runs = new ServerRuns(transport, () => this.base());
    }
    /**
     * Start a run of a durable function (declared `"durable": true`) and
     * return it at once. With an `id`, a run of that id still going is
     * answered instead of a second one being started.
     */
    create(name, opts) {
        return this.runs.create(name, opts);
    }
    /** A run by its id: after a reload, on another device. */
    get(id, init) {
        return this.runs.get(id, init);
    }
    /** This user's runs in this app, going and recently ended. */
    list(init) {
        return this.runs.list(init);
    }
    base() {
        return this.project ? `/v1/p/${encodeURIComponent(this.project)}/fn` : "/v1/fn";
    }
    /**
     * Call a function the bundle lists under `server.functions`, wait for it
     * to end and return what it returned (any JSON value). Throws
     * `ServerFunctionError` when the call fails, `APIError` when it could
     * not be started (not signed in, no such function, the platform busy).
     */
    async call(name, data, opts = {}) {
        const start = () => this.transport.fetchAuthed(`${this.base()}/run/${name.split("/").map(encodeURIComponent).join("/")}?wait=${WAIT_SECONDS}`, {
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
                try {
                    opts.onProgress?.(env.progress);
                }
                catch { /* the app's handler */ }
            }
            if (env.status !== "running")
                break;
            const id = env.call, n = env.progress_n;
            env = await this.envelope(await retrying(() => this.transport.fetchAuthed(`${this.base()}/calls/${encodeURIComponent(id)}?wait=${WAIT_SECONDS}&progress_n=${n}`, opts.signal ? { signal: opts.signal } : {}), opts.signal), id);
        }
        if (env.logs?.length) {
            try {
                opts.onLogs?.(env.logs);
            }
            catch { /* the app's handler */ }
        }
        if (env.status === "done")
            return env.result;
        const e = env.error ?? { code: env.status, message: "the call " + env.status };
        throw new ServerFunctionError(e.code, e.message, {
            call: env.call,
            ...(env.logs ? { logs: env.logs } : {}),
            ...(e.name ? { name: e.name } : {}),
            ...(e.stack ? { stack: e.stack } : {}),
        });
    }
    /** A response as a call's state, or the error it is. */
    async envelope(resp, call) {
        const text = await resp.clone().text();
        let body = {};
        try {
            body = JSON.parse(text);
        }
        catch { /* not JSON: an error below */ }
        if (typeof body.call === "string" && typeof body.status === "string" && body.code !== "call_lost") {
            return body;
        }
        if (body.code === "call_lost") {
            throw new ServerFunctionError("call_lost", typeof body.error === "string" ? body.error : "this call is gone", call ? { call } : {});
        }
        throw await this.transport.errorOf(resp);
    }
    /** This user's running calls in this app (those started by `call`). */
    async running(init) {
        const r = await this.transport.getJSON(`${this.base()}/calls`, init);
        return r.calls ?? [];
    }
    /** End a running call. False when it had already ended. */
    async cancel(id) {
        const r = await this.transport.postJSON(`${this.base()}/calls/${encodeURIComponent(id)}/cancel`, {});
        return !!r.cancelled;
    }
    /**
     * The address of a path on the app's own host, where its routes are:
     * `client.server.url("/p/42")`. Relative on the app's own page.
     */
    url(path) {
        const p = path.startsWith("/") ? path : "/" + path;
        const here = typeof location !== "undefined" ? location.origin : "";
        if (/^https:\/\/[a-z0-9-]+\.runapps\.dev$/.test(here) || /^http:\/\/[a-z0-9-]+\.localhost(:\d+)?$/.test(here))
            return here + p;
        if (!this.project)
            throw new Error("runapps: off the app's own address, server.fetch needs the client's `project` option");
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
    async fetch(path, init = {}) {
        const { auth, token: fileToken, headers, ...rest } = init;
        const h = new Headers(headers);
        if (fileToken) {
            h.set("X-RunApps-Token", fileToken);
            return fetch(this.url(path), { ...rest, headers: h });
        }
        const token = auth ? await this.transport.bearerToken() : this.transport.heldToken();
        if (token && !h.has("Authorization"))
            h.set("Authorization", `Bearer ${token}`);
        return fetch(this.url(path), { ...rest, headers: h });
    }
}
//# sourceMappingURL=server.js.map