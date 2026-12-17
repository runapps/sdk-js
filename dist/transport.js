import { APIError } from "./errors.js";
import { canReportUpload, report, xhrPut } from "./upload.js";
export class Transport {
    baseURL;
    apiKey;
    apiKeyResolver;
    onUnauthorized;
    peekToken;
    fetchImpl;
    nativeFetch;
    constructor(opts) {
        if (!opts.apiKey && !opts.apiKeyResolver) {
            throw new Error("RunApps: pass either `apiKey` or `apiKeyResolver` when constructing the client");
        }
        this.baseURL = opts.baseURL.replace(/\/+$/, "");
        this.apiKey = opts.apiKey;
        this.apiKeyResolver = opts.apiKeyResolver;
        this.onUnauthorized = opts.onUnauthorized;
        this.peekToken = opts.peekToken;
        // Bind to globalThis when using the platform's native fetch.
        // Without binding, `this.fetchImpl(...)` invokes with `this`
        // pointing at the Transport instance, and the browser's
        // `Window.fetch` rejects that with "Illegal invocation".
        // Caller-supplied `fetchImpl` is used as-is — they're responsible
        // for any binding their wrapper needs.
        this.fetchImpl = opts.fetchImpl ?? fetch.bind(globalThis);
        this.nativeFetch = !opts.fetchImpl;
    }
    /** Absolute URLs pass through; paths are joined to the base. The files
     *  service uses this to send file calls to the files host. */
    resolve(path) {
        return /^https?:\/\//i.test(path) ? path : this.baseURL + path;
    }
    /** A short, non-secret fingerprint of the current token, so a service
     *  can notice that the signed-in user changed and drop per-user state
     *  (the files base is derived from the user). */
    async tokenFingerprint() {
        const t = await this.resolveToken();
        if (!t)
            return "";
        let h = 0;
        for (let i = 0; i < t.length; i++)
            h = (h * 31 + t.charCodeAt(i)) | 0;
        return (h >>> 0).toString(36) + ":" + t.length;
    }
    /** Resolve the bearer token for the next request. */
    async resolveToken() {
        if (this.apiKeyResolver)
            return await this.apiKeyResolver();
        return this.apiKey ?? "";
    }
    /** The current bearer token, for connections fetch can't make (WebSocket). */
    bearerToken() {
        return this.resolveToken();
    }
    /**
     * Wrap a fetch call with single-attempt 401 retry.  `build` produces a
     * fresh RequestInit each call (so headers can re-resolve a fresh token,
     * and bodies can be re-streamed for retry).  On 401, invokes
     * `onUnauthorized()` (giving the caller a chance to invalidate cached
     * auth state) then retries once with a fresh init.  No retry if
     * `onUnauthorized` is absent or already retried.
     *
     * Requests do not set `cache`: whose answer it is lives in the
     * Authorization header, and the gateway marks every such answer
     * `no-store` or `Vary: Authorization`, so the browser keeps none for
     * someone else. Asking for `no-store` here as well (until 0.35) also
     * made Chrome forget its CORS preflights: every request of an app on
     * its own address then cost two round trips.
     */
    async fetchWithAuthRetry(path, build, send = this.fetchImpl) {
        const url = this.resolve(path);
        let resp = await send(url, await build());
        if (resp.status !== 401 || !this.onUnauthorized)
            return resp;
        try {
            await this.onUnauthorized();
        }
        catch {
            // Hook bailed out — surface the original 401.
            return resp;
        }
        resp = await send(url, await build());
        return resp;
    }
    /** POST JSON body; parse JSON response. */
    async postJSON(path, body, init) {
        const resp = await this.fetchWithAuthRetry(path, async () => ({
            method: "POST",
            headers: await this.jsonHeaders(),
            body: JSON.stringify(body),
            signal: init?.signal,
        }));
        if (!resp.ok) {
            throw await this.parseError(resp);
        }
        return (await resp.json());
    }
    /** GET path; parse JSON response. */
    async getJSON(path, init) {
        const resp = await this.fetchWithAuthRetry(path, async () => ({
            method: "GET",
            headers: await this.authHeaders(),
            signal: init?.signal,
        }));
        if (!resp.ok) {
            throw await this.parseError(resp);
        }
        return (await resp.json());
    }
    /** GET a public path: no Authorization header, so it never fetches a
     *  token — in browser sign-in mode that would send a signed-out user to
     *  the sign-in page just to read the model catalogue. */
    async getPublicJSON(path, init) {
        // A public route may show a signed-in caller more (models an admin
        // opened to them): send the token the client already holds, if any.
        let token;
        if (init?.withHeldToken) {
            try {
                token = this.peekToken ? this.peekToken() : this.apiKey;
            }
            catch {
                token = null;
            }
        }
        const resp = await this.fetchImpl(this.resolve(path), {
            method: "GET",
            ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}),
            ...(init?.signal ? { signal: init.signal } : {}),
        });
        if (!resp.ok) {
            throw await this.parseError(resp);
        }
        return (await resp.json());
    }
    /**
     * A request with the caller's token whose answer comes back as it is,
     * whatever its status: for callers that read the body of an error too
     * (server functions answer a failed call with its details). A 401 is
     * retried once after `onUnauthorized`, like every authorised request.
     */
    async fetchAuthed(path, init = {}) {
        return this.fetchWithAuthRetry(path, async () => ({
            method: init.method ?? "GET",
            headers: { ...(init.headers ?? {}), ...(await this.authHeaders()) },
            ...(init.body != null ? { body: init.body } : {}),
            ...(init.signal ? { signal: init.signal } : {}),
        }));
    }
    /** The token the client already holds, or null: never starts a sign-in. */
    heldToken() {
        try {
            return (this.peekToken ? this.peekToken() : this.apiKey) ?? null;
        }
        catch {
            return null;
        }
    }
    /** The API error a failed response describes. */
    errorOf(resp) {
        return this.parseError(resp);
    }
    /** GET path; return raw bytes + content-type (for video/audio downloads)
     *  and the ETag of those bytes, when the server sends one. */
    async getRaw(path, init) {
        const resp = await this.fetchWithAuthRetry(path, async () => {
            const headers = await this.authHeaders();
            if (init?.ifNoneMatch)
                headers["If-None-Match"] = `"${cleanETag(init.ifNoneMatch)}"`;
            return { method: "GET", headers, signal: init?.signal };
        });
        const serverTime = parseServerDate(resp.headers.get("date"));
        if (resp.status === 304) {
            const etag = cleanETag(resp.headers.get("etag")) || init?.ifNoneMatch;
            return { data: new Uint8Array(0), contentType: "", etag, notModified: true, serverTime };
        }
        if (!resp.ok) {
            throw await this.parseError(resp);
        }
        const buf = new Uint8Array(await resp.arrayBuffer());
        const contentType = resp.headers.get("content-type") ?? "";
        const etag = cleanETag(resp.headers.get("etag")) || undefined;
        return { data: buf, contentType, etag, serverTime };
    }
    /**
     * GET with no credentials, for what is public: it sends no Authorization,
     * so it neither needs a sign-in nor starts one, and is left to the
     * browser's HTTP cache (unlike the calls above, which never store).
     */
    async fetchPublic(url, init) {
        const resp = await this.fetchImpl(url, { method: "GET", ...(init?.signal ? { signal: init.signal } : {}) });
        if (!resp.ok)
            throw await this.parseError(resp);
        return resp;
    }
    /** POST a multipart/form-data body. Used by audio.transcribe and image.edit. */
    async postMultipart(path, form, init) {
        const resp = await this.fetchWithAuthRetry(path, async () => ({
            method: "POST",
            headers: await this.authHeaders(), // do NOT set Content-Type — fetch sets it with boundary
            body: form,
            signal: init?.signal,
        }));
        if (!resp.ok) {
            throw await this.parseError(resp);
        }
        return (await resp.json());
    }
    /**
     * POST JSON body; return the raw streaming Response. Used by chat
     * streaming. Caller is responsible for consuming the SSE body.
     */
    async postJSONStream(path, body, init) {
        const resp = await this.fetchWithAuthRetry(path, async () => ({
            method: "POST",
            headers: {
                ...(await this.jsonHeaders()),
                "Accept-Encoding": "identity", // SSE lines arrive immediately, no gzip
            },
            body: JSON.stringify(body),
            signal: init?.signal,
        }));
        if (!resp.ok) {
            throw await this.parseError(resp);
        }
        return resp;
    }
    /** PUT raw bytes with caller-supplied content type and headers. */
    async putBytes(path, body, opts) {
        const send = opts?.onProgress && this.nativeFetch && canReportUpload() && !isStream(body)
            ? (url, init) => xhrPut(url, { headers: init.headers, body, signal: init.signal }, opts.onProgress)
            : undefined;
        const resp = await this.fetchWithAuthRetry(path, async () => {
            const headers = {
                ...(await this.authHeaders()),
                "Content-Type": opts?.contentType ?? "application/octet-stream",
            };
            // How many bytes we are sending.  A proxy that streams request
            // bodies can pass on a body cut short by a page that went away
            // mid-upload as if it were whole; the gateway refuses a body
            // whose length does not match this (400), so a truncated file is
            // never stored.
            const size = bodyByteLength(body);
            if (size !== undefined)
                headers["X-Content-Length"] = String(size);
            if (opts?.headers)
                Object.assign(headers, opts.headers);
            return {
                method: "PUT",
                headers,
                body,
                signal: opts?.signal,
                ...(opts?.keepalive ? { keepalive: true } : {}),
            };
        }, send);
        if (!resp.ok)
            throw await this.parseError(resp);
        const total = opts?.onProgress ? bodyByteLength(body) : undefined;
        if (total !== undefined)
            report(opts?.onProgress, total, total);
        if (opts?.parse === "none")
            return undefined;
        return (await resp.json());
    }
    /** PUT to a signed address somewhere else: no credential of ours goes
     *  with it. A connection that stops moving is given up on. */
    async putSigned(url, blob, headers, opts) {
        if (this.nativeFetch && canReportUpload()) {
            return xhrPut(url, { headers, body: blob, signal: opts?.signal }, opts?.onProgress, true);
        }
        return this.fetchImpl(url, { method: "PUT", headers, body: blob, ...(opts?.signal ? { signal: opts.signal } : {}) });
    }
    /** DELETE path; parse JSON response (or no body). */
    async deletePath(path, init) {
        const resp = await this.fetchWithAuthRetry(path, async () => ({
            method: "DELETE",
            headers: await this.authHeaders(),
            signal: init?.signal,
        }));
        if (!resp.ok)
            throw await this.parseError(resp);
        if (init?.parse === "none")
            return undefined;
        return (await resp.json());
    }
    /** HEAD path; surface status + selected response headers.  Used by
     *  exists / stat where the body would just be an opaque blob. */
    async head(path, init) {
        const resp = await this.fetchWithAuthRetry(path, async () => ({
            method: "HEAD",
            headers: await this.authHeaders(),
            signal: init?.signal,
        }));
        return { status: resp.status, headers: resp.headers };
    }
    async jsonHeaders() {
        return {
            "Content-Type": "application/json",
            Authorization: `Bearer ${await this.resolveToken()}`,
        };
    }
    async authHeaders() {
        return { Authorization: `Bearer ${await this.resolveToken()}` };
    }
    async parseError(resp) {
        const text = await resp.text();
        let type = "error";
        let message = text || resp.statusText;
        let code;
        let retryAfter;
        try {
            const parsed = JSON.parse(text);
            if (parsed.type)
                type = parsed.type;
            if (parsed.message)
                message = parsed.message;
            // The gateway's usual shape: {"error": "<message>"}.
            else if (typeof parsed.error === "string" && parsed.error)
                message = parsed.error;
            if (typeof parsed.code === "string")
                code = parsed.code;
            if (typeof parsed.retry_after === "number")
                retryAfter = parsed.retry_after;
        }
        catch {
            // Body wasn't JSON — fall back to raw text.
        }
        const header = Number(resp.headers.get("Retry-After"));
        if (retryAfter === undefined && header > 0)
            retryAfter = header;
        return new APIError(resp.status, type, message, code, retryAfter);
    }
}
/**
 * The bare ETag value. A CDN that compresses the response marks the
 * ETag weak (`W/"…"`); the value is still the object's, and it is what
 * `If-Match` must carry on the next write.
 */
export function cleanETag(raw) {
    return (raw ?? "").trim().replace(/^W\//i, "").replace(/"/g, "");
}
/** The server's clock from a Date header, as ms since epoch. */
export function parseServerDate(h) {
    if (!h)
        return undefined;
    const t = Date.parse(h);
    return Number.isNaN(t) ? undefined : t;
}
/** A body that can be read once, so sent once. */
export function isStream(body) {
    return typeof ReadableStream !== "undefined" && body instanceof ReadableStream;
}
/** The byte length of a PUT body when it is known up front; undefined for
 *  streams and forms, which the browser frames itself. */
export function bodyByteLength(body) {
    if (typeof body === "string") {
        return typeof TextEncoder !== "undefined" ? new TextEncoder().encode(body).byteLength : undefined;
    }
    if (typeof Blob !== "undefined" && body instanceof Blob)
        return body.size;
    if (body instanceof ArrayBuffer)
        return body.byteLength;
    if (ArrayBuffer.isView(body))
        return body.byteLength;
    return undefined;
}
//# sourceMappingURL=transport.js.map