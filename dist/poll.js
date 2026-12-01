// One status poll of an async job, retried through transient failures.
//
// A job keeps running (and is billed) on the gateway whatever happens to
// one poll, so a network blip, a 5xx or a 429 must not reject the whole
// generateAsync / wait / speechAsync / transcribeAsync call. Submits are
// never retried: a second submit would start a second, billed job.
import { APIError } from "./errors.js";
export const DEFAULT_POLL_RETRY = {
    delaysMs: [2000, 4000, 8000, 15000],
    maxFailures: 5,
    maxFailingMs: 60_000,
    maxRetryAfterMs: 30_000,
};
/** Network errors (fetch's TypeError), 5xx and 429 are worth retrying;
 *  aborts and every other 4xx are not. */
export function isTransient(e) {
    if (e instanceof APIError)
        return e.statusCode >= 500 || e.statusCode === 429;
    if (e instanceof Error && e.name === "AbortError")
        return false;
    return e instanceof TypeError;
}
/**
 * Runs `poll` until it succeeds, retrying transient failures with
 * backoff (a 429's `retryAfter` when it has one). Throws the last error
 * once the failures run out, and at once for anything not transient.
 * Every error but an abort gets `jobId`, so the caller can resume
 * polling the job that is still running on the gateway.
 */
export async function pollWithRetry(jobId, poll, signal, opts = DEFAULT_POLL_RETRY) {
    let failures = 0;
    let failingSince = 0;
    for (;;) {
        if (signal?.aborted)
            throw abortError(signal);
        try {
            return await poll();
        }
        catch (e) {
            if (signal?.aborted || (e instanceof Error && e.name === "AbortError"))
                throw e;
            failures++;
            if (failures === 1)
                failingSince = Date.now();
            if (!isTransient(e) ||
                failures >= opts.maxFailures ||
                Date.now() - failingSince >= opts.maxFailingMs) {
                throw withJobId(e, jobId);
            }
            const ra = e instanceof APIError && e.statusCode === 429 ? e.retryAfter : undefined;
            const wait = ra !== undefined
                ? Math.min(Math.max(ra, 0) * 1000, opts.maxRetryAfterMs)
                : (opts.delaysMs[Math.min(failures - 1, opts.delaysMs.length - 1)] ?? 15000);
            await sleep(wait, signal);
        }
    }
}
function withJobId(e, jobId) {
    if (e && typeof e === "object") {
        try {
            e.jobId = jobId;
        }
        catch {
            /* frozen error object: throw it as it is */
        }
    }
    return e;
}
function abortError(signal) {
    return signal.reason ?? new DOMException("aborted", "AbortError");
}
function sleep(ms, signal) {
    return new Promise((resolve, reject) => {
        if (signal?.aborted) {
            reject(abortError(signal));
            return;
        }
        const timer = setTimeout(() => {
            signal?.removeEventListener("abort", onAbort);
            resolve();
        }, ms);
        const onAbort = () => {
            clearTimeout(timer);
            reject(abortError(signal));
        };
        signal?.addEventListener("abort", onAbort, { once: true });
    });
}
//# sourceMappingURL=poll.js.map