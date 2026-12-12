import type { Transport } from "./transport.js";
import { ServerRun, type ServerRunCreateOptions, type ServerRunState } from "./server-runs.js";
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
export declare class ServerFunctionError extends Error {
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
    constructor(code: string, message: string, extra?: {
        call?: string;
        logs?: ServerLogLine[];
        name?: string;
        stack?: string;
    });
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
export declare class ServerService {
    private readonly transport;
    private readonly project?;
    private readonly runs;
    constructor(transport: Transport, project?: string | undefined);
    /**
     * Start a run of a durable function (declared `"durable": true`) and
     * return it at once. With an `id`, a run of that id still going is
     * answered instead of a second one being started.
     */
    create(name: string, opts?: ServerRunCreateOptions): Promise<ServerRun>;
    /** A run by its id: after a reload, on another device. */
    get(id: string, init?: {
        signal?: AbortSignal;
    }): Promise<ServerRun>;
    /** This user's runs in this app, going and recently ended. */
    list(init?: {
        signal?: AbortSignal;
    }): Promise<ServerRunState[]>;
    private base;
    /**
     * Call a function the bundle lists under `server.functions`, wait for it
     * to end and return what it returned (any JSON value). Throws
     * `ServerFunctionError` when the call fails, `APIError` when it could
     * not be started (not signed in, no such function, the platform busy).
     */
    call<T = unknown>(name: string, data?: unknown, opts?: ServerCallOptions): Promise<T>;
    /** A response as a call's state, or the error it is. */
    private envelope;
    /** This user's running calls in this app (those started by `call`). */
    running(init?: {
        signal?: AbortSignal;
    }): Promise<ServerRunningCall[]>;
    /** End a running call. False when it had already ended. */
    cancel(id: string): Promise<boolean>;
    /**
     * The address of a path on the app's own host, where its routes are:
     * `client.server.url("/p/42")`. Relative on the app's own page.
     */
    url(path: string): string;
    /**
     * Request one of the app's routes. The user's token goes along when the
     * client already holds one, so a route with `auth: "optional"` knows the
     * user and a public one works signed out; `auth: true` signs the user in
     * first (for a route declared `auth: "required"`). `token` sends a file
     * token (`client.files.sign`) as `X-RunApps-Token`, for a route declared
     * `auth: "token"`; then no user token goes along.
     */
    fetch(path: string, init?: RequestInit & {
        auth?: boolean;
        token?: string;
    }): Promise<Response>;
}
//# sourceMappingURL=server.d.ts.map