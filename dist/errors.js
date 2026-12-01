/**
 * APIError represents an error returned by the RunApps gateway.
 *
 * Use `instanceof APIError` (or check `name === "APIError"`) to distinguish
 * gateway errors from network / runtime errors:
 *
 * ```ts
 * try {
 *   await client.chat.create({ model: "...", messages: [...] });
 * } catch (e) {
 *   if (e instanceof APIError) {
 *     console.error(`API ${e.statusCode}: ${e.message}`);
 *   } else {
 *     throw e;
 *   }
 * }
 * ```
 */
export class APIError extends Error {
    statusCode;
    type;
    /** The body's machine-readable `code` when it has one, e.g. "busy",
     *  "feature_not_enabled" (assets.verify). */
    code;
    /** Seconds to wait before retrying, from a 429's `retry_after` or
     *  `Retry-After`. */
    retryAfter;
    /** Set when polling an async job gave up on this error: the job may
     *  still be running (and billed) on the gateway, so resume polling it
     *  by this id (`getAsyncStatus`, `video.wait`). Network errors thrown
     *  by a poll carry it too. */
    jobId;
    constructor(statusCode, type, message, code, retryAfter) {
        super(`runapps: ${statusCode} ${type}: ${message}`);
        this.name = "APIError";
        this.statusCode = statusCode;
        this.type = type;
        if (code !== undefined)
            this.code = code;
        if (retryAfter !== undefined)
            this.retryAfter = retryAfter;
    }
}
//# sourceMappingURL=errors.js.map