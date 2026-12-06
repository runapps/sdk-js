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
import type { SDKEvents } from "./events.js";
import type { Transport } from "./transport.js";
/** How long an uncaught error counts as "just now" for the badge. */
export declare const FRESH_ERROR_MS: number;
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
/**
 * URLs without their query and fragment. A stack names the page's own
 * address in every frame, an error message often names the one that
 * failed, and what follows "?" or "#" can be what the user typed, or a
 * token. The line:column a stack puts after the address stays.
 */
export declare function withoutQueries(text: string): string;
/**
 * The page's recent trouble, kept in memory: the last uncaught errors
 * and unhandled rejections, and the last platform calls with how they
 * ended. Sent only inside a report the user chose to send.
 */
export declare class ProblemRecorder {
    private errors;
    private calls;
    private lastErrorAt;
    private handledAt;
    private readonly startedAt;
    private listeners;
    /** Listen to the page's uncaught errors. Returns the way to stop. */
    watch(target: Pick<Window, "addEventListener" | "removeEventListener">): () => void;
    /** Listen to the SDK's own calls. Returns the way to stop. */
    attach(events: SDKEvents): () => void;
    /** Record an error (also what `watch` calls). */
    addError(e: {
        kind: "error" | "rejection";
        name?: string;
        message: string;
        stack?: string;
        source?: string;
    }): void;
    private addCall;
    /** An uncaught error happened in the last few minutes and no report
     *  was opened since: the badge offers to report it. */
    hasFreshError(now?: number): boolean;
    /** The user opened the report window (or sent one): stop offering. */
    markHandled(): void;
    /** Oldest first. */
    snapshot(): {
        errors: RecordedError[];
        calls: RecordedCall[];
    };
    /** What a report carries, small enough for the server to take. */
    context(): ReportContext;
    onChange(cb: () => void): () => void;
    private notify;
}
/** Drop the oldest errors, then their stacks, then the oldest calls,
 *  until the context fits what the server takes. */
export declare function fitContext(ctx: ReportContext, max?: number): ReportContext;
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
    openDialog?: (service: ReportService, prefill?: {
        message?: string;
    }) => void;
}
/**
 * `client.report`: let the user tell the app's creator what went wrong.
 *
 * ```ts
 * client.report.open();                       // the SDK's own window
 * await client.report.send({ message: "…" }); // or the app's own form
 * ```
 */
export declare class ReportService {
    private readonly transport;
    private readonly opts;
    /** What the page remembers for a report. */
    readonly recorder: ProblemRecorder;
    constructor(transport: Transport, recorder: ProblemRecorder, opts?: ReportOptions);
    /** The app's build, as the client was told. */
    get appVersion(): string;
    /** The path a report says it came from. Never the query or the hash:
     *  they can hold what the user typed. */
    page(): string;
    /** Open the SDK's report window. Does nothing outside a browser. */
    open(prefill?: {
        message?: string;
    }): void;
    /** Send a report to the app's creator. Needs the app's own sign-in. */
    send(input: ReportInput, init?: {
        signal?: AbortSignal;
    }): Promise<{
        id: string;
    }>;
}
//# sourceMappingURL=report.d.ts.map