export interface PollRetryOptions {
    /** Waits between consecutive failed polls; the last repeats. */
    delaysMs: number[];
    /** Give up after this many failures in a row. */
    maxFailures: number;
    /** ...or once failures have lasted this long without a success. */
    maxFailingMs: number;
    /** Longest wait honoured from a 429's retry-after. */
    maxRetryAfterMs: number;
}
export declare const DEFAULT_POLL_RETRY: PollRetryOptions;
/** Network errors (fetch's TypeError), 5xx and 429 are worth retrying;
 *  aborts and every other 4xx are not. */
export declare function isTransient(e: unknown): boolean;
/**
 * Runs `poll` until it succeeds, retrying transient failures with
 * backoff (a 429's `retryAfter` when it has one). Throws the last error
 * once the failures run out, and at once for anything not transient.
 * Every error but an abort gets `jobId`, so the caller can resume
 * polling the job that is still running on the gateway.
 */
export declare function pollWithRetry<T>(jobId: string, poll: () => Promise<T>, signal?: AbortSignal, opts?: PollRetryOptions): Promise<T>;
//# sourceMappingURL=poll.d.ts.map