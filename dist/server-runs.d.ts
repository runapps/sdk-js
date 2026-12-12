import type { Transport } from "./transport.js";
/**
 * Durable runs: a server function declared `"durable": true` in
 * bundle.json, started from the page and followed from anywhere.
 *
 *   const run = await client.server.create("render", { id: "render:" + projectId, params: { chapter } });
 *   for await (const ev of run.subscribe()) {
 *     if (ev.type === "wait_started") showApproval(ev.stepName, ev.eventType);
 *     if (ev.type === "workflow_paused") askToTopUp();
 *   }
 *   const { status, output, error } = await run.status();
 *
 * A run outlives the page, a reload, the device and a restart of the
 * platform: `client.server.get(id)` finds it again, `list()` lists them.
 * While it waits (`step.waitForEvent`) the page answers with `sendEvent`;
 * when the balance or its spending limit stops it, `resume()` lets it go
 * on; when it fails, `retry()` runs the failed step again. `pause()` and
 * `resume()` stop and restart it on the user's word.
 */
/** Where a run stands. `waiting`: in a sleep or waiting for an event;
 *  `waitingForPause`: `pause()` was asked for and what the run has in hand
 *  is finishing; `paused`: standing still — paused by its user, or stopped
 *  by the balance or its spending limit, see `paused.reason`. */
export type ServerRunStatusName = "running" | "waiting" | "waitingForPause" | "paused" | "complete" | "errored" | "terminated";
export interface ServerRunStep {
    /** The step's number, in the order the function reached them. */
    i: number;
    name: string;
    kind: "do" | "sleep" | "wait";
    state: "running" | "completed" | "errored" | "timed_out";
    /** Attempts so far (a `step.do` with `retries`). */
    attempts?: number;
    /** What a wait waits for. */
    eventType?: string;
    /** Unix ms. */
    start: number;
    end?: number;
    /** When a sleep ends or a wait times out, Unix ms. */
    until?: number;
    error?: {
        name: string;
        message: string;
    };
}
export interface ServerRunState {
    /** The run's id: the one the page gave `create`, or the platform's. */
    id: string;
    /** The function's name. */
    name: string;
    status: ServerRunStatusName;
    created: string;
    ended?: string;
    /** What it has spent so far, USD. */
    cost: number;
    /** Its spending limit, USD. */
    maxCost: number;
    /** The last value the function passed to `ctx.progress()`. */
    progress?: unknown;
    steps?: ServerRunStep[];
    /** Why it is paused (`user` — `pause()` —, `insufficient_funds`,
     *  `cost_limit`) and until when it can be resumed; past `until` the run
     *  fails. */
    paused?: {
        reason: string;
        message: string;
        since: string;
        until: string;
        limit?: number;
    };
    /** The events it waits for (`step.waitForEvent`). */
    waiting?: {
        step: string;
        type: string;
        since: string;
        until: string;
    }[];
    /** What the function returned, once `complete`. */
    output?: unknown;
    /** Why it ended, once `errored` or `terminated`. */
    error?: {
        code: string;
        message: string;
        name?: string;
        stack?: string;
    };
    /** `retry()` can run the failed step again. */
    retryable: boolean;
    /** The function's console output; only the app's creator receives it. */
    logs?: {
        t: number;
        level: string;
        text: string;
    }[];
}
/** One thing that happened in a run. */
export interface ServerRunEvent {
    instanceId: string;
    /** "<epoch>.<n>": a retry starts a new epoch. */
    eventId: string;
    type: "workflow_started" | "workflow_paused" | "workflow_completed" | "workflow_errored" | "workflow_terminated" | "step_started" | "step_completed" | "step_errored" | "attempt_started" | "attempt_completed" | "attempt_errored" | "sleep_started" | "sleep_completed" | "wait_started" | "wait_completed" | "wait_timed_out" | "progress" | (string & {});
    /** Unix ms. */
    timestamp: number;
    stepName?: string;
    attempt?: number;
    /** What a wait waits for. */
    eventType?: string;
    /** When a sleep ends or a wait times out, Unix ms. */
    until?: number;
    error?: {
        name: string;
        message: string;
    };
    /** `progress`: what the function passed to `ctx.progress()`;
     *  `workflow_paused`: the pause. */
    data?: unknown;
}
export interface ServerRunCreateOptions {
    /** The run's id, chosen by the page (at most 100 characters, no "/").
     *  While a run of that id is going, `create` answers it instead of
     *  starting another; once it has ended, `create` with it fails
     *  (`exists`) until the run is deleted. Without one the platform names it. */
    id?: string;
    /** What the function gets as `req.body`. */
    params?: unknown;
    /** A spending limit for this run, USD, below the one the app sets. */
    maxCost?: number;
    signal?: AbortSignal;
}
export interface ServerRunSubscribeOptions {
    /** Where an earlier subscription stopped (its `cursor`): only the events
     *  after it. Without one, every event from the start. */
    cursor?: string;
    /** Only these events: a list of types, or a test. */
    filter?: string[] | ((event: ServerRunEvent) => boolean);
    /** Stops it: `next()` then ends. */
    signal?: AbortSignal;
}
/** A run's events in order. `next()` answers at once while there are
 *  events and otherwise waits for the next one; `done` once the run has
 *  ended and every event is out. */
export interface ServerRunSubscription extends AsyncIterable<ServerRunEvent> {
    next(): Promise<IteratorResult<ServerRunEvent, undefined>>;
    /** Hand this to `subscribe({ cursor })` later (another page, after a
     *  reload) to go on from here. */
    readonly cursor: string;
    /** Stop waiting. */
    close(): void;
}
export declare class ServerRun {
    private readonly transport;
    private readonly base;
    /** The run's id. */
    readonly id: string;
    constructor(transport: Transport, base: string, 
    /** The run's id. */
    id: string);
    private path;
    /** Where it stands now. */
    status(init?: {
        signal?: AbortSignal;
    }): Promise<ServerRunState>;
    /** Follow its events: those that have happened, then each as it comes. */
    subscribe(opts?: ServerRunSubscribeOptions): ServerRunSubscription;
    /** Give a waiting `step.waitForEvent` its event. An event no wait has
     *  asked for yet is kept for the first that does (up to 20, 64 KB each). */
    sendEvent(event: {
        type: string;
        payload?: unknown;
    }): Promise<ServerRunState>;
    /** Pause it, as `instance.pause()` of Cloudflare Workflows: nothing is
     *  interrupted — what it has in hand finishes (`waitingForPause`), a sleep
     *  or a wait goes on counting — and it stands still before its next
     *  request (`paused`, reason `user`) until `resume()`. It spends nothing
     *  while paused, holds across restarts and may stay paused as long as the
     *  run may last. */
    pause(): Promise<ServerRunState>;
    /** Let a paused run go on: after `pause()`, after a top-up, or with a
     *  higher `maxCost` (up to the app's limit) when its spending limit
     *  stopped it. */
    resume(opts?: {
        maxCost?: number;
    }): Promise<ServerRunState>;
    /** Run a failed run's failed step again; what came before it is kept,
     *  not redone and not paid for again. Only while `retryable`. */
    retry(): Promise<ServerRunState>;
    /** End it. What it spent stays spent; what it wrote stays written. */
    terminate(): Promise<ServerRunState>;
    /** End it if need be and forget it: `get` and `list` no longer find it. */
    delete(): Promise<void>;
    private act;
}
/** `client.server.create`, `get` and `list`. */
export declare class ServerRuns {
    private readonly transport;
    private readonly base;
    constructor(transport: Transport, base: () => string);
    create(name: string, opts?: ServerRunCreateOptions): Promise<ServerRun>;
    /** A run by its id. Throws `APIError` (`no_run`, 404) when there is none. */
    get(id: string, init?: {
        signal?: AbortSignal;
    }): Promise<ServerRun>;
    /** This user's runs in this app, newest first: going, and ended ones for
     *  30 days unless deleted. Without `steps`, `output` or `logs`. */
    list(init?: {
        signal?: AbortSignal;
    }): Promise<ServerRunState[]>;
}
/** Ask again while the platform is briefly away (a deploy, the function
 *  runner restarting): about a minute. With `offlineOnly`, only an answer
 *  that says the request never reached the run is asked again — a lost
 *  connection may have delivered it. */
export declare function retrying(run: () => Promise<Response>, signal?: AbortSignal, offlineOnly?: boolean): Promise<Response>;
//# sourceMappingURL=server-runs.d.ts.map