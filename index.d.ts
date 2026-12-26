/**
 * Typed runtime event bus for SDK call telemetry.
 *
 * Every LLM-ish service method (chat, embeddings, image, audio, video)
 * emits start / streamDelta / end / error events on the
 * shared `client.events` bus so UI overlays (e.g. the bottom-right
 * identity badge with its activity ring) can render real-time state
 * without business code having to thread anything through.
 *
 * Goals:
 *   - **Typed**: handler signatures are inferred from the event name.
 *   - **Zero-cost when nobody listens**: no listeners → emit is a few
 *     property reads. The browser `EventTarget` does the heavy lifting.
 *   - **Service-agnostic**: events carry just enough context (id /
 *     model / capability / token counts) for a generic UI to render
 *     them without knowing which service fired the call.
 *
 * Why a custom wrapper instead of `EventTarget` directly:
 *   - The native API is untyped (`addEventListener("foo", anyHandler)`).
 *   - Browser CustomEvent's `detail` payload trick is awkward to read.
 *   - Subscribers want an `off()` closure, not a separate
 *     `removeEventListener` call with the same callback reference.
 */
/** Capability bucket of the calling service, mirroring /v1/models. */
type SDKCapability = "text" | "vision" | "embedding" | "image_generation" | "image_edit" | "text_to_speech" | "speech_to_text" | "video_generation"
/** Pictures taken out of a video (`video.frames`). */
 | "video_frames"
/** A realtime voice session (`client.realtime`). */
 | "realtime"
/** A platform tool call (`client.tools`, `client.web`); `model` is the tool's name. */
 | "tool"
/** A file-space call (`client.files`). Shown on the badge while in
 *  flight and on failure, but not listed or charged per call. */
 | "files";
/** Fired the moment a request hits the wire. */
interface RequestStartEvent {
    /** Stable id correlating start → end/error events for one call. */
    id: string;
    /** Model name the caller asked for (NOT the upstream id); a call that
     *  named none says "default model" until its end event, which carries
     *  the catalogue name the gateway answered with. */
    model: string;
    /** Capability bucket — drives badge icon / colour. */
    capability: SDKCapability;
    /** ms since epoch when the request left the SDK. */
    startedAt: number;
    /** `true` for stream:true requests so the UI can pre-pick the
     *  pulsing-ring animation instead of swapping mid-call. */
    streaming: boolean;
    /** For a file call: the file's name (the last part of its path). */
    target?: string;
}
/** Fired on every stream chunk that carried new content tokens. */
interface RequestStreamDeltaEvent {
    /** Matches the corresponding RequestStartEvent.id. */
    id: string;
    /** Approximate completion tokens in THIS chunk (one delta event
     *  per visible SSE chunk; usage roll-up arrives in end). */
    deltaTokens: number;
    /** Cumulative completion tokens since stream start. */
    totalTokens: number;
}
/** Fired once when the call settles successfully. */
interface RequestEndEvent {
    id: string;
    model: string;
    capability: SDKCapability;
    /** Wall-clock from start to settle. */
    latencyMs: number;
    /** Final completion tokens (matches the gateway's usage.completion_tokens
     *  when the response carries it; 0 otherwise). */
    totalTokens: number;
    /** USD cost as reported by the gateway's `usage.total_cost`. May be
     *  undefined for endpoints that don't return cost (rare). */
    costUSD?: number;
    /** OpenAI-style stop / length / tool_calls / content_filter, or
     *  undefined for non-chat endpoints. */
    finishReason?: string;
}
/** Fired once when the call fails — at start, mid-stream, or anywhere. */
interface RequestErrorEvent {
    id: string;
    model: string;
    capability: SDKCapability;
    latencyMs: number;
    /** The thrown Error (typically `APIError` with statusCode / body). */
    error: Error;
    /** HTTP status when known (forwarded from APIError when present). */
    statusCode?: number;
}
/** Compile-time map of event name → payload shape. Drives handler
 *  inference in `on()` / `emit()` so callers can't subscribe to a
 *  typo'd name or read a non-existent field. */
/** Fired whenever Sync's state, pending count or last
 *  sync time changes. See `client.sync`. */
interface SyncStateEvent {
    state: "off" | "idle" | "syncing" | "offline" | "error";
    pending: number;
    lastSyncedAt?: number;
    /** When a sync last pushed or applied data (not set by a quiet pull). */
    lastChangeAt?: number;
    error?: string;
}
/** Fired after the sync wrote remote changes into a local object store,
 *  in this tab and (through BroadcastChannel) in the app's other tabs.
 *  Re-read the store to show the new data. */
interface DbChangeEvent {
    db: string;
    store: string;
    keys: IDBValidKey[];
    cleared: boolean;
    /** "remote": another device's change, just applied locally.
     *  "tab": another tab of this browser wrote to the shared database. */
    source: "remote" | "tab";
}
/** Fired by each status poll of an async job (`image.getAsyncStatus`,
 *  `video.getStatus`), whoever drives the loop. Not a call of its own:
 *  the badge ignores it; `client.keepAwake` reads it as a sign that
 *  someone is waiting for the job. */
interface JobPollEvent {
    /** The job's id. */
    id: string;
    capability: SDKCapability;
}
interface SDKEventMap {
    "request:start": RequestStartEvent;
    "request:streamDelta": RequestStreamDeltaEvent;
    "request:end": RequestEndEvent;
    "request:error": RequestErrorEvent;
    "job:poll": JobPollEvent;
    "sync:state": SyncStateEvent;
    "db:change": DbChangeEvent;
}
/** Disposer returned by `on()` — call to unsubscribe. */
type Unsubscribe = () => void;
/**
 * Lightweight typed event bus. Backed by `EventTarget` so memory
 * leaks from un-disposed listeners surface in the standard DevTools
 * memory profile path. In Node we fall back to a plain Map<string,
 * Set<handler>> since `EventTarget` was only added in Node 15+ and we
 * still support 14 in places (the SDK targets 18+ but tests sometimes
 * stub globals).
 */
declare class SDKEvents {
    private readonly handlers;
    /**
     * Subscribe to an event. Returns a disposer; calling the disposer
     * removes the subscription. Multiple subscriptions to the same
     * event are supported.
     */
    on<K extends keyof SDKEventMap>(name: K, handler: (event: SDKEventMap[K]) => void): Unsubscribe;
    /**
     * Fire an event. Handlers run synchronously in subscription order.
     * Throws inside one handler don't prevent the others from running —
     * the bus catches and logs (console.error) so a buggy listener can't
     * take down the rest of the UI.
     */
    emit<K extends keyof SDKEventMap>(name: K, payload: SDKEventMap[K]): void;
    /** Drop all subscriptions. Tests call this between cases. */
    clear(): void;
}
/** Generate a short opaque ID for correlating start/end events.
 *  Not a UUID — sub-microsecond uniqueness within a session is
 *  enough, and we want to keep the wire log compact. */
declare function newRequestId(): string;

/**
 * In-memory session-scoped activity index — turns the raw event
 * stream from `SDKEvents` into the snapshot the badge UI reads each
 * frame: which calls are in flight, what just finished, what the
 * running session cost is.
 *
 * Memory bounded:
 *   - `active` map shrinks on every end/error (calls don't accumulate
 *     past their settle event).
 *   - `recent` is a bounded ring of the last RECENT_MAX completions.
 *   - tokens/sec windows hold only `RATE_WINDOW_MS` worth of deltas;
 *     stale samples get dropped on every push.
 *
 * Snapshot pattern (vs. emitting another event per change): the
 * badge re-renders on `requestAnimationFrame` while it's open, so
 * a pull-snapshot API matches that cadence — pushing on every
 * delta would over-paint and cost battery on token-heavy streams.
 */

/** One LLM call currently in flight. */
interface ActiveCall {
    id: string;
    model: string;
    capability: SDKCapability;
    startedAt: number;
    /** True for stream:true. Drives the pulsing-ring animation. */
    streaming: boolean;
    /** For a file call: the file's name. */
    target?: string;
    /** Cumulative completion tokens (0 until first delta). */
    tokensSoFar: number;
    /** Tokens per second over the last RATE_WINDOW_MS. 0 until the
     *  window has 2+ samples. */
    tokensPerSec: number;
    /** Internal sample buffer — exposed for tests; UI ignores. */
    rateSamples: Array<{
        t: number;
        tokens: number;
    }>;
}
/** One LLM call that already finished (success OR failure). */
interface CompletedCall {
    id: string;
    model: string;
    capability: SDKCapability;
    latencyMs: number;
    totalTokens: number;
    costUSD?: number;
    finishReason?: string;
    /** false for RequestErrorEvent settles. */
    ok: boolean;
    /** Error message when ok=false. */
    errorMessage?: string;
    /** Wall clock at settle — drives the "30s ago" relative display. */
    endedAt: number;
}
/** One such file call that has finished. */
interface FileCall {
    /** "files.put", "files.read", … */
    op: string;
    /** The file's name, when the call was about one file. */
    name?: string;
    ok: boolean;
    endedAt: number;
}
/** Running session totals — shown in the popover's footer. */
interface SessionStats {
    totalCalls: number;
    totalCostUSD: number;
    errorCount: number;
    /** Wall clock when the tracker first saw an event. Drives the
     *  "session lasted N minutes" string. */
    startedAt: number;
}
/** Pull-snapshot of the tracker — taken once per badge re-render. */
interface ActivitySnapshot {
    active: ActiveCall[];
    recent: CompletedCall[];
    session: SessionStats;
    /** Sync state, when RunApps Sync is on (see `client.sync`). */
    sync?: {
        state: "off" | "idle" | "syncing" | "offline" | "error";
        pending: number;
        lastSyncedAt?: number;
        lastChangeAt?: number;
        error?: string;
    };
    /** The page's file work: reading and writing files' content. */
    files: {
        /** In flight now. */
        active: number;
        /** The last few, newest first. */
        recent: FileCall[];
        /** When a file was last written; 0 for never. */
        lastWriteAt: number;
        /** When a file call last failed (a missing file is no failure). */
        lastErrorAt: number;
    };
    /** When a model call last failed; 0 for never. */
    lastCallErrorAt: number;
    /** A call was refused for want of balance (402) and none of its kind
     *  has gone through since. */
    needsFunds: boolean;
    /** Highest-priority status colour for the LED dot:
     *    "error"   → recent failure within ERROR_HIGHLIGHT_MS
     *    "active"  → at least one in-flight call
     *    "idle"    → nothing happening
     *  The badge's CSS uses this as a class. */
    status: "idle" | "active" | "error";
}
declare class ActivityTracker {
    private active;
    private recent;
    private session;
    /** Track most recent error wall-clock so the LED stays red for
     *  ERROR_HIGHLIGHT_MS even after the error scrolls out of recent. */
    private lastErrorAt;
    private lastCallErrorAt;
    private fileRecent;
    private lastFileWriteAt;
    private lastFileErrorAt;
    private needsFunds;
    /** "Snapshot changed" listeners. Fired AFTER every event handler
     *  runs (start / delta / end / error), letting UIs re-render in
     *  push-mode instead of polling. Without this hook, the badge's
     *  ring/LED stayed idle until the user opened the popover —
     *  events landed in the tracker but nobody told the DOM. */
    private changeListeners;
    private sync;
    /**
     * Subscribe the tracker to a bus. Returns a single disposer that
     * unsubscribes all four handlers — callers (BrowserAuth in our
     * case) attach this on construction and dispose on teardown.
     */
    attach(events: SDKEvents): () => void;
    /**
     * Subscribe to "snapshot may have changed" notifications. Fires
     * synchronously after each event handler runs — typical consumer
     * is the badge's `requestRedraw()` which coalesces multiple
     * notifications into one rAF paint.
     *
     * Returns a disposer; call to unsubscribe.
     */
    onChange(handler: () => void): () => void;
    private notify;
    /** O(active+recent) — small in practice, fine on every frame. */
    snapshot(): ActivitySnapshot;
    private onStart;
    private onDelta;
    private onEnd;
    private onError;
    private fileDone;
    /** The user went to top up: say no more until a call is refused again. */
    fundsSeen(): void;
    private pushRecent;
}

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
declare class APIError extends Error {
    readonly statusCode: number;
    readonly type: string;
    /** The body's machine-readable `code` when it has one, e.g.
     *  "unsupported_video" (video.frames). */
    readonly code?: string;
    /** Seconds to wait before retrying, from a 429's `retry_after` or
     *  `Retry-After`. */
    readonly retryAfter?: number;
    /** Set when polling an async job gave up on this error: the job may
     *  still be running (and billed) on the gateway, so resume polling it
     *  by this id (`getAsyncStatus`, `video.wait`). Network errors thrown
     *  by a poll carry it too. */
    jobId?: string;
    constructor(statusCode: number, type: string, message: string, code?: string, retryAfter?: number);
}

/** What `onProgress` is told: bytes sent so far, of how many. */
interface UploadProgress {
    loaded: number;
    total: number;
}
type OnUploadProgress = (p: UploadProgress) => void;

/**
 * Internal — shared HTTP transport used by every service. Not part of the
 * public API; do not import from outside `src/`.
 *
 * Uses the global `fetch` (Node 18+ / browsers / Deno / Bun all ship it).
 * Errors from the gateway (status >= 400) are parsed and surfaced as
 * `APIError`. Network errors propagate as the underlying fetch reject.
 */
interface TransportOptions {
    baseURL: string;
    /** Static bearer token. Required unless `apiKeyResolver` is supplied. */
    apiKey?: string;
    /** Dynamic resolver — called immediately before each request. Use this
     *  when the token is short-lived and refreshed externally (e.g. running
     *  inside an app bundle that exposes
     *  its own `getToken()`). The result is awaited per request, so
     *  the caller can return a Promise that hits a token endpoint. Wins
     *  over `apiKey` when both are supplied. */
    apiKeyResolver?: () => string | Promise<string>;
    /**
     * Hook invoked on 401 responses, *before* the request is automatically
     * retried once.  Use this to invalidate any cached token so the next
     * `apiKeyResolver` call fetches a fresh one.  Throwing here cancels
     * the retry — the original 401 propagates.
     *
     * Typical wiring (browser-auth):
     *   onUnauthorized: () => auth.invalidate()
     * which clears the in-memory + persisted token without flipping the
     * sticky "signed out" flag.  The retry's resolveToken() then triggers
     * the standard signIn() redirect-grant flow.
     */
    onUnauthorized?: () => void | Promise<void>;
    /**
     * The token the client already holds, without fetching one: for public
     * routes that show more to a known caller (the model list). Must never
     * start a sign-in. Absent: the static `apiKey`, else none.
     */
    peekToken?: () => string | null | undefined;
    /** Optional fetch override (e.g. node-fetch with custom agent). */
    fetchImpl?: typeof fetch;
}
declare class Transport {
    readonly baseURL: string;
    private readonly apiKey;
    private readonly apiKeyResolver;
    private readonly onUnauthorized;
    private readonly peekToken;
    private readonly fetchImpl;
    private readonly nativeFetch;
    constructor(opts: TransportOptions);
    /** Absolute URLs pass through; paths are joined to the base. The files
     *  service uses this to send file calls to the files host. */
    private resolve;
    /** A short, non-secret fingerprint of the current token, so a service
     *  can notice that the signed-in user changed and drop per-user state
     *  (the files base is derived from the user). */
    tokenFingerprint(): Promise<string>;
    /** Resolve the bearer token for the next request. */
    private resolveToken;
    /** The current bearer token, for connections fetch can't make (WebSocket). */
    bearerToken(): Promise<string>;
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
    private fetchWithAuthRetry;
    /** POST JSON body; parse JSON response. */
    postJSON<T>(path: string, body: unknown, init?: {
        signal?: AbortSignal;
    }): Promise<T>;
    /** GET path; parse JSON response. */
    getJSON<T>(path: string, init?: {
        signal?: AbortSignal;
    }): Promise<T>;
    /** GET a public path: no Authorization header, so it never fetches a
     *  token — in browser sign-in mode that would send a signed-out user to
     *  the sign-in page just to read the model catalogue. */
    getPublicJSON<T>(path: string, init?: {
        signal?: AbortSignal;
        withHeldToken?: boolean;
    }): Promise<T>;
    /**
     * A request with the caller's token whose answer comes back as it is,
     * whatever its status: for callers that read the body of an error too
     * (server functions answer a failed call with its details). A 401 is
     * retried once after `onUnauthorized`, like every authorised request.
     */
    fetchAuthed(path: string, init?: {
        method?: string;
        headers?: Record<string, string>;
        body?: BodyInit | null;
        signal?: AbortSignal;
    }): Promise<Response>;
    /**
     * A request with the token the client already holds, and nothing more:
     * no token is fetched, and a 401 is an error like any other, where every
     * other authorised request then starts a sign-in. For what the platform
     * does in a page by itself (the app bar): whether and when the user is
     * sent to sign in is the app's to decide, by the calls it makes.
     */
    heldJSON<T>(path: string, init?: {
        method?: string;
        body?: unknown;
        signal?: AbortSignal;
    }): Promise<T>;
    /** The token the client already holds, or null: never starts a sign-in. */
    heldToken(): string | null;
    /** The API error a failed response describes. */
    errorOf(resp: Response): Promise<APIError>;
    /** GET path; return raw bytes + content-type (for video/audio downloads)
     *  and the ETag of those bytes, when the server sends one. */
    getRaw(path: string, init?: {
        signal?: AbortSignal;
        ifNoneMatch?: string;
    }): Promise<{
        data: Uint8Array;
        contentType: string;
        etag?: string;
        notModified?: boolean;
        serverTime?: number;
    }>;
    /**
     * GET with no credentials, for what is public: it sends no Authorization,
     * so it neither needs a sign-in nor starts one, and is left to the
     * browser's HTTP cache (unlike the calls above, which never store).
     */
    fetchPublic(url: string, init?: {
        signal?: AbortSignal;
    }): Promise<Response>;
    /** POST a multipart/form-data body. Used by audio.transcribe and image.edit. */
    postMultipart<T>(path: string, form: FormData, init?: {
        signal?: AbortSignal;
    }): Promise<T>;
    /**
     * POST JSON body; return the raw streaming Response. Used by chat
     * streaming. Caller is responsible for consuming the SSE body.
     */
    postJSONStream(path: string, body: unknown, init?: {
        signal?: AbortSignal;
    }): Promise<Response>;
    /** PUT raw bytes with caller-supplied content type and headers. */
    putBytes<T>(path: string, body: BodyInit, opts?: {
        contentType?: string;
        headers?: Record<string, string>;
        signal?: AbortSignal;
        parse?: "json" | "none";
        keepalive?: boolean;
        onProgress?: OnUploadProgress;
    }): Promise<T>;
    /** PUT to a signed address somewhere else: no credential of ours goes
     *  with it. A connection that stops moving is given up on. */
    putSigned(url: string, blob: Blob, headers: Record<string, string>, opts?: {
        signal?: AbortSignal;
        onProgress?: OnUploadProgress;
    }): Promise<Response>;
    /** DELETE path; parse JSON response (or no body). */
    deletePath<T>(path: string, init?: {
        signal?: AbortSignal;
        parse?: "json" | "none";
    }): Promise<T>;
    /** HEAD path; surface status + selected response headers.  Used by
     *  exists / stat where the body would just be an opaque blob. */
    head(path: string, init?: {
        signal?: AbortSignal;
    }): Promise<{
        status: number;
        headers: Headers;
    }>;
    private jsonHeaders;
    private authHeaders;
    private parseError;
}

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

/** An uncaught error or unhandled rejection of the page. */
interface RecordedError {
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
interface RecordedCall {
    at: string;
    capability: string;
    model: string;
    ok: boolean;
    status?: number;
    ms: number;
    error?: string;
}
/** What rides along with a report. */
interface ReportContext {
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
declare function withoutQueries(text: string): string;
/**
 * The page's recent trouble, kept in memory: the last uncaught errors
 * and unhandled rejections, and the last platform calls with how they
 * ended. Sent only inside a report the user chose to send.
 */
declare class ProblemRecorder {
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
declare function fitContext(ctx: ReportContext, max?: number): ReportContext;
/** A report as `client.report.send` takes it. */
interface ReportInput {
    /** The user's words: what went wrong. */
    message: string;
    /** A picture of the screen (JPEG, PNG or WebP), when the user attached one. */
    screenshot?: Blob;
    /** The page it is about; `location.pathname` when unsaid. */
    page?: string;
}
interface ReportOptions {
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
declare class ReportService {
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

/**
 * The app bar (Dock): what the platform shows inside every app. At rest it
 * is a slim bar with three dots at one edge of the window, as at the top of
 * an iPad's apps. Resting on it (or a tap, or the keyboard) makes it a tab
 * with the nine dots of an app launcher and opens a small window there: the user's
 * favourite apps, the apps that go with this one, and at its foot the user,
 * behind whose name are reporting a problem, the calls this page has made,
 * the side the bar sits on and signing out.
 *
 * While the user types, draws or has the page full screen it is only a
 * thin line, without the dots; it is back when the pointer comes near. Until a user has
 * opened it once, in any app, a note beside it says what it is.
 *
 * The three dots are lights, one for each kind of work the page does by
 * itself: calls to models, reading and writing files, and the sync with
 * the network under it. Dark is nothing going on, blue blinking is work
 * in hand, green for a moment is done, amber is waiting (offline), red
 * is failed. The bar's edge is for what waits for the user (no balance,
 * a background run, files another app sent): amber, breathing. The
 * window names each light beside what it says now, and that is where a
 * user learns them.
 *
 * It lives in a shadow root, so neither the app's styles nor the bar's
 * reach the other.
 */

type DockPosition = "top" | "bottom" | "left" | "right";
interface DockApp {
    id: string;
    name: string;
    slug: string;
    icon?: string;
}
/** GET /v1/dock. */
interface DockData {
    /** The user's background runs of this app that wait for them. */
    runs_waiting?: number;
    position: DockPosition | "";
    /** The user has opened the bar once, or closed the note about it. */
    seen?: boolean;
    favorites: DockApp[];
    /** The last used of the others. */
    recent: DockApp[];
    current?: DockApp;
    recommended: DockApp[];
}
interface DockChange {
    star?: string;
    unstar?: string;
    order?: string[];
    position?: DockPosition;
    seen?: true;
}
/** What the bar needs of the client. */
interface DockSource {
    /** Where it sits until the user chooses. */
    position?: DockPosition | undefined;
    load(): Promise<DockData>;
    change(ch: DockChange): Promise<DockData>;
    /** Files other apps sent that this one has not taken: how many, asking
     *  the app again to take them, and hearing when that changes. */
    inbox?: {
        count(): number;
        offer(): void;
        watch(f: () => void): void;
    } | undefined;
}

/**
 * Usage carries token consumption and cost information returned with every
 * gateway response. `total_cost` is the gateway's billing total in USD —
 * always present, while token counts are only populated when the upstream
 * provider surfaces them.
 *
 * For chat completions that invoked server-executed tools (via the
 * `server_tools` field), `total_cost` includes BOTH the model's raw
 * upstream cost (summed across iterations) AND the post-markup USD price
 * of every tool invocation.  The per-tool breakdown lives in `tool_costs`
 * so callers can attribute charges without having to re-run the loop.
 */
interface Usage {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
    total_cost: number;
    tool_costs?: ToolCost[];
}
/**
 * Per-tool spend for a single chat completion that used server-executed
 * tools.  `cost` is in USD and already post-markup — it matches the
 * amount actually deducted from the user's balance for that tool's
 * invocations during the request.
 */
interface ToolCost {
    name: string;
    count: number;
    cost: number;
}

/**
 * Platform tools: tools the platform runs and bills — web search, reading
 * a web page, searching X. Call one from code (`client.tools.call`,
 * `client.web.search`, `client.web.fetch`), or let a model call them:
 * `chat.create({ platformTools: true })` adds their descriptions to the
 * request and runs what the model calls, round after round, in your page,
 * so you see every call (`onToolCall`) and they mix freely with your own
 * `tools`. The list comes from the platform (`GET /v1/tools`) and is
 * cached, so a tool the platform adds needs no new SDK.
 */
/** Names of the platform's tools today; the list itself is `tools.list()`. */
type PlatformToolName = "web_search" | "web_fetch" | "twitter_search" | (string & {});
interface PlatformTool {
    name: PlatformToolName;
    /** What the model is told. */
    description: string;
    /** JSON Schema of the arguments. */
    parameters: Record<string, unknown>;
    /** USD per call, before the app creator's fee; 0 = free. */
    price: number;
}
/** One call's answer: `content` for a model (a tool message), `data` for code. */
interface PlatformToolResult<D = unknown> {
    name: string;
    content: string;
    data: D;
    /** What the user was charged, the creator's fee included. */
    usage: {
        total_cost: number;
    };
}
interface WebSearchResult {
    title: string;
    url: string;
    /** The snippet. */
    description: string;
    /** How old the page is, as the search engine says it ("2 days ago"). */
    age?: string;
}
interface WebSearchData {
    query: string;
    results: WebSearchResult[];
}
interface WebPage {
    /** The URL after redirects. */
    url: string;
    status: number;
    content_type: string;
    title?: string;
    byline?: string;
    site_name?: string;
    /** RFC 3339, when the page says. */
    published?: string;
    /** The main content as text, links kept as "text ( url )"; the HTML with `format: "html"`. */
    text: string;
    /** Cut at `maxChars`. */
    truncated: boolean;
}
/** A platform tool call made for a model, as it starts and as it ends. */
interface PlatformToolCallEvent {
    /** The model's `tool_call_id`. */
    id: string;
    name: string;
    args: Record<string, unknown>;
    status: "running" | "done" | "error";
    /** The text the model gets (done / error). */
    content?: string;
    /** The structured result (done). */
    data?: unknown;
    /** USD charged (done). */
    cost?: number;
}
/** Which platform tools to offer a model: `true` = all of them. */
type PlatformToolsOption = true | PlatformToolName[];
declare class ToolsService {
    private readonly transport;
    private readonly events?;
    constructor(transport: Transport, events?: SDKEvents | undefined);
    /**
     * The tools the platform runs now (cached: 10 minutes in memory, an
     * hour in localStorage; `refresh: true` asks again). Needs no sign-in.
     */
    list(opts?: {
        refresh?: boolean;
        signal?: AbortSignal;
    }): Promise<PlatformTool[]>;
    /** The tools as chat `tools` entries; `which` picks them (default all). Names the platform does not offer are left out. */
    definitions(which?: PlatformToolsOption, opts?: {
        signal?: AbortSignal;
    }): Promise<ChatTool[]>;
    /** Runs one tool. Throws an `APIError` when it fails (not charged) or the balance is short (402). */
    call<D = unknown>(name: PlatformToolName, args?: Record<string, unknown>, init?: {
        signal?: AbortSignal;
    }): Promise<PlatformToolResult<D>>;
    /**
     * Answers a model's calls of platform tools, in order: one tool message
     * per call (an error becomes `[error] …` for the model to read, as a
     * failed call costs nothing). `onToolCall` sees each start and end.
     */
    runCalls(calls: ChatToolCall[], opts?: {
        onToolCall?: (ev: PlatformToolCallEvent) => void;
        signal?: AbortSignal;
    }): Promise<ChatMessage[]>;
}
/** Search and read the web from code: `client.web.search(query)`, `client.web.fetch(url)`. */
declare class WebService {
    private readonly tools;
    constructor(tools: ToolsService);
    /** Searches the web (charged per call). */
    search(query: string, opts?: {
        count?: number;
        freshness?: "day" | "week" | "month" | "year";
        signal?: AbortSignal;
    }): Promise<WebSearchResult[]>;
    /** Reads a page: its main content as text (`format: "html"` for the HTML as it is). */
    fetch(url: string, opts?: {
        format?: "text" | "html";
        maxChars?: number;
        signal?: AbortSignal;
    }): Promise<WebPage>;
}

/**
 * A single message in a chat conversation. Content is a string for plain
 * text, or an array of `ContentPart` for multi-modal messages.
 */
interface ChatMessage {
    role: "system" | "user" | "assistant" | "tool";
    content: string | ContentPart[] | null;
    name?: string;
    tool_call_id?: string;
    tool_calls?: ChatToolCall[];
    /**
     * The reasoning a thinking model returned with this assistant turn.
     * Send it back on assistant turns that made tool calls: DeepSeek in
     * thinking mode requires it for every later request in the
     * conversation. Elsewhere it is ignored.
     */
    reasoning_content?: string;
}
/** One block inside a multi-modal message content array.
 *
 * Multi-modal LLMs see content as a heterogeneous list — some mix
 * text + images (gpt-4o, claude), some accept video frames or raw
 * audio (Gemini 2.x). The shape mirrors OpenAI's chat completions
 * schema and is forwarded verbatim to the gateway; unsupported
 * variants are rejected server-side with a clear error rather than
 * silently ignored. */
type ContentPart = {
    type: "text";
    text: string;
} | {
    type: "image_url";
    image_url: {
        url: string;
        detail?: "auto" | "low" | "high";
    };
} | {
    type: "video_url";
    video_url: {
        url: string;
    };
} | {
    type: "audio_url";
    audio_url: {
        url: string;
    };
};
interface ChatTool {
    type: "function";
    function: {
        name: string;
        description?: string;
        parameters?: Record<string, unknown>;
        /**
         * Guarantee arguments that validate against `parameters` (strict tool
         * use). The schema should list `required` fields and close every
         * object with `additionalProperties: false`.
         */
        strict?: boolean;
    };
}
/**
 * Constrains the reply. `json_schema` makes the reply a JSON document
 * matching `schema` (structured outputs: on Claude it becomes
 * `output_config.format`, and objects that leave `additionalProperties`
 * unset are closed for you); `json_object` asks for any JSON object.
 */
type ChatResponseFormat = {
    type: "text";
} | {
    type: "json_object";
} | {
    type: "json_schema";
    json_schema: {
        name: string;
        description?: string;
        schema: Record<string, unknown>;
        strict?: boolean;
    };
};
interface StreamOptions {
    include_usage: boolean;
}
/**
 * Names of platform-executed tools the SDK can ask the gateway to run on
 * its behalf during a chat completion.  When you set `server_tools` on a
 * `ChatCompletionParams`, the gateway resolves each name to its tool
 * schema, sends both server tools and your own `tools` (if any) to the
 * model, then handles any server-tool calls itself — looping with the
 * model until it produces a final answer.  Your code only sees the final
 * response; you don't have to implement web search yourself.
 *
 * The whitelist is intentionally narrow.  For image, audio, file, and
 * vision generation the SDK already exposes dedicated endpoints
 * (`client.image.*`, `client.audio.*`, etc.) that callers should hit
 * directly instead of paying for an LLM-in-the-middle.  Search-class
 * tools live here because they need the model in the loop — "search →
 * read result → fetch → answer" can't be expressed as a single call.
 */
type ServerToolName = "web_search" | "web_fetch" | "twitter_search";
/**
 * One of the app's private prompts, kept out of the browser. The
 * gateway reads `<id>.md` from the app's bundle (`bundle.json` or
 * `.private/prompts/`), fills `{{var}}` placeholders from `vars`, and
 * uses the result: as the system message for chat, or as the whole
 * text for image, video and speech calls, where it takes the place of
 * `prompt` / `input`. `template` sends the text inline instead — for a
 * creator's local dev server, before a bundle exists; the gateway
 * accepts it only from the app's creator.
 */
interface PromptRef {
    id?: string;
    vars?: Record<string, unknown>;
    template?: string;
}
/**
 * What a prompt field takes: one reference, or a list of references and
 * plain texts joined in order by a blank line — a private style guide
 * followed by the user's own words, or a persona and a rules prompt kept
 * as two files. At most 16 parts.
 */
type PromptInput = PromptRef | Array<PromptRef | string>;
/** Typed constants for {@link ServerToolName} so you get autocomplete. */
declare const ServerTools: {
    readonly WebSearch: "web_search";
    readonly WebFetch: "web_fetch";
    readonly TwitterSearch: "twitter_search";
};
/** Thinking levels, lightest to deepest; `"none"` answers without thinking. */
type ReasoningEffort = "none" | "minimal" | "low" | "medium" | "high" | "xhigh" | "max";
interface ChatCompletionParams {
    /** Catalogue name; left out, the gateway runs the user's preferred
     *  model, else the platform default (`is_default` in the catalogue). */
    model?: string;
    messages: ChatMessage[];
    temperature?: number;
    top_p?: number;
    max_tokens?: number;
    stop?: string[];
    frequency_penalty?: number;
    presence_penalty?: number;
    n?: number;
    tools?: ChatTool[];
    tool_choice?: unknown;
    /** Structured outputs — see {@link ChatResponseFormat}. */
    response_format?: ChatResponseFormat;
    user?: string;
    metadata?: Record<string, unknown>;
    stream?: boolean;
    stream_options?: StreamOptions;
    /**
     * Names of platform-executed tools — the gateway will run these for
     * you and loop with the model until it produces a final answer.  Mix
     * freely with your own `tools`: the model can call either; the
     * platform handles the server ones, your code handles the rest.
     */
    server_tools?: ServerToolName[];
    /**
     * Maximum number of LLM round-trips the server-tool loop will make
     * (default 5, hard cap 10).  Only meaningful when `server_tools` is
     * set.  Tune up for chains like "search → fetch → answer", down for
     * tighter cost guarantees.
     */
    max_server_iterations?: number;
    /**
     * Platform tools run in your page (`true`: all of them, or names such
     * as `["web_search", "web_fetch"]`): their descriptions (`GET /v1/tools`,
     * cached) are added to `tools`, and whatever the model calls of them is
     * run (`client.tools.runCalls`) and fed back, round after round, until
     * it answers or calls one of your own tools. You see each call in
     * `onToolCall`; the completion's `transcript` holds every message the
     * rounds added. Not sent to the gateway.
     */
    platformTools?: PlatformToolsOption;
    /** Each platform tool call as it starts and ends (with `platformTools`). */
    onToolCall?: (ev: PlatformToolCallEvent) => void;
    /** Most rounds of platform tool calls before the model must answer (default 8). */
    maxToolRounds?: number;
    /**
     * One of the app's private prompts, kept out of the browser: the
     * gateway reads `bundle.json (or .private/prompts/)<id>.md` from the app's bundle, fills
     * `{{var}}` placeholders from `vars`, and prepends it as the system
     * message. `template` sends the text inline instead — for a creator's
     * local dev server, before a bundle exists; the gateway accepts it
     * only from the app's creator.
     */
    prompt?: PromptInput;
    /**
     * The one thinking switch, for every model that can think: `"none"`
     * answers without thinking, `"minimal"` … `"max"` thinks that hard, and
     * leaving it out takes the model's default. A level a model doesn't
     * offer becomes its nearest one; each model lists its levels and
     * default in `options.inputs.reasoning_effort` (models.list()), and
     * models that think carry the `reasoning` tag. The reasoning arrives as
     * `reasoning_content` and counts toward `max_tokens`, so leave room.
     */
    reasoning_effort?: ReasoningEffort;
    /**
     * @deprecated Use `reasoning_effort` (`"none"` to turn thinking off).
     * Still passed to the upstream as is.
     */
    thinking?: {
        type: "enabled" | "disabled" | (string & {});
        [extra: string]: unknown;
    };
    /**
     * @deprecated Use `reasoning_effort` (`"none"` off, `"high"` on).
     * Still passed to the upstream as is.
     */
    enable_thinking?: boolean;
    /** Pass-through for provider-specific knobs. */
    [extra: string]: unknown;
}
interface ChatToolCall {
    index?: number;
    id?: string;
    type?: string;
    function: {
        name: string;
        arguments: string;
    };
}
interface ChatChoiceMessage {
    role: string;
    content: string | null;
    tool_calls?: ChatToolCall[];
    /** Reasoning a thinking model produced before the answer (DeepSeek-style). */
    reasoning_content?: string;
    reasoning?: string;
}
interface ChatChoice {
    index: number;
    message: ChatChoiceMessage;
    finish_reason: string;
}
interface ChatCompletion {
    id: string;
    object: string;
    created: number;
    model: string;
    choices: ChatChoice[];
    usage: Usage;
    /**
     * With `platformTools`: every message the call added to the
     * conversation — each round's assistant reply with its tool calls and
     * the platform tools' results, ending with the last reply. Append these
     * to your history rather than the last message alone. When the last
     * reply also calls your own tools, its platform calls are already
     * answered here; answer yours after them.
     */
    transcript?: ChatMessage[];
}
interface ChatChunkDelta {
    role?: string;
    content?: string;
    tool_calls?: ChatToolCall[];
    /** Reasoning text some models stream before the answer (DeepSeek-style). */
    reasoning_content?: string;
    reasoning?: string;
}
interface ChatChunkChoice {
    index: number;
    delta: ChatChunkDelta;
    finish_reason?: string | null;
}
interface ChatCompletionChunk {
    id: string;
    object: string;
    created: number;
    model: string;
    choices: ChatChunkChoice[];
    usage?: Usage;
    /** With `platformTools`, on the last chunk: see `ChatCompletion.transcript`. */
    transcript?: ChatMessage[];
}
declare const userMessage: (content: string) => ChatMessage;
declare const systemMessage: (content: string) => ChatMessage;
declare const assistantMessage: (content: string) => ChatMessage;
declare const toolResultMessage: (toolCallId: string, content: string) => ChatMessage;
declare const userMessageParts: (...parts: ContentPart[]) => ChatMessage;
declare const textPart: (text: string) => ContentPart;
declare const imagePart: (url: string, detail?: "auto" | "low" | "high") => ContentPart;
/**
 * Video content part. Only supported by chat models whose
 * input_modalities includes `"video"` (currently Gemini 3.x). Other
 * models 400 at the gateway. URL may be http(s) or a
 * `data:video/mp4;base64,...` inline upload.
 */
declare const videoPart: (url: string) => ContentPart;
/**
 * Audio content part. Only supported by chat models whose
 * input_modalities includes `"audio"` (currently Gemini 3.x). Other
 * models 400 at the gateway. URL may be http(s) or a
 * `data:audio/wav;base64,...` inline upload.
 */
declare const audioPart: (url: string) => ContentPart;
declare class ChatService {
    private readonly transport;
    private readonly events;
    private readonly tools?;
    constructor(transport: Transport, events: SDKEvents, tools?: ToolsService | undefined);
    /**
     * Create a chat completion (non-streaming).
     *
     * Streaming is forced off — pass `stream()` instead for incremental output.
     * With `platformTools`, the platform tool rounds run first (see there).
     */
    create(params: ChatCompletionParams, init?: {
        signal?: AbortSignal;
    }): Promise<ChatCompletion>;
    private createOnce;
    /**
     * Create a streaming chat completion. Returns an async iterator over
     * `ChatCompletionChunk`. The final chunk carries `usage` (token / cost
     * totals) — `stream_options.include_usage` is set automatically.
     *
     * ```ts
     * let cost = 0;
     * for await (const chunk of client.chat.stream({ ... })) {
     *   for (const c of chunk.choices) process.stdout.write(c.delta.content ?? "");
     *   if (chunk.usage) cost = chunk.usage.total_cost;
     * }
     * ```
     *
     * Also fires `request:streamDelta` on `client.events` for each chunk
     * that carried text — drives the badge's tokens/sec rate display.
     */
    stream(params: ChatCompletionParams, init?: {
        signal?: AbortSignal;
    }): AsyncGenerator<ChatCompletionChunk, void, unknown>;
    private streamOnce;
    /** The tools offered and the loop's settings, for `platformTools`. */
    private toolSetup;
    /** One round's request: the platform tools beside the caller's, none called on the last round. */
    private roundParams;
    private createWithTools;
    private streamWithTools;
    /**
     * A completion whose answer is a JSON value matching `schema`: asks for
     * it with `response_format: json_schema` and parses the reply, also
     * when a model wraps it in a code fence or adds a trailing comma.
     * Returns the parsed value with the completion it came from.
     */
    structured<T = unknown>(params: ChatCompletionParams, schema: Record<string, unknown>, init?: {
        signal?: AbortSignal;
        name?: string;
    }): Promise<{
        value: T;
        completion: ChatCompletion;
    }>;
}
/**
 * Parses JSON the way models write it: tolerates a ```json fence, text
 * around the value, // and /* comments, trailing commas and curly quotes.
 * Returns undefined when nothing parses.
 */
declare function parseJSONLoose<T = unknown>(text: string): T | undefined;

/** A JSON Schema node, as decoded JSON. */
type JSONSchema = {
    [k: string]: any;
} | boolean;
type MediaKind = "image" | "video" | "audio";
type MediaRole = "first_frame" | "last_frame" | "source" | "motion" | "reference";
/** `x-limits` of a media property. */
interface MediaLimits {
    min_seconds?: number;
    max_seconds?: number;
    total_max_seconds?: number;
    max_bytes?: number;
}
/** `x-cite` of a media array: item i is cited as `template` with {n} = i + base. */
interface MediaCite {
    template: string;
    base?: number;
}
/** One property of `input_schema.properties`. */
interface PropertySchema {
    type?: string | string[];
    title?: string;
    description?: string;
    default?: unknown;
    enum?: unknown[];
    examples?: unknown[];
    const?: unknown;
    minimum?: number;
    maximum?: number;
    exclusiveMinimum?: number;
    exclusiveMaximum?: number;
    minLength?: number;
    maxLength?: number;
    pattern?: string;
    format?: string;
    items?: JSONSchema;
    minItems?: number;
    maxItems?: number;
    properties?: Record<string, PropertySchema | false>;
    required?: string[];
    "x-media"?: MediaKind;
    "x-role"?: MediaRole;
    "x-accept"?: string[];
    "x-limits"?: MediaLimits;
    "x-cite"?: MediaCite;
    "x-ui"?: {
        group?: string;
        order?: number;
        widget?: string;
        show_when?: {
            field: string;
            equals?: unknown;
            in?: unknown[];
        };
        enum_labels?: Record<string, string> | string[];
        card_label?: string;
        max_boxes?: number;
        [k: string]: unknown;
    };
    "x-type"?: string;
    [k: string]: unknown;
}
/** `x-modes`: alternative ways of driving the model; a request uses at most one. */
interface ModesSpec {
    /** The selector's name in a form. Not a request field. */
    name: string;
    title?: string;
    /** The option to start on; absent = the first. */
    default?: string;
    options: Array<{
        name: string;
        title?: string;
        properties: string[];
    }>;
}
/** A model's `input_schema`. */
interface InputSchema {
    $schema?: string;
    type?: "object";
    properties?: Record<string, PropertySchema | false>;
    required?: string[];
    /** Cross-field rules, each with a `description` to show when broken. */
    allOf?: JSONSchema[];
    "x-modes"?: ModesSpec;
    "x-items-total"?: Array<{
        properties: string[];
        min?: number;
        max?: number;
    }>;
    "x-pixel-bounds"?: Array<{
        property: string;
        min?: number;
        max?: number;
    }>;
    "x-catalog"?: {
        voices?: Array<Record<string, unknown>>;
        emotions?: string[];
    };
    [k: string]: unknown;
}
/** One problem with a request body. */
/**
 * What a cross-field rule says, by a stable name, for an app to word in
 * its own language (spec §5 shapes):
 *   any_of        give at least one of `fields`
 *   requires_all  `when` needs every one of `fields`
 *   requires_any  `when` needs at least one of `fields`
 *   not_together  at most one of `fields`
 *   one_mode      one `modes` option's inputs at a time (`x-modes`)
 *   total_min     at least `min` items across `fields` together (`x-items-total`)
 *   total_max     at most `max` items across `fields` together
 *   other         any other rule: show its `description`
 */
type RuleKind = "any_of" | "requires_all" | "requires_any" | "not_together" | "one_mode" | "total_min" | "total_max" | "other";
/** One cross-field rule of a model, as `describeRules` lists it. */
interface InputRule {
    kind: RuleKind;
    /** The fields it is about (see RuleKind); for `other`, every field it names. */
    fields: string[];
    /** requires_all / requires_any: the field that triggers it. */
    when?: string;
    /** one_mode: the options, with their fields. */
    modes?: Array<{
        name: string;
        title?: string;
        fields: string[];
    }>;
    /** total_min / total_max. */
    min?: number;
    max?: number;
    /** The rule's message as the schema gives it (English, field names as they are). */
    description: string;
}
/** What is known of a media file a body links to, for `x-limits`. */
interface FileFacts {
    seconds?: number;
    bytes?: number;
}
/**
 * Every cross-field rule of the model (or of an `input_schema`), with what
 * it says by a stable `kind`: the root rules, then each `x-items-total`
 * bound. For a form to say them in its own words before anything is wrong;
 * `validateRequest` puts the same keys on the problems it finds.
 */
declare function describeRules(model: Model | InputSchema | null | undefined): InputRule[];
/** One media input of a model: a property with `x-media`. */
interface MediaSlot {
    property: string;
    media: MediaKind;
    /** What the model does with it; absent when the schema doesn't say. */
    role?: MediaRole;
    /** An array property. */
    many: boolean;
    /** Most items it holds: 1 for a single value, `maxItems` (or Infinity) for an array. */
    max: number;
    required: boolean;
    accept?: string[];
    limits?: MediaLimits;
    cite?: MediaCite;
    /** Its place: `x-ui.order`, else after the ordered ones in declaration order. */
    order: number;
}
/** A set of slots one request may use together. */
interface InputMode {
    /** The `x-modes` option's name ("keyframe", "reference"); "" for a model without modes. */
    name: string;
    title?: string;
    slots: MediaSlot[];
    /** The `x-items-total` caps that concern these slots. */
    totals: Array<{
        properties: string[];
        min?: number;
        max?: number;
    }>;
}
interface InputModes {
    /** `x-modes.name` / `.title`: the selector's name and label in a form. */
    name?: string;
    title?: string;
    modes: InputMode[];
    /** The mode to start on: `x-modes.default`, else the first. */
    default: InputMode;
}
type MediaCounts = Record<MediaKind, number>;
interface MediaPlacement {
    /** Each filled slot and its items: indices into the files of its media, in the order given. */
    placed: Array<{
        slot: MediaSlot;
        items: number[];
    }>;
    /** How many files of each media found no slot. Report them; never drop them. */
    left: MediaCounts;
}
/** Every media input of the model (or of an `input_schema`), in its order. */
declare function mediaSlots(model: Model | InputSchema | null | undefined): MediaSlot[];
/** The model's modes (`x-modes`), or its one mode holding every slot. */
declare function inputModes(model: Model | InputSchema | null | undefined): InputModes;
/** The slots of `mode` that take `media`, in the order they are filled
 *  (spec §6.4): single values by role (source, motion, first frame, last
 *  frame) then the arrays; frames beside a reference array of the same
 *  media are left to the user. */
declare function fillOrder(mode: InputMode, media: MediaKind): MediaSlot[];
/** Put `counts` images / videos / audio files into the mode's slots. */
declare function placeMedia(mode: InputMode, counts: Partial<MediaCounts>): MediaPlacement;
/**
 * The mode for these files: `want` (a mode's name) when the model has it;
 * else the default, or, when the files don't fit it, the first mode they
 * fit (Grok: one picture is its first frame, several are references).
 */
declare function pickMode(model: Model | InputSchema | null | undefined, counts?: Partial<MediaCounts>, want?: string): InputMode;
/** The request fields of a placement, given the files' URLs by media. */
declare function placedFields(placement: MediaPlacement, urls: Partial<Record<MediaKind, string[]>>): Record<string, string | string[]>;
/** How the prompt cites item `index` (0-based) of a slot with `x-cite`, or null. */
declare const citation: (slot: MediaSlot, index: number) => string | null;

/**
 * One model available on the gateway. Pricing is in **pips** (1 USD =
 * 1,000,000 pips), per million tokens — multiply by tokens / 10⁶ for the
 * billed pip cost, or by tokens / 10¹² for USD.
 */
interface Model {
    id: string;
    object: string;
    capability: string;
    provider?: string;
    /**
     * The model the platform uses for this capability when a request names
     * none: the one the admin starred in the gateway settings, else the
     * first of the capability. Exactly one model per capability carries it.
     * Use `defaultModel` to pick it out of a list.
     */
    is_default?: boolean;
    /** One or two sentences about the model, set on the gateway. */
    description?: string;
    /**
     * Server-derived "what this model can actually do" tags
     * (e.g. {id:"t2v", label:"Text-to-Video"}, {id:"i2v", label:"Image-to-Video"}).
     * Use `hasCapabilityTag` for stable filter checks; iterate for display.
     * Labels are in English — frontends localise on their side.
     */
    capability_tags?: Tag[];
    /**
     * Accepted input modalities for chat models. Omitted on capabilities
     * where it doesn't apply (image generation, TTS, etc.). Mirrors
     * Anthropic / Gemini's own `inputModalities` field — operator-set on
     * the gateway, surfaced verbatim here.
     *
     * Canonical values: `"text"`, `"image"`, `"video"`, `"audio"`. The
     * list is open — future modalities ride through without an SDK
     * update. Use `acceptsModality` for the stable filter check.
     *
     * @example
     *   const videoCapable = models.filter(m => acceptsModality(m, "video"));
     */
    input_modalities?: string[];
    /**
     * A chat model's Artificial Analysis Intelligence Index (0–100, higher is
     * stronger), copied from artificialanalysis.ai on the gateway. Omitted for
     * models the index doesn't cover and for every other capability.
     */
    score?: number;
    /**
     * The request fields the model takes, as a JSON Schema (draft 2020-12)
     * with `x-` extensions (media roles, modes, …): see docs/input-schema.md.
     * Check a body with `validateRequest(model, body)`; place media files
     * with `mediaSlots` / `inputModes` / `pickMode` / `placeMedia`.
     */
    input_schema?: InputSchema;
    /**
     * Gateway options. Its `inputs` / `constraints` / `catalog` are the
     * legacy form of `input_schema`, generated from it until they are
     * retired (no earlier than 2027-03-01); read `input_schema` instead.
     */
    options?: Record<string, unknown>;
    input_price_per_mtok: number;
    output_price_per_mtok: number;
    fixed_price: boolean;
    /** Pips per unit (an image, a second of video or speech). */
    fixed_cost: number;
    /**
     * A second's price per resolution, in pips (16:9, no input video), for a
     * video model priced by resolution — Seedance bills tokens, so 1080p
     * costs about 2.5× 720p. `fixed_cost` is then the default resolution's.
     */
    fixed_cost_by_resolution?: Record<string, number>;
    max_tokens: number;
    max_input_tokens: number;
    /** The vendor's icon (an absolute URL) when the model has a vendor; kept for older code — read `vendor.icon_url`. */
    icon_url?: string;
    /** The company that makes the model. Absent when the catalogue names none. */
    vendor?: Vendor;
    available_voices?: string[];
}
/**
 * The company that makes a model (not the service that runs it).
 *
 * ```ts
 * const label = model.vendor ? (lang === "zh" ? model.vendor.name_zh : model.vendor.name) : "";
 * ```
 */
interface Vendor {
    /** Stable slug: `"anthropic"`, `"bytedance"`. */
    id: string;
    /** English name. */
    name: string;
    /** Chinese name (the English one when it has no other). */
    name_zh: string;
    /** Homepage; may be empty. */
    url: string;
    /** Icon, an absolute URL to a square SVG; may be empty. In colour where the brand has colours, else black: draw it on a light background. */
    icon_url: string;
}
/**
 * One capability tag. Mirrors options_schema.Tag on the gateway. IDs
 * are stable across releases; Labels are subject to translation.
 */
interface Tag {
    id: string;
    label: string;
}
/**
 * The `reasoning_effort` levels a chat model takes and its default
 * (`undefined`: the upstream's own), or null when it can't think — read
 * from `input_schema.properties.reasoning_effort`, for building a selector.
 *
 * ```ts
 * const r = reasoningEffort(model); // { levels: ["none", "low", "high", "max"], default: "low" }
 * ```
 */
declare const reasoningEffort: (model: Model) => {
    levels: ReasoningEffort[];
    default?: ReasoningEffort;
} | null;
/** True iff `model.capability_tags` includes a tag with the given stable ID. */
declare const hasCapabilityTag: (model: Model, id: string) => boolean;
/**
 * True iff the chat model accepts the given input modality. Lets you
 * filter by `"image"` / `"video"` / `"audio"` (or `"text"`, always
 * true for chat models that set the field at all) without remembering
 * whether the gateway uses canonical or aliased names.
 *
 * Returns `false` when `input_modalities` is unset — text-only is the
 * conservative default.
 *
 * @example
 *   const videoModels = (await client.models.list())
 *     .filter(m => acceptsModality(m, "video"));
 */
declare const acceptsModality: (model: Model, modality: string) => boolean;
interface ModelListOptions {
    /** Filter to one capability (e.g. "text", "vision", "image", "tts"). */
    capability?: string;
}
/** Convenience: TTS model accepts a reference audio clip as `voice`? */
declare const supportsVoiceClone: (model: Model) => boolean;
/** Convenience: TTS model accepts a free-form `instruct_text` directive? */
declare const supportsInstructText: (model: Model) => boolean;
/** Convenience: admin-set default voice for a TTS model, or null. */
declare const defaultVoice: (model: Model) => string | null;
/**
 * The platform's default model among `models` — the admin-starred one for
 * the capability, else the first of the capability. With `capability`
 * given, only that capability is considered; without it, the first
 * default in list order (so pass a list from
 * `client.models.list({ capability })`). Null when the list has none.
 */
declare const defaultModel: (models: Model[], capability?: string) => Model | null;
/**
 * A place an app uses a model, declared under `"models"` in its
 * bundle.json, with the model a call naming it runs on now. A call names
 * the slot where a model's name goes: `model: "@architect"`.
 */
interface ModelSlot {
    /** The slot's name; `"@" + name` is what a call passes as `model`. */
    name: string;
    /** What kind of model fills it: "text", "image_generation", … */
    capability: string;
    /** What the place is called: one text, or by language (`{ zh, en }`). */
    label?: string | Record<string, string>;
    description?: string;
    /** The catalogue name of the model the slot uses now, for this caller. */
    model: string;
}
/** `"@" + name`: what a call passes as `model` to use a slot's model. */
declare const slotModel: (name: string) => string;
declare class ModelsService {
    private readonly transport;
    private readonly project?;
    constructor(transport: Transport, project?: string | undefined);
    /**
     * List models available on the gateway. Pass `{ capability: "..." }` to
     * filter server-side. Needs no sign-in or key; a client already signed in
     * (or given a key) also gets the models an admin opened to that user only.
     */
    list(opts?: ModelListOptions, init?: {
        signal?: AbortSignal;
    }): Promise<Model[]>;
    /**
     * The app's model slots (bundle.json `"models"`), each with the model it
     * uses now: the platform's choice for that place of this app, else the
     * app's own default, else the platform default.
     * To use one, pass `model: "@<name>"` (any call that takes a model); to
     * let the user override it, show `model` preselected in a picker and
     * send what they picked instead. Like `list()` it needs no sign-in and
     * never starts one. Empty for an app that declares none.
     */
    slots(init?: {
        signal?: AbortSignal;
    }): Promise<ModelSlot[]>;
    /**
     * The platform's default model for a capability (`"text"` unless given):
     * the admin-starred one, else the first. What a request without `model`
     * would use before the user's own preference. Null when the capability
     * has no models.
     */
    default(capability?: string, init?: {
        signal?: AbortSignal;
    }): Promise<Model | null>;
}

/**
 * What a call would cost, asked without running it: `client.video.quote`,
 * `client.image.quote` and `client.audio.quoteSpeech` send the call's own
 * parameters to `POST /v1/quote/<endpoint>`. The price is the one the
 * signed-in user would be charged, in USD, platform and creator fees
 * included — show it before a dear call (a 30 s 1080p video) starts.
 */
interface Quote {
    total_cost: number;
    /** How the price was worked out, e.g. "720p 16:9 · 5s out · 108000 tokens …". */
    note?: string;
}

/**
 * Image generation request.
 *
 * Sizing: prefer the 2-axis `resolution` + `aspect_ratio` controls —
 * the gateway translates them into a concrete WxH from the target
 * model's declared size enum. `size` is the legacy explicit override;
 * when set, it wins over `(resolution, aspect_ratio)`. When none of
 * the three is set, the gateway / upstream applies its own default.
 */
interface ImageGenerateParams {
    /** The prompt text, a private prompt `{ id, vars }`, or a list of
     *  those and texts joined in order (see `PromptInput`). Required
     *  except by models that work on `source_image_url` (upscalers). */
    prompt?: string | PromptInput;
    /** Legacy explicit "WxH" override. Prefer `resolution` +
     *  `aspect_ratio` for new code. */
    size?: string;
    /** Short-side pixel tier — "512P" | "1K" | "2K" | "4K".
     *  Model-specific subset; `/v1/models` advertises which tiers each
     *  image model supports. */
    resolution?: string;
    /** Output shape — "1:1" | "9:16" | "16:9" | "3:4" | "4:3" | "3:2"
     *  | "2:3" | "5:4" | "4:5" | "21:9" | "adaptive". Model-specific
     *  subset; see `/v1/models`. */
    aspect_ratio?: string;
    n?: number;
    style?: string;
    reference_image_urls?: string[];
    /** The picture an upscaler (capability tag `upscale`, e.g.
     *  "Topaz Upscale") enlarges: `https://` or a `data:` URI; JPEG, PNG
     *  or TIFF. Such models need no prompt. */
    source_image_url?: string;
    /** Upscalers: which model to upscale with. "Topaz Upscale" takes
     *  `standard` (general purpose, the default), `low_resolution` (small
     *  or compressed sources), `cgi` (art, illustration, 3D renders),
     *  `high_fidelity` (sharp high-resolution photos), `text_refine`
     *  (text and graphics). `getOptionsSchema(model)` lists them. */
    variant?: string;
    /** Upscalers: how many times larger than the source — 1 (same size,
     *  enhanced only), 2 (default), 4 or 6. */
    scale?: number;
    /** Upscalers: "jpeg" or "png". By default a PNG source stays PNG
     *  (transparency kept) and anything else comes back as JPEG. */
    output_format?: "jpeg" | "png";
    user?: string;
    /**
     * Pass-through for provider-specific knobs.
     *
     * Note: `quality` (OpenAI's render-quality preset
     * — "low"/"medium"/"high"/"auto") was removed from the canonical
     * surface. Only one upstream used it and its own default ("auto") is
     * already optimal; the field caused naming confusion with the
     * "画质" resolution-tier control. The gateway silently drops it
     * from inbound requests, so legacy callers keep working.
     */
    [extra: string]: unknown;
}
/**
 * Single generated image. `url` carries the bytes via one of two
 * transport modes — `<img src={url}>` works for both:
 *   - "https://files.runapps.ai/g/<…>"   — hosted: kept near the user
 *     for a day, readable by anyone (`<img src>`, fetch, a model's input)
 *   - "data:<mime>;base64,<payload>"     — inline
 *
 * To keep a hosted result, `client.files.putFromURL(path, url)`: the
 * platform copies it on the server, nothing passes through the page.
 *
 * `decodeMediaUrl(url)` resolves either shape into `Uint8Array` +
 * mime type when raw bytes are wanted (file save, post-process).
 *
 * `size` is the actual dimensions of this image — Seedream sequential
 * generation may produce results different from the requested size.
 */
interface ImageResult {
    url: string;
    /**
     * Unix seconds when a hosted `url` stops working — a day after the
     * result (30 minutes for the gateway's own `…/v1/blobs/<id>` links, which
     * the platform answers only when it could not keep the result). Absent
     * for `data:` URLs, which carry the bytes themselves.
     */
    expires_at?: number;
    revised_prompt?: string;
    size?: string;
    /**
     * Human-readable credit line that the client SHOULD display
     * alongside the image. Populated by stock-library models (Pexels)
     * whose terms of service require crediting the photographer;
     * AI-generation models leave it empty. Render verbatim — don't
     * try to parse the format.
     *
     * Example: "Photo by Jane Doe on Pexels (https://www.pexels.com/photo/12345/)"
     */
    attribution?: string;
}
interface ImageUsage extends Usage {
    generated_images?: number;
    output_tokens?: number;
    total_tokens?: number;
    /** Tool name → invocation count (e.g. Seedream 5.0 lite web_search). */
    tool_usage?: Record<string, number>;
}
interface ImageResponse {
    created: number;
    data: ImageResult[];
    usage: ImageUsage;
}
/**
 * Status payload returned by the resumable async-image endpoints
 * (`/v1/async/images/generations` and friends). Returned verbatim by
 * `submitGenerate()` (job is still queued / running), and again by
 * `getAsyncStatus()` (status may now be terminal — `data[]` is
 * populated when `status === 'succeeded'`).
 *
 * The fully-managed `generateAsync()` hides this type behind an
 * `ImageResponse`; `submitGenerate` + `getAsyncStatus` expose it for
 * callers who need to PERSIST the job id (e.g. resume polling across
 * a page refresh, drive their own UI progress, etc.).
 */
interface AsyncImageJob {
    id: string;
    status: "queued" | "running" | "succeeded" | "failed" | (string & {});
    data?: ImageResult[];
    usage?: ImageUsage;
    error?: string;
    /** Unix epoch seconds — same semantics as VideoStatus.created_at /
     *  current_time. Pair to compute server-truth elapsed. */
    created_at?: number;
    current_time?: number;
    /**
     * Whole percent, 0-100, on the same scale as `VideoStatus.progress`:
     * 100 exactly when `status` is `succeeded`, never lower than the
     * previous poll. 0 means "unknown" (most models report no percentage),
     * so show a spinner rather than a bar stuck at 0%. Absent on gateways
     * older than 2026-12-01.
     */
    progress?: number;
    /** Seconds the model expects to still need, while queued / running —
     *  only when the model reports one. */
    eta_s?: number;
    /** What the model is doing right now, e.g. "queued, position 2" or
     *  "denoising, step 16 of 40" — only when the model reports it. */
    stage?: string;
}
/** What `generateAsync()` / `editAsync()`'s `onProgress` receives. */
interface AsyncImageProgress {
    /** Whole percent 0-100; 0 = unknown. See `AsyncImageJob.progress`. */
    progress: number;
    eta_s?: number;
    stage?: string;
}
/** Options of `generateAsync()` and `editAsync()`. */
interface AsyncImageInit {
    signal?: AbortSignal;
    /** Between polls; default 2000 ms. */
    pollIntervalMs?: number;
    onProgress?: (p: AsyncImageProgress) => void;
}
/** Minimal interface for an image / mask file passed to `edit()`. */
interface ImageFileInput {
    /** File contents — Blob, ArrayBuffer, Uint8Array, or string. */
    data: Blob | ArrayBuffer | Uint8Array | string;
    /** File name including extension (sent in the multipart field). */
    filename: string;
    /** Optional MIME type — inferred from the extension when omitted. */
    contentType?: string;
}
interface ImageEditParams {
    image: ImageFileInput;
    mask?: ImageFileInput;
    /** The prompt text, a private prompt `{ id, vars }`, or a list. */
    prompt: string | PromptInput;
    size?: string;
    n?: number;
    user?: string;
}
declare class ImageService {
    private readonly transport;
    private readonly events;
    constructor(transport: Transport, events: SDKEvents);
    /** What `generate(model, params)` (or `generateAsync`) would cost, without running it. */
    quote(model: string, params: ImageGenerateParams, init?: {
        signal?: AbortSignal;
    }): Promise<Quote>;
    /**
     * Generate images from a text prompt via the synchronous endpoint.
     * For long-running requests (large Seedream batches, slow upstreams)
     * use `generateAsync()` to avoid 100-second origin timeouts.
     */
    generate(model: string, params: ImageGenerateParams, init?: {
        signal?: AbortSignal;
    }): Promise<ImageResponse>;
    /**
     * Async equivalent of `generate()`. Submits a job to
     * `/v1/async/images/generations`, polls `/v1/async/images/generations/:id`
     * until terminal, then resolves to a sync-shape `ImageResponse`. Use
     * this when a request may exceed the ~100s origin timeout (Cloudflare
     * otherwise replaces the real upstream error with its own 502 page).
     *
     * Implementation is `submitGenerate` + `getAsyncStatus` poll loop, so
     * the path layout matches the rest of the async API (`/v1/async/...`
     * everywhere). The caller's `signal` aborts both the submit and the
     * poll wait; `pollIntervalMs` defaults to 2s.
     *
     * `onProgress` is called whenever a poll's `progress`, `eta_s` or
     * `stage` differs from the last call (the final call has progress 100).
     * It is never called when the gateway sends no `progress` (gateways
     * older than 2026-12-01). An error thrown inside it is ignored, so a UI
     * bug can't lose a result that is already being paid for.
     *
     * A poll that fails on the network, with a 5xx or with a 429 is retried
     * (2, 4, 8, 15 s, or the 429's retry-after) up to 5 times in a row or
     * 60 s; the submit is never retried. If polling gives up, the error
     * carries `jobId`: the job is still running, so resume it with
     * `getAsyncStatus(jobId)`.
     */
    generateAsync(model: string, params: ImageGenerateParams, init?: AsyncImageInit): Promise<ImageResponse>;
    /**
     * Async equivalent of `edit()`: submits to `/v1/async/images/edits`,
     * polls `/v1/async/images/edits/:id` until the job ends, and resolves
     * to the same `ImageResponse`. Use it for any edit that may take over
     * ~100 s (GPT Image edits often do), which the sync `edit()` would
     * lose to the origin timeout. `signal`, `pollIntervalMs`, `onProgress`
     * and the poll retries work as in `generateAsync()`; a poll that gives
     * up throws an error carrying `jobId`, resumable with
     * `getAsyncStatus(jobId)`.
     */
    editAsync(model: string, params: ImageEditParams, init?: AsyncImageInit): Promise<ImageResponse>;
    /** submit, then poll until the job ends; see generateAsync. */
    private runAsync;
    /**
     * Submit-only variant of `generate()`. Returns the gateway's job
     * descriptor (`id`, `status`, `usage`) without polling. Use this
     * when you want to PERSIST the job id and resume polling later
     * (e.g. across page reloads, in a separate worker process). Pair
     * with `getAsyncStatus(id)` to drive the polling loop yourself.
     *
     * For a one-shot "submit and wait" call site, use `generateAsync()`
     * — that wraps the same underlying endpoint with a built-in poll.
     *
     * Telemetry note: only the SUBMIT step fires start/end on
     * `client.events` — the per-call latency reflects the gateway
     * accepting the job, NOT how long the upstream takes to render.
     * Track render progress via your own poll loop's status responses.
     */
    submitGenerate(model: string, params: ImageGenerateParams, init?: {
        signal?: AbortSignal;
    }): Promise<AsyncImageJob>;
    /**
     * Single poll of an in-flight async image job. Returns the same
     * shape `submitGenerate()` returned, with `data[]` populated once
     * `status` flips to `succeeded`. Caller decides cadence + bail-out;
     * the gateway's per-poll `current_time` / `created_at` together
     * give a server-truth elapsed reading regardless of client clock skew.
     */
    getAsyncStatus(id: string, init?: {
        signal?: AbortSignal;
    }): Promise<AsyncImageJob>;
    /** Submit-only `editAsync()`: returns the job at once; finish it with
     *  `waitEdit(id)` or poll `getAsyncEditStatus(id)`. */
    submitEdit(model: string, params: ImageEditParams, init?: {
        signal?: AbortSignal;
    }): Promise<AsyncImageJob>;
    /**
     * Waits for a generation job started earlier (`submitGenerate()`, or a
     * `generateAsync()` whose wait was cut short: its error carries `jobId`)
     * and resolves to the same `ImageResponse`. `signal`, `pollIntervalMs`
     * and `onProgress` as in `generateAsync()`.
     */
    waitGenerate(id: string, init?: AsyncImageInit): Promise<ImageResponse>;
    /** `waitGenerate()` for an edit job (`submitEdit()` / `editAsync()`). */
    waitEdit(id: string, init?: AsyncImageInit): Promise<ImageResponse>;
    /** Single poll of an async edit job (`editAsync`); same shape as `getAsyncStatus`. */
    getAsyncEditStatus(id: string, init?: {
        signal?: AbortSignal;
    }): Promise<AsyncImageJob>;
    /**
     * Edit an image (inpaint / outpaint / variations) via multipart upload.
     * Provider-dependent — only available on `gpt-image-1` and similar.
     */
    edit(model: string, params: ImageEditParams, init?: {
        signal?: AbortSignal;
    }): Promise<ImageResponse>;
}

interface SpeechParams {
    /** The text to speak, a private prompt `{ id, vars }`, or a list of
     *  those and texts joined in order (see `PromptInput`). */
    input: string | PromptInput;
    /** Named voice id (`alloy`, `nova`, …; provider-dependent). Omit
     *  when supplying `reference_audio_url` for zero-shot voice
     *  cloning — the cloned timbre overrides any named voice. */
    voice?: string;
    response_format?: string;
    speed?: number;
    /** Provider-specific. Inspect the chosen TTS model's
     *  `options.supported_emotions` (via `client.models.get(name)`) for
     *  the legal enum values. */
    emotion?: string;
    /** -12 … 12 semitones (provider-dependent). */
    pitch?: number;
    /** 0.1 … 10.0 — 1.0 = normal. */
    volume?: number;
    /** -12 … 12 — voice timbre shift (provider-dependent). */
    timber?: number;
    /**
     * Free-form natural-language directive for voiceclone (CosyVoice).
     * e.g. "用四川话快速地说"
     */
    instruct_text?: string;
    /**
     * Public URL of a reference clip whose timbre to match (zero-shot
     * voice cloning). When set, voiceclone-capable models ignore `voice`
     * and synthesize matching the referenced audio.
     */
    reference_audio_url?: string;
    /** Transcript of the reference clip — improves CosyVoice quality. */
    reference_text?: string;
    user?: string;
    /**
     * Vendor-specific top-level fields the canonical params don't model.
     * Used for music-generation models on the TTS bucket — ACE-Step needs
     * `tags` (genre, required), `duration`, `seed`, `scheduler`, etc.
     * The SDK spreads these at the request body's TOP LEVEL (not nested
     * under "extra") to match the gateway's extractSpeechExtra contract.
     * Canonical fields above always win over extra keys with the same name.
     */
    extra?: Record<string, unknown>;
}
interface SpeechResponse {
    /** Decoded audio bytes. Not there in a server function, where the clip
     *  comes as a link (`url`): reading it throws and says so. */
    data: Uint8Array;
    /** MIME type reported by the gateway (e.g. "audio/mpeg"). */
    contentType: string;
    usage: Usage;
    /** In a server function only: the clip as a link. Keep it with
     *  `client.files.putFromURL(path, url)`, return `fetch(url)` from a
     *  route, or read it with `(await fetch(url)).arrayBuffer()`. */
    url?: string;
    /** What the model reports beyond the audio, when it does (Suno: its
     *  takes, with lyrics and word timings). */
    metadata?: Record<string, unknown>;
}
/** An async speech job, as `submitSpeech()` and `getSpeechStatus()` answer it. */
interface SpeechJob {
    id: string;
    status: "queued" | "running" | "succeeded" | "failed" | (string & {});
    /** Once succeeded: the clip, a data: URI or a link. */
    audio_url?: string;
    /** Once succeeded, when the model reports more (see SpeechResponse). */
    metadata?: Record<string, unknown>;
    usage?: Usage;
    error?: string;
}
/** Options of the waits: `speechAsync`, `waitSpeech`, `transcribeAsync`,
 *  `waitTranscribe`. */
interface AudioWaitInit {
    /** Stops the wait (the job itself keeps running). */
    signal?: AbortSignal;
    /** Between polls; default 3000 ms (the first poll comes after 2 s). */
    pollIntervalMs?: number;
}
/** Same shape as image.ImageFileInput — kept independent so callers can import either. */
interface AudioFileInput {
    data: Blob | ArrayBuffer | Uint8Array | string;
    filename: string;
    contentType?: string;
}
interface TranscribeParams {
    /** The audio to transcribe. Either this or `url`. */
    file?: AudioFileInput;
    /**
     * A public URL of the audio, instead of uploading it — for models that
     * fetch audio themselves (e.g. "Doubao ASR 2.0"); no upload size limit.
     */
    url?: string;
    language?: string;
    /** A vocabulary hint for the model, as text or a private prompt
     *  `{ id, vars }` (or a list; see `PromptInput`). */
    prompt?: string | PromptInput;
    response_format?: string;
    timestamp_granularities?: ("segment" | "word")[];
    user?: string;
}
/** An async transcription job, as `submitTranscribe()` and
 *  `getTranscribeStatus()` answer it: once succeeded, `text`, `usage` and
 *  the model's own fields (segments, words, duration, …). */
interface TranscribeJob {
    id: string;
    status: "queued" | "running" | "succeeded" | "failed" | (string & {});
    text?: string;
    usage?: Usage;
    error?: string;
    [key: string]: unknown;
}
interface TranscribeResponse {
    text: string;
    usage: Usage;
    /** Raw upstream payload — segment timings, etc., when present. */
    raw?: Record<string, unknown>;
}
declare class AudioService {
    private readonly transport;
    private readonly events;
    constructor(transport: Transport, events: SDKEvents);
    /** What `speech(model, params)` (or `speechAsync`) would cost, without running it. */
    quoteSpeech(model: string, params: SpeechParams, init?: {
        signal?: AbortSignal;
    }): Promise<Quote>;
    /**
     * Generate speech from text. Output bytes are base64-decoded by the SDK
     * — `response.data` is a `Uint8Array` you can write directly to disk:
     *
     * ```ts
     * await fs.writeFile("out.mp3", await client.audio.speech("OpenAI/TTS", {
     *   input: "Hello!",
     *   voice: "nova",
     * }).then(r => r.data));
     * ```
     */
    speech(model: string, params: SpeechParams, init?: {
        signal?: AbortSignal;
    }): Promise<SpeechResponse>;
    /**
     * Async equivalent of `speech()`: submits the job to the async TTS
     * route, polls it to its end and decodes the clip, returning the same
     * `SpeechResponse`. Use it for anything that may run past the ~100 s
     * origin timeout (music, long narration, a model that queues).
     *
     * It waits as long as the job runs (a job may take up to a day); the
     * caller's `signal` stops the wait, not the job. To keep a job across a
     * page reload, use `submitSpeech()`, keep its `id`, and finish it with
     * `waitSpeech(id)`. A poll that gives up on the network throws an error
     * carrying `jobId`, resumable the same way.
     */
    speechAsync(model: string, params: SpeechParams, init?: AudioWaitInit): Promise<SpeechResponse>;
    /**
     * Submit-only `speechAsync()`: starts the job and returns it
     * (`{ id, status }`) without waiting. Keep the `id` (localStorage, your
     * own files) and finish with `waitSpeech(id)`, or poll it yourself with
     * `getSpeechStatus(id)`. The job runs and is billed whether or not
     * anyone waits for it.
     */
    submitSpeech(model: string, params: SpeechParams, init?: {
        signal?: AbortSignal;
    }): Promise<SpeechJob>;
    /** One poll of a speech job. `audio_url` (and `metadata`) are there once
     *  `status` is `succeeded`; `waitSpeech()` decodes them for you. */
    getSpeechStatus(id: string, init?: {
        signal?: AbortSignal;
    }): Promise<SpeechJob>;
    /**
     * Waits for a speech job started earlier (`submitSpeech()`, or one whose
     * wait was cut short) and resolves to the same `SpeechResponse` as
     * `speechAsync()`. Throws the job's error if it failed; a poll that
     * gives up on the network throws an error carrying `jobId`.
     */
    waitSpeech(id: string, init?: AudioWaitInit): Promise<SpeechResponse>;
    private postSpeechJob;
    /** Polls until the job ends; `job`, when given, is its last known state
     *  (the submit's answer), so the first poll waits a moment. */
    private pollSpeech;
    /** Transcribe audio to text via multipart upload. */
    transcribe(model: string, params: TranscribeParams, init?: {
        signal?: AbortSignal;
    }): Promise<TranscribeResponse>;
    /**
     * Async equivalent of `transcribe()`: submits the upload (or `url`),
     * polls the job to its end and returns the same `TranscribeResponse`.
     * Use it for long audio (lectures, podcasts) that may take minutes.
     * Waits as long as the job runs; `signal` stops the wait, not the job.
     * To keep a job across a page reload, use `submitTranscribe()` and
     * `waitTranscribe(id)`.
     */
    transcribeAsync(model: string, params: TranscribeParams, init?: AudioWaitInit): Promise<TranscribeResponse>;
    /** Submit-only `transcribeAsync()`: returns the job (`{ id, status }`)
     *  at once; finish with `waitTranscribe(id)` or poll `getTranscribeStatus(id)`. */
    submitTranscribe(model: string, params: TranscribeParams, init?: {
        signal?: AbortSignal;
    }): Promise<TranscribeJob>;
    /** One poll of a transcription job; `text` and the model's own fields
     *  (segments, words, …) are there once `status` is `succeeded`. */
    getTranscribeStatus(id: string, init?: {
        signal?: AbortSignal;
    }): Promise<TranscribeJob>;
    /** Waits for a transcription job started earlier and resolves to the
     *  same `TranscribeResponse` as `transcribeAsync()`. */
    waitTranscribe(id: string, init?: AudioWaitInit): Promise<TranscribeResponse>;
    private postTranscribeJob;
    private pollTranscribe;
}

/** One protocol event. `type` names it; the rest depends on the event. */
interface RealtimeEvent {
    type: string;
    [key: string]: unknown;
}
/** One spoken response of a text-to-speech session: `response.done`'s `response`. */
interface RealtimeSpeech {
    id: string;
    /** "cancelled" after `cancelResponse()`; "failed" with `status_details.error`. */
    status: "completed" | "cancelled" | "failed" | string;
    /** Characters billed for this response. */
    usage?: {
        characters?: number;
    };
    status_details?: {
        error?: string;
    };
}
/** Text for `speak()`: a string, or pieces of it as they are produced —
 *  strings, or `client.chat.stream()` chunks (their `delta.content`). */
type SpeakSource = string | Iterable<string | SpeakChunk> | AsyncIterable<string | SpeakChunk>;
/** The part of a chat stream chunk `speak()` reads. */
interface SpeakChunk {
    choices?: {
        delta?: {
            content?: string | null;
        };
    }[];
}
/** What a realtime session cost, from the closing `gateway.usage` event. */
interface RealtimeUsage {
    input_tokens?: number;
    output_tokens?: number;
    /** Session length in seconds. */
    seconds?: number;
    /** USD. */
    total_cost?: number;
}
/** How a session ended. */
interface RealtimeCloseInfo {
    /** WebSocket close code: 1000 when the session completed; 4402 when the
     *  spending cap was reached (`maxCost`, or the account's balance); 4000+N
     *  for an upstream HTTP error N (e.g. 4429); 4408 idle or over-long session. */
    code: number;
    reason: string;
    /** Null when the session ended before the cost could be reported. */
    usage: RealtimeUsage | null;
}
/** The subset of the WHATWG WebSocket the SDK uses (also what `ws` provides). */
interface WebSocketLike {
    readonly readyState: number;
    send(data: string): void;
    close(code?: number, reason?: string): void;
    addEventListener(type: string, listener: (ev: any) => void): void;
}
type WebSocketConstructor = new (url: string, protocols?: string | string[]) => WebSocketLike;
interface RealtimeConnectOptions {
    /** Realtime model name (e.g. "Doubao Realtime Voice", or "Doubao ASR 2.0
     *  Streaming" for live speech-to-text); omit for the platform default. */
    model?: string;
    /**
     * Session settings sent in the opening `session.create`, e.g.
     * `{ instructions: "...", audio: { output: { voice: "zh_female_vv_jupiter_bigtts" } } }`.
     */
    session?: Record<string, unknown>;
    /** Model-specific extension block (Doubao: `{ asr, tts, dialog }`). */
    extension?: Record<string, unknown>;
    /**
     * End the session (close code 4402) once it has cost this many USD. The
     * account's remaining balance always caps a session; this sets a lower
     * cap. Checked after each turn, so the last turn may go slightly over.
     */
    maxCost?: number;
    /** Extra query parameters for the handshake. */
    query?: Record<string, string>;
    /**
     * WebSocket implementation. Defaults to the global `WebSocket` (browsers,
     * Node 22+, Deno, Bun); on older Node pass the `ws` package's export.
     */
    WebSocket?: WebSocketConstructor;
    /** Give up if the session isn't open within this long (default 15 s). */
    timeoutMs?: number;
    signal?: AbortSignal;
}
type Handler = (event: RealtimeEvent) => void;
/**
 * A live realtime session. Listen with `on(type, handler)` (or iterate
 * it with `for await`), talk with `appendAudio()` / `say()`, and end it
 * with `close()`.
 */
declare class RealtimeSession {
    private readonly ws;
    /** The upstream session id (from `session.created`); pass it as
     *  `session.id` to a later session to continue the conversation. */
    sessionId: string;
    /** Settles when the socket closes, however that happens. */
    readonly closed: Promise<RealtimeCloseInfo>;
    private readonly handlers;
    private usage;
    private resolveClosed;
    private isClosed;
    private queue;
    private waiters;
    private iterating;
    /** speak() calls whose response hasn't finished, oldest first. */
    private speeches;
    /** @internal */
    constructor(ws: WebSocketLike);
    /**
     * Subscribe to events of one type, or `"*"` for all of them. Returns
     * the unsubscribe function.
     */
    on(type: string, handler: Handler): () => void;
    /** Send a raw protocol event. */
    send(event: RealtimeEvent): void;
    /**
     * Stream a chunk of microphone audio: 16-bit little-endian PCM, 16 kHz
     * mono (`pcm16FromFloat32` converts Web Audio samples). Send ~20 ms
     * (640 bytes) at a time, as it is captured.
     */
    appendAudio(pcm16: Int16Array | Uint8Array | ArrayBuffer): void;
    /** Tell the model the user has finished speaking (skips end-of-speech
     *  detection). For a transcription model this ends the audio: the last
     *  sentence settles, then the session closes. */
    commitAudio(): void;
    /** The microphone is off: stops the model waiting on audio. */
    mute(): void;
    /** The microphone is back on. */
    unmute(): void;
    /** Have the model speak `text` (a greeting, or a scripted line). */
    say(text: string): void;
    /** Interrupt the model's current reply. On a text-to-speech session this
     *  also drops the responses queued behind it: their `speak()` calls
     *  resolve with status "cancelled" and stop reading their source. */
    cancelResponse(): void;
    /** Text-to-speech: send a piece of the text to speak (any size; the
     *  model finds the sentences). Opens a response if none is open. */
    appendText(text: string): void;
    /** Text-to-speech: the open response's text is complete — the rest of
     *  its audio follows, then `response.done`. */
    commitText(): void;
    /**
     * Text-to-speech: speak `text` — a string, or an (async) iterable of
     * pieces such as `client.chat.stream()` itself, read as it arrives so the
     * audio starts with the first words. Resolves with the response once all
     * its audio has been sent (`status` "completed", or "cancelled" after
     * `cancelResponse()`, which also stops reading the source). Calls made
     * while a response is speaking queue behind it; don't run two at once
     * over the same session, or their text interleaves.
     */
    speak(text: SpeakSource): Promise<RealtimeSpeech>;
    /** Change session settings mid-session (instructions, voice, tools, …). */
    update(session: Record<string, unknown>): void;
    /** Answer a `response.function_call_arguments.done` tool call. */
    sendFunctionResult(callId: string, output: string): void;
    /**
     * End the session: asks the model to close, waits for the server to
     * hang up (so the closing `gateway.usage` arrives), and resolves with
     * how it ended, including the cost.
     */
    close(): Promise<RealtimeCloseInfo>;
    /** Iterate events until the session closes. */
    [Symbol.asyncIterator](): AsyncIterator<RealtimeEvent>;
    private dispatch;
}
declare class RealtimeService {
    private readonly transport;
    private readonly events;
    constructor(transport: Transport, events: SDKEvents);
    /**
     * Open a realtime voice session. Resolves once the model has accepted
     * it (`session.created`); rejects if the connection fails first.
     */
    connect(options?: RealtimeConnectOptions): Promise<RealtimeSession>;
}
/**
 * Convert Web Audio samples (Float32, -1…1) at `sampleRate` to 16-bit PCM
 * at `targetRate` (16 kHz, what realtime input expects), resampling
 * linearly when the rates differ.
 */
declare function pcm16FromFloat32(samples: Float32Array, sampleRate: number, targetRate?: number): Int16Array;
/** Convert 16-bit little-endian PCM bytes (e.g. a decoded audio delta) to Float32 samples for Web Audio. */
declare function float32FromPCM16(bytes: Uint8Array): Float32Array;
/** Base64-encode bytes (audio for `input_audio_buffer.append`). */
declare function bytesToBase64(bytes: Uint8Array): string;
/** Decode base64 (e.g. `response.output_audio.delta`'s `delta`) to bytes. */
declare function base64ToBytes(b64: string): Uint8Array;

/**
 * Video generation params. Most fields map 1:1 to the gateway's
 * `/v1/videos/generations` body. Optional booleans (`generate_audio`,
 * `watermark`, `camera_fixed`, `return_last_frame`, `draft`) are
 * tri-state — omit to use the upstream default; explicit `false`
 * forces off.
 */
interface VideoGenerateParams {
    /** The prompt text, a private prompt `{ id, vars }`, or a list of
     *  those and texts joined in order (see `PromptInput`). */
    prompt: string | PromptInput;
    aspect_ratio?: string;
    duration?: number;
    resolution?: string;
    generate_audio?: boolean;
    /**
     * First / last frame keyframes (image-to-video). Each accepts:
     *   - hosted https:// URL
     *   - data:image/...;base64,<payload> URI (use `encodeImageUrl`)
     *
     * The previous `first_frame_b64` / `last_frame_b64` sibling fields
     * were removed — wrap raw bytes in a data: URI client-side via
     * `encodeImageUrl` and pass through `*_url` instead.
     */
    first_frame_url?: string;
    last_frame_url?: string;
    /**
     * Multimodal reference inputs (Seedance 2.0). Each entry can be a
     * hosted URL or a data: URI (use `encodeImageUrl` for raw bytes).
     * `reference_images_b64` was removed — fold any raw-base64 entries
     * into `reference_image_urls` as data: URIs.
     */
    reference_image_urls?: string[];
    reference_video_urls?: string[];
    reference_audio_urls?: string[];
    /** Single-input drivers (video-edit / motion-transfer / lip-sync). */
    source_video_url?: string;
    source_image_url?: string;
    source_audio_url?: string;
    watermark?: boolean;
    camera_fixed?: boolean;
    return_last_frame?: boolean;
    seed?: number;
    /** Alternative to `duration` for Seedance 1.0 pro / lite. */
    frames?: number;
    /** Seedance 1.5 pro Draft Mode. */
    draft?: boolean;
    draft_task_id?: string;
    /** "flex" = offline (~50% price); pair with execution_expires_after. */
    service_tier?: string;
    execution_expires_after?: number;
    /** Webhook for state-transition notifications. */
    callback_url?: string;
    user?: string;
    /** Pass-through for provider-specific knobs. */
    [extra: string]: unknown;
}
interface VideoTask {
    id: string;
    status: string;
    usage: Usage;
}
interface VideoUsageTokens {
    completion_tokens?: number;
    total_tokens?: number;
}
/** A file that comes with a finished video. */
interface VideoAttachment {
    /** Its file name, no two alike in one video. */
    name: string;
    /**
     * A `https://files.runapps.ai/g/…` link that works as long as
     * `video_url` does (`expires_at`). `fetch` reads it; opened in a browser
     * it is a download. Keep it with `client.files.putFromURL(path, url)`.
     */
    url: string;
    /** Its MIME type, by the ending of its name. */
    type?: string;
    /** Bytes, when known. */
    size?: number;
}
interface VideoStatus {
    id: string;
    status: string;
    /**
     * Whole percent, 0-100 (never a 0-1 fraction), the same on every model.
     * 100 exactly when `status` is `succeeded`, and it never goes down
     * between polls. Most models report no percentage: theirs stays 0 until
     * done, so treat 0 as "unknown" (show a spinner and the time since
     * `created_at`) rather than a bar stuck at 0%.
     */
    progress: number;
    /**
     * The finished video: a `https://files.runapps.ai/g/…` link, kept near
     * the user for a day and readable by anyone (`<video src>`, fetch, a
     * model's input). To keep it, `client.files.putFromURL(path, video_url)`
     * — the platform copies it on the server, nothing passes through the
     * page.
     */
    video_url?: string;
    /**
     * Unix seconds when `video_url` (and `getContent`) stop working: a day
     * after the video finished (2 hours when the platform answered the
     * gateway's own link, having failed to keep it). Save it before then.
     * Absent when `video_url` lasts (the playground's copy in your storage)
     * or is the provider's own URL, whose lifetime isn't known.
     */
    expires_at?: number;
    error?: string;
    /** Final frame as a separate image — populated when return_last_frame=true. */
    last_frame_url?: string;
    /**
     * Files that come with the video, such as the 3D scene it was rendered
     * from (`white-model.blend`, `white-model.glb`). Absent when there are
     * none; the model's page says what to expect. Look one up by its name.
     */
    attachments?: VideoAttachment[];
    /** Seedance Draft Mode Step1 task id, exposed when the draft succeeds. */
    draft_task_id?: string;
    duration?: number;
    fps?: number;
    resolution?: string;
    ratio?: string;
    seed?: number;
    service_tier?: string;
    /** Upstream-reported tokens (Seedance bills per output token). */
    usage_tokens?: VideoUsageTokens;
    created_at?: number;
    updated_at?: number;
    /**
     * Human-readable credit line that the client SHOULD display alongside
     * the video. Populated by stock-library models (Pexels) whose terms
     * of service require crediting the contributor; AI generators leave
     * it empty. Render verbatim — don't try to parse the format. See
     * ImageResult.attribution for the same convention.
     */
    attribution?: string;
}
/**
 * Which pictures `video.frames()` takes: a time in seconds, a share of
 * the video (`"50%"`), `"first"` or `"last"` (the very last picture, the
 * one a "continue from here" video starts with).
 */
type FrameTime = number | `${number}%` | "first" | "last";
/** Options of `video.frames()`. */
interface VideoFramesOptions {
    /** The pictures to take, in the order answered (up to 30). */
    at?: FrameTime[];
    /** Or this many pictures spread evenly over the video (up to 30). */
    count?: number;
    /** Picture format; JPEG by default. */
    format?: "jpeg" | "png" | "webp";
    /** 1–100 for JPEG and WebP; 90 / 85 by default. */
    quality?: number;
    /** Scale pictures down to fit (never up); the video's own size by default. */
    maxWidth?: number;
    maxHeight?: number;
    /**
     * Run as a job and poll it (true), or answer in one request (false).
     * By default up to 4 pictures are one request and more are a job.
     */
    async?: boolean;
    /** Job polling interval; 1000 ms by default. */
    pollIntervalMs?: number;
    /** Called as a job's pictures are made. */
    onProgress?: (p: {
        done: number;
        total: number;
    }) => void;
    signal?: AbortSignal;
}
/** One picture taken out of a video. */
interface VideoFrame {
    /** The picture's own time in the video, seconds (the frame shown at
     *  the time asked). */
    at: number;
    /** A result link (like a model's result): kept near the reader until
     *  `expires_at`; keep it for good with `files.putFromURL(path, url)`. */
    url: string;
    width: number;
    height: number;
    content_type: string;
}
/** What `video.frames()` answers. */
interface VideoFrames {
    video: {
        duration: number;
        width: number;
        height: number;
        fps: number;
        codec: string;
        frames: number;
    };
    data: VideoFrame[];
    /** Unix seconds when the `url`s stop working. */
    expires_at: number;
    usage: {
        frames: number;
        total_cost: number;
    };
}
/** A frames job as `submitFrames()` / `getFramesStatus()` answer it. */
interface VideoFramesJob extends Partial<VideoFrames> {
    id: string;
    status: "queued" | "running" | "succeeded" | "failed" | (string & {});
    created_at?: number;
    progress?: {
        done: number;
        total: number;
    };
    error?: string;
    /** Why it failed: "unsupported_video" (only H.264 in MP4/MOV is read),
     *  "video_too_large", "video_unreachable", "timeout". */
    code?: string;
}
interface WaitOptions {
    /** Defaults to 5000ms. */
    pollIntervalMs?: number;
    signal?: AbortSignal;
}
declare class VideoService {
    private readonly transport;
    private readonly events;
    constructor(transport: Transport, events: SDKEvents);
    /** Submit a video generation task.
     *
     * Telemetry note: only the submit step fires start/end on
     * `client.events` — the per-call latency reflects the gateway
     * accepting the job, NOT how long upstream takes to render. The
     * caller's poll loop sees status flips but the SDK doesn't emit
     * end events for those (would otherwise leave the badge "active"
     * for as long as the upstream renders, sometimes minutes). */
    generate(model: string, params: VideoGenerateParams, init?: {
        signal?: AbortSignal;
    }): Promise<VideoTask>;
    /** What `generate(model, params)` would cost, without running it. */
    quote(model: string, params: VideoGenerateParams, init?: {
        signal?: AbortSignal;
    }): Promise<Quote>;
    /** Fetch the current status of a task. */
    getStatus(taskID: string, init?: {
        signal?: AbortSignal;
    }): Promise<VideoStatus>;
    /**
     * Poll `getStatus()` until the task reaches a terminal state
     * (`succeeded` / `failed`). Default poll interval is 5s. A poll that
     * fails on the network, with a 5xx or with a 429 is retried (up to 5
     * times in a row or 60 s); if it gives up, the error carries `jobId`
     * and the task is still running, so call `wait()` again later.
     */
    wait(taskID: string, opts?: WaitOptions): Promise<VideoStatus>;
    /**
     * Take pictures out of a video: at given times, the last picture, or
     * a number spread evenly. `url` is the video's address — a result's
     * `video_url`, a file's `url` or `files.url(path)`, or any public http(s)
     * address. Each picture comes back as a result link, to show or to keep
     * with `files.putFromURL(path, frame.url)`.
     *
     * ```ts
     * const { data } = await client.video.frames(status.video_url, { at: ["last"] });
     * // continue the clip from where it ended
     * await client.video.generate(model, { prompt, first_frame_url: data[0].url });
     * ```
     *
     * Only H.264 video in MP4 / MOV (what the platform's video models
     * make, and most cameras and browsers record) is read; anything else
     * fails with `code` "unsupported_video". Charged per picture.
     */
    frames(url: string, opts?: VideoFramesOptions): Promise<VideoFrames>;
    /** Submit-only `frames()`: answers the job at once; finish it with
     *  `waitFrames(id)` or poll `getFramesStatus(id)` (a job survives a
     *  page reload and a server restart). */
    submitFrames(url: string, opts?: Omit<VideoFramesOptions, "async" | "pollIntervalMs" | "onProgress">): Promise<VideoFramesJob>;
    /** One poll of a frames job. */
    getFramesStatus(id: string, init?: {
        signal?: AbortSignal;
    }): Promise<VideoFramesJob>;
    /** Poll a frames job until it ends; throws an `APIError` with `code`
     *  (and `jobId`) when it failed. */
    waitFrames(id: string, opts?: Pick<VideoFramesOptions, "pollIntervalMs" | "onProgress" | "signal">, first?: VideoFramesJob): Promise<VideoFrames>;
    /**
     * Download the raw video bytes for a completed task — only when the page
     * needs the bytes themselves (to edit or analyse them). To keep the
     * video, `client.files.putFromURL(path, status.video_url)` instead: no
     * download into the page and no upload back.
     */
    getContent(taskID: string, init?: {
        signal?: AbortSignal;
    }): Promise<{
        data: Uint8Array;
        contentType: string;
    }>;
}

interface FileObject {
    path: string;
    size: number;
    content_type?: string;
    etag?: string;
    last_modified?: string;
    url: string;
    /** In a team (`client.spaces`): who added the file, by user id. */
    created_by?: string;
    /** In a team: who last changed it. */
    updated_by?: string;
}
interface FileListResult {
    files: FileObject[];
    next_cursor?: string;
}
/** What `deleteMany` / `deleteDir` answer. */
interface DeleteManyResult {
    /** Files deleted; 0 for a dry run. */
    deleted: number;
    /** Dry run only: how many files the same call would delete. */
    matched?: number;
    /** Dry run only: their size in bytes, all together. */
    bytes?: number;
    dry_run?: boolean;
}
interface PutOptions {
    /** The MIME type to store; default the Blob's own, else the path extension's. */
    contentType?: string;
    /** Refuse to overwrite an existing object (gateway returns 409). */
    ifNoneMatch?: boolean;
    /**
     * Write only if the stored object still has this ETag — the one
     * `read()` / `stat()` / a previous `put()` returned. Someone else
     * having written in between makes the gateway answer 412 instead
     * of silently overwriting their version; re-read, merge, put again.
     */
    ifMatch?: string;
    /**
     * Let the write finish after the page goes away (fetch `keepalive`):
     * for a save made on `pagehide`. Browsers cap such bodies at 64 KB in
     * all, and some refuse them on cross-origin requests, so keep it for
     * small, last-moment writes.
     */
    keepalive?: boolean;
    /**
     * Called as the bytes go out, with how many of how many. In a browser;
     * elsewhere once, at the end. The count starts over when a broken
     * connection makes the upload start over.
     */
    onProgress?: OnUploadProgress;
    signal?: AbortSignal;
}
/** The bytes at a path together with the version they are. */
interface FileRead {
    blob: Blob;
    contentType: string;
    /** Pass back as `ifMatch` to write only if nobody else has since. */
    etag?: string;
}
interface SignOptions {
    /** How long the link stays valid, in seconds. Default 3600, at most 7 days. */
    expiresIn?: number;
    /** When true the link downloads instead of displaying inline. */
    download?: boolean;
    signal?: AbortSignal;
}
interface ListOptions {
    prefix?: string;
    cursor?: string;
    limit?: number;
    /**
     * Shell-style pattern, post-filtered after the underlying S3 list:
     *   *      any chars except `/`
     *   **     any chars including `/`
     *   ?      single non-slash char
     *   [abc]  character class
     *
     * Examples:
     *   client.files.list({ glob: "*.png" })
     *   client.files.list({ glob: "projects/*\/assets/*.png" })
     *   client.files.list({ prefix: "projects/", glob: "**\/*.wav" })
     *
     * S3 has no native glob — the gateway extracts the longest literal
     * head of the pattern as the underlying prefix scan, then filters
     * the rest in process.  Patterns must match the WHOLE path; no
     * implicit anchoring needed.
     */
    glob?: string;
    signal?: AbortSignal;
}
interface PutFromURLOptions {
    contentType?: string;
    ifNoneMatch?: boolean;
    ifMatch?: string;
    signal?: AbortSignal;
}
/**
 * One rule of a file token: one permission on a file, or on a folder when
 * the path ends in `/` (everything below it). `create` only makes new
 * files (an existing one answers 409); `write` also overwrites, and
 * implies read and create; `remove` deletes.
 */
type FileTokenRule = {
    read: string;
} | {
    create: string;
} | {
    write: string;
} | {
    remove: string;
};
interface FileTokenOptions {
    /** Up to 8 rules. Paths are in this user's files for this app; `_public/` cannot be named. */
    rules: FileTokenRule[];
    /**
     * A server token: honoured only by this app's own server functions (a
     * route declared `"auth": "token"`, through `ctx.files`), never by a
     * browser or script that holds it. Put it in a link, and check in the
     * function what the link may do. Default false: a plain token, usable by
     * anyone who holds it at its `url`.
     */
    server?: boolean;
    /** Up to 32 characters, readable in a function as `ctx.token.label` (e.g. the link's id). */
    label?: string;
    /**
     * Seconds. A plain token lasts at most 7 days (also the default). A
     * server token may pass 0 or leave it out: it lasts until revoked.
     */
    expiresIn?: number;
    /** Requests a minute (default 120, at most 600) and at once (default 10, at most 20). */
    limits?: {
        perMinute?: number;
        concurrent?: number;
    };
    signal?: AbortSignal;
}
interface FileToken {
    /** The token: `t2.…`, a few hundred characters. Keep it in the signer's own files to show the link again. */
    token: string;
    /** Its id (16 hex), for `tokenStats`. */
    id: string;
    /** ISO time, or null for a server token that does not expire. */
    expires_at: string | null;
    server: boolean;
    /** `https://files.runapps.ai/f/<token>`: append `/<path>` (or `/<folder>/?list`) for a plain token. */
    url: string;
}
interface FileTokenStats {
    calls: number;
    refused: number;
    since: string | null;
}
type BatchOp = {
    op: "put_url";
    path: string;
    src_url: string;
    content_type?: string;
    if_none_match?: boolean;
    if_match?: string;
} | {
    op: "del";
    path: string;
} | {
    op: "move";
    from: string;
    to: string;
} | {
    op: "copy";
    from: string;
    to: string;
} | {
    op: "exists";
    path: string;
} | {
    op: "stat";
    path: string;
};
interface BatchResult {
    ok: boolean;
    error?: string;
    object?: FileObject;
    exists?: boolean;
}
declare class FilesService {
    private readonly transport;
    /** When given, every call emits request:start / end / error so the
     *  badge can show it in flight; the sync engine's own file traffic
     *  uses a service without one. */
    private readonly events?;
    /** Which folder of the app's: "" its own data (`client.files`),
     *  "/spaces/<id>" its folder in a team (`client.spaces`), "/drive" its
     *  folder in the user's drive (`client.drive`). */
    private readonly root;
    /**
     * URL prefix for every file call.
     *
     * When the client was constructed with `project`, requests go to the
     * project-scoped form — `/v1/p/<project>/files/...` — instead of the
     * bare `/v1/files/...`.
     *
     * This matters because the unscoped URL is byte-identical across apps:
     * two bundles built from the same template both read
     * `projects/index.json`, so anything keying on URL alone (starting
     * with the browser's HTTP cache, which ignores request headers and is
     * partitioned by registrable domain, not by subdomain) cannot tell
     * them apart.  Putting the project in the path makes the URL unique
     * per app.  The gateway still authorizes purely from the token and
     * rejects a scope that disagrees with it, so this is a correctness
     * measure, not a permission one.
     */
    private readonly legacyBase;
    private readonly project;
    private readonly filesBase;
    private baseCache;
    private appInfo;
    /** From this size files go straight to the storage near the user; 0 =
     *  the gateway named none. */
    private directMin;
    private directPausedUntil;
    private basePending;
    constructor(transport: Transport, project?: string, 
    /** When given, every call emits request:start / end / error so the
     *  badge can show it in flight; the sync engine's own file traffic
     *  uses a service without one. */
    events?: SDKEvents | undefined, 
    /** `false`: stay on the classic /v1 paths; a string: use this as the
     *  per-user base instead of asking the gateway. */
    filesBase?: string | false, 
    /** Which folder of the app's: "" its own data (`client.files`),
     *  "/spaces/<id>" its folder in a team (`client.spaces`), "/drive" its
     *  folder in the user's drive (`client.drive`). */
    root?: string);
    /**
     * The URL prefix for file calls, resolved once per signed-in user.
     *
     * Newer gateways answer `GET /v1/files-base` with a per-user base on
     * the files host — `https://files.runapps.ai/u/<hash>` — so every
     * file URL is unique to its user as well as to its app, and file
     * traffic leaves the main site. The `/files` or `/p/<app>/files` tail
     * is appended here. A gateway without that endpoint, or a failure to
     * reach it, falls back to the classic path on the main base. The
     * result is cached against a fingerprint of the token: a different
     * user signing in gets their own base.
     */
    private base;
    /** The app these files are of, as the platform names it to this user.
     *  @internal */
    app(): Promise<{
        id: string;
        name: string;
    } | null>;
    /** The address of something beside this folder's files: "grants/x" is
     *  …/drive/grants/x. @internal */
    beside(tail: string): Promise<string>;
    /** Run one file call, with badge events when the service has a bus. */
    private run;
    /**
     * Upload `body` to `path`.  Returns the resulting FileObject — its
     * `url` is the stable public address for that path.
     *
     * `body` accepts anything `fetch` accepts as a request body: Blob,
     * File, ArrayBuffer, ArrayBufferView, FormData (rare here),
     * ReadableStream, or a string.
     *
     * Where the platform has storage near the user, a large file goes
     * straight there and is usable as soon as it has arrived; otherwise,
     * and whenever that fails, it goes through the platform's server. The
     * result is the same.
     */
    put(path: string, body: BodyInit, opts?: PutOptions): Promise<FileObject>;
    /** This write's place among the page's writes of the same file. */
    private turn;
    private fileName;
    /** A write that is sent once: earlier ones are not sent again after it. */
    private supersede;
    /** The upload straight to the storage near the user. Null when there is
     *  none for this file, or it could not be reached: the caller then
     *  sends the file through the server. A write that is refused (no
     *  balance, a condition that fails) throws, as it would there; so does
     *  one that failed after a later write of the same file had begun. */
    private putDirect;
    /** Convenience: upload string content with sensible content-type. */
    putString(path: string, content: string, opts?: PutOptions): Promise<FileObject>;
    /**
     * Download the bytes at `path` as a Blob.  Use `URL.createObjectURL`
     * to get a temporary local URL, or persist the bytes elsewhere.
     * Bundles that just need to render an asset should use the FileObject's
     * `.url` directly instead — that's a stable public URL with no token.
     */
    get(path: string, init?: {
        signal?: AbortSignal;
    }): Promise<Blob>;
    /**
     * Like `get`, but also returns the ETag of the bytes, so a later
     * `put(path, body, { ifMatch: etag })` writes only if the file is
     * still the version that was read.
     */
    read(path: string, init?: {
        signal?: AbortSignal;
        ifNoneMatch?: string;
    }): Promise<FileRead>;
    private readRaw;
    /**
     * Read a JSON file and its version in one call. A missing file is
     * `{ value: undefined, etag: undefined }`, so a first save can pass
     * `ifNoneMatch: true` and a later one `ifMatch: etag`.
     */
    readJSON<T = unknown>(path: string, init?: {
        signal?: AbortSignal;
        ifNoneMatch?: string;
    }): Promise<{
        value: T | undefined;
        etag?: string;
        notModified?: boolean;
        serverTime?: number;
    }>;
    /** Stat: HEAD-only object metadata. */
    stat(path: string, init?: {
        signal?: AbortSignal;
    }): Promise<FileObject>;
    /** Returns true iff the path resolves to an existing object. */
    exists(path: string, init?: {
        signal?: AbortSignal;
    }): Promise<boolean>;
    /** Delete the object at `path`.  Idempotent. */
    del(path: string, init?: {
        signal?: AbortSignal;
    }): Promise<void>;
    /** List objects.  Pass an empty / omitted prefix for the root. */
    list(opts?: ListOptions): Promise<FileListResult>;
    /**
     * Bulk delete: removes every object whose path starts with `prefix`
     * AND (when set) matches `glob`.  Returns the count of deleted
     * objects.  A prefix is a plain string match, not a folder: "tmp"
     * also takes "tmp-old/…" and "tmp.txt" — to delete one folder use
     * `deleteDir`.  A prefix that names every file of the app ("", "/",
     * ".") is refused unless a glob says so (`glob: "**"`).
     *
     * `dryRun: true` deletes nothing and answers what the same call would
     * delete: `matched` files of `bytes` in all.
     *
     *   client.files.deleteMany({ prefix: "tmp/" })          // wipe a directory
     *   client.files.deleteMany({ glob: "**\/*.tmp" })       // wipe by pattern
     *   client.files.deleteMany({ prefix: "logs/", glob: "*.bak" })
     *   client.files.deleteMany({ prefix: "logs/", dryRun: true })  // { deleted: 0, matched, bytes }
     */
    deleteMany(opts: {
        prefix?: string;
        glob?: string;
        dryRun?: boolean;
    }, init?: {
        signal?: AbortSignal;
    }): Promise<DeleteManyResult>;
    /**
     * Deletes one folder and everything under it, and nothing beside it:
     * `deleteDir("tmp")` removes "tmp/a.txt" and "tmp/x/y.png", never
     * "tmp-old/…" or "tmp.txt".  The path is the folder's, with or without
     * the closing slash; the app's root ("", "/", ".") and a path with ".."
     * are refused before any request.  A folder that does not exist
     * deletes nothing (`deleted: 0`).  It cannot be undone: ask the user
     * first, with `dryRun: true` to say how much it is.
     *
     *   const { matched, bytes } = await client.files.deleteDir("drafts/old", { dryRun: true });
     *   if (await confirm(`Delete ${matched} files?`)) await client.files.deleteDir("drafts/old");
     */
    deleteDir(path: string, opts?: {
        dryRun?: boolean;
        signal?: AbortSignal;
    }): Promise<DeleteManyResult>;
    /** Atomic rename (copy + delete server-side). */
    move(from: string, to: string, init?: {
        signal?: AbortSignal;
    }): Promise<FileObject>;
    /** Server-side copy. */
    copy(from: string, to: string, init?: {
        signal?: AbortSignal;
    }): Promise<FileObject>;
    /**
     * A time-limited link to a private file that needs no token: put it in
     * `<img src>`, `<video src>` or `<a href download>`. The link is for
     * this user's copy of the file in this app; it expires after
     * `expiresIn` seconds (default one hour, at most seven days) and is
     * never cached, so it always shows the current bytes. For a permanent
     * public address use the FileObject's `url` instead.
     */
    url(path: string, opts?: SignOptions): Promise<string>;
    /** Signed links for several paths at once (up to 200): `{ path: url }`. */
    urls(paths: string[], opts?: SignOptions): Promise<Record<string, string>>;
    /**
     * Sign a token that lets whoever holds it reach some of this user's
     * files in this app: the paths its rules name, and nothing else. What
     * they write is stored in this user's files and counts as this user's
     * storage. Nothing is stored for the token; it ends when it expires, or
     * for every token this user signed for the app at once ("Revoke links"
     * on the RunApps home screen, or removing the app).
     *
     *   // A drop box: anyone with the link can add files, not read them.
     *   const t = await client.files.sign({ rules: [{ create: "inbox/" }], expiresIn: 86400 });
     *   // PUT `${t.url}/inbox/<name>` with the file as the body
     */
    sign(opts: FileTokenOptions): Promise<FileToken>;
    /** How often a token was used and refused since the platform last started (kept in memory only). */
    tokenStats(id: string, init?: {
        signal?: AbortSignal;
    }): Promise<FileTokenStats>;
    /**
     * Ask the gateway to fetch `srcURL` and store the body at `path`.
     * Saves a round trip vs downloading then re-uploading.  `srcURL`
     * must be a public http(s) URL (private/loopback hosts rejected).
     */
    putFromURL(path: string, srcURL: string, opts?: PutFromURLOptions): Promise<FileObject>;
    /**
     * Pipeline several file ops in one round trip.  Operations execute
     * sequentially server-side; one op failing does not abort the rest.
     * Inspect each result.ok individually.
     *
     * Auto-chunks: the gateway caps a single batch at 64 ops and returns
     * 400 "too many ops" above that.  This method splits long input into
     * 30-op chunks, awaits each chunk in order, and concatenates the
     * results — so callers can hand it 1000 ops in a single call.
     * Chunks run serially (not in parallel) to preserve the
     * "operations execute in submission order" contract.
     */
    batch(ops: BatchOp[], init?: {
        signal?: AbortSignal;
    }): Promise<BatchResult[]>;
    private batchRaw;
}

type SpaceRole = "view" | "add" | "edit" | "owner";
/** A team the signed-in user is in. */
interface SpaceInfo {
    id: string;
    name: string;
    /** The user's own role in it. */
    role: SpaceRole;
    owner_id: string;
    /** How many people are in it. */
    members: number;
    created_at: string;
}
/** Someone in a team. Members see each other's name and picture, never
 *  an email address. */
interface SpaceMember {
    id: string;
    name: string;
    avatar: string;
    role: SpaceRole;
    joined_at: string;
}
/** One entry of a team folder's change feed. */
interface SpaceChange {
    /** Path inside the app's folder of the team. */
    path: string;
    op: "put" | "delete";
    /** Who wrote or deleted it (a user id). */
    by: string;
    /** Who added the file in the first place (a user id), as the server
     *  recorded it: the author `can()` goes by. */
    created_by?: string;
    seq: number;
}
interface SpaceChanges {
    changes: SpaceChange[];
    /** Ask from here next time. */
    seq: number;
    /** More changes wait: ask again at once from `seq`. */
    more: boolean;
    /** The cursor was too old to trust: forget what was read and follow
     *  the feed again from 0. */
    reset: boolean;
}
/** What `Space.can` asks about. */
type SpaceOp = "read" | "create" | "write" | "delete";
/** One team, as the app sees it: its folder of the app's files, its
 *  members and its change feed. */
declare class Space {
    private readonly transport;
    private readonly project;
    info: SpaceInfo;
    private readonly me;
    /** The app's folder in this team: the same calls as `client.files`
     *  (put, get, list, putFromURL, move, copy, delete, url, urls, …),
     *  except file tokens (`sign` with rules) and direct uploads. A file's
     *  `url` is a read link of 24 hours that stops working when the member
     *  leaves the team; `urls()` gives fresh ones. */
    readonly files: FilesService;
    constructor(transport: Transport, project: string | undefined, info: SpaceInfo, events: SDKEvents | undefined, filesBase: string | false | undefined, me: () => Promise<string | undefined>);
    get id(): string;
    get name(): string;
    get role(): SpaceRole;
    private path;
    /** Everyone in the team, the owner first. */
    members(): Promise<SpaceMember[]>;
    /**
     * What changed in the app's folder of this team after `since` (0 = from
     * the start), in order. Keep `seq` and ask again later to follow what
     * the other members do; a deleted file shows as `op: "delete"`.
     */
    changes(since?: number, opts?: {
        limit?: number;
    }): Promise<SpaceChanges>;
    /**
     * Whether the user's role allows `op`, on `file` when given (a listed
     * file, or its `created_by`): read always; create from "add"; write and
     * delete from "edit", or from "add" for a file the user added. For
     * showing or hiding controls — the server decides.
     */
    can(op: SpaceOp, file?: Pick<FileObject, "created_by"> | string): Promise<boolean>;
}
declare class SpacesService {
    private readonly transport;
    private readonly project;
    private readonly events;
    private readonly filesBase;
    private cache;
    private meID;
    constructor(transport: Transport, project: string | undefined, events: SDKEvents | undefined, filesBase: string | false | undefined);
    private me;
    private wrap;
    /** The teams the signed-in user is in, oldest first; [] when none. */
    list(): Promise<Space[]>;
    /** One team the user is in. Throws APIError 404 "space_not_found"
     *  when there is none by that id, or the user is not in it. */
    get(id: string): Promise<Space>;
    /** The site's page where teams are made and their members managed
     *  (open it in a new tab); with an id, that team's page. */
    manageURL(id?: string): string;
}

interface BrowserAuthOptions {
    /**
     * Origin where the RunApps gateway lives — also the page that issues
     * tokens at /api/sdk/grant.  Default `https://www.runapps.ai`.
     */
    origin?: string;
    /** The app bar's data (dock.ts); without it no bar is shown. */
    dock?: DockSource;
    /**
     * How a missing token is obtained. `"redirect"` (default) navigates
     * the page to the grant flow and back, which discards unsaved work in
     * the page. `"popup"` opens the grant flow in a popup window and waits:
     * the popup lands back on this origin with the token, which it stores,
     * and this page picks it up through the `storage` event — so it works
     * under COOP, where popups lose their `window.opener`. A blocked popup
     * falls back to the redirect.
     */
    signInMode?: "redirect" | "popup";
    /**
     * Pin the grant flow to a named runapps.ai project.  When set, the
     * SDK passes `project_id=<value>` to `/api/sdk/grant`, asking the
     * gateway to mint a project-bound `rrt_*` resource token for THAT
     * project regardless of which (origin, app) pair the bundle is
     * served from.
     *
     * Use cases:
     *   - **Local dev** for a 1:1 bundle/project app: the localhost
     *     origin isn't registered with any project, so without this
     *     option the grant flow can't pick one and `client.files` 403s
     *     on every call.  Pin the project explicitly and `pnpm dev`
     *     hits the same files namespace as production.
     *   - **Multi-tenant bundles** that let the user pick a project at
     *     runtime — pass the chosen project id, then call `signOut()` +
     *     `signIn()` (or reconstruct the client) on switch.
     *
     * Omit to keep the default behaviour: the gateway derives the
     * project from the registered (origin, app) pair.
     */
    project?: string;
    /** The client's event bus: the bar shows the calls going on. */
    events?: SDKEvents;
    /** "Report a problem" (`client.report`), offered in the bar; its line
     *  turns red for a while after an uncaught error of the page. */
    report?: {
        recorder: ProblemRecorder;
        open: () => void;
    };
}
interface BrowserUser {
    id?: string;
    name?: string;
}
/**
 * BrowserAuth encapsulates the browser-side auth state for a RunApps
 * client.  Exposes:
 *
 *   - getToken()       fresh bearer (auto-refreshes / signs in)
 *   - signIn()         force a redirect to the grant page
 *   - user             { id, name } — null until signed in
 *   - onTokenChange(fn) subscribe to token (re)acquisition
 *
 * Construct once per page; the SDK passes its `getToken` as the
 * transport's `apiKeyResolver`.
 */
declare class BrowserAuth {
    private readonly origin;
    private readonly dock;
    private readonly project;
    private readonly events;
    private readonly tracker;
    private readonly report;
    private token;
    private expiresAt;
    /** The last user this page acted for, also after a sign-out. */
    private lastUserId;
    /** @internal Set by a client that syncs: another tab signed in as
     *  somebody else, whose the shared local database now becomes. */
    onUserReplaced: (() => void) | null;
    private signInMode;
    private popupWait;
    private popupOpenedAt;
    private userInfo;
    private listeners;
    private identityListeners;
    private parentHandshake;
    private signingIn;
    constructor(opts?: BrowserAuthOptions);
    /** The token held now, if fresh — never signs in. */
    peekToken: () => string | null;
    /** Public token-fetcher; pass to RunApps as `apiKeyResolver`. */
    getToken: () => Promise<string>;
    /** Subscribe to (re)acquisition events. Returns an unsubscribe fn. */
    onTokenChange(handler: (token: string) => void): () => void;
    /** @internal Subscribe to any change of who is signed in, including
     *  a sign-in or sign-out in another tab. */
    onIdentityChange(handler: () => void): () => void;
    /** Currently-authenticated user, or null. */
    get user(): BrowserUser | null;
    /**
     * True iff a cached bearer token is present AND not within the
     * 60-second pre-expiry refresh margin.  Use this — not `user !==
     * null` — to decide whether to show "please sign in" UI: the user
     * metadata is only populated when the SDK was fed fresh user info
     * (post-redirect fragment carries it; iframe handshake carries it;
     * an older localStorage save format may have persisted only the
     * token).  A token without metadata is still a fully-usable
     * session — every gateway call will succeed — and prompting the
     * user to sign in there causes a redirect that loses session
     * continuity for no reason.
     */
    hasFreshToken(): boolean;
    /**
     * A stable id for whose data is on this browser, or null when nobody
     * is signed in. The user's id when the grant carried one; otherwise
     * derived from the token, which is bound to one user and one app and
     * never rotates. Used by Sync to tell an account switch.
     */
    ownerId(): string | null;
    /**
     * Clear the cached token and user and the persisted copy in
     * localStorage.  Next gateway call will trigger a redirect to the
     * grant page — i.e. the standard sign-in flow.  Wire this to a
     * "Sign out" button in the bundle's settings UI.
     *
     * Does NOT redirect on its own; the bundle decides whether to
     * also navigate the user (e.g. to a logged-out splash page) or
     * just refresh state and let the next API call re-prompt.
     */
    signOut(): void;
    /**
     * Drop the in-memory + persisted token without setting the sticky
     * "signed out" flag.  Used by the transport layer when the gateway
     * returns 401 (token revoked server-side, e.g. user unsubscribed in
     * another tab).  The next `getToken()` will trigger the standard
     * `signIn()` redirect-grant flow and the user re-auths transparently.
     */
    invalidate(): void;
    /** Start the grant flow: a redirect (default) or, in popup mode, a
     *  popup window — then the returned promise resolves once the token
     *  has arrived (and rejects if the popup is closed first). */
    signIn(): Promise<void> | void;
    private grantUrlForThisPage;
    /** Popup grant flow. One popup at a time; concurrent callers share it. */
    private signInPopup;
    /** Resolves on the next click, tap or key press anywhere in the page. */
    private waitForUserGesture;
    private waitForPopupToken;
    /**
     * Build the `/api/sdk/grant?…` URL the user is redirected to.  Split
     * out so tests can assert URL formation without a `window` context;
     * `signIn` is the only production caller.
     *
     * Public surface, but namespaced under `_buildGrantUrlForTest` so it
     * doesn't show up in IntelliSense as a normal API.
     */
    _buildGrantUrlForTest(args: {
        pageOrigin: string;
        app: string;
        redirectTo: string;
        scheme: "light" | "dark";
    }): string;
    /**
     * Return the localStorage keys this instance reads / writes for its
     * persisted token + sign-out flag.  Exposed for tests so we can
     * assert per-project namespacing without a real DOM; not part of
     * the public API surface (the leading underscore + `ForTest` suffix
     * is the SDK's convention for this).
     */
    _storageKeysForTest(): {
        auth: string;
        signedOut: string;
    };
    private buildGrantUrl;
    private nowSec;
    private tokenIsFresh;
    private inIframe;
    private setToken;
    /** Tell the subscribers: onTokenChange for a token acquired,
     *  onIdentityChange for any change (also signing out in another tab). */
    private notifyTokenChange;
    private savePersisted;
    private loadPersisted;
    private clearPersisted;
    private isSignedOut;
    private markSignedOut;
    private clearSignedOut;
    /** Parse the #runapps_token=… fragment (or the older #runjobs_token=…),
     *  install, then strip it. */
    private consumeFragment;
    /** postMessage handshake with the dashboard parent (iframe path). */
    private requestTokenFromParent;
    /** The app bar, for whoever is signed in; not in a frame, whose page
     *  has one. */
    private showDock;
}

/** Where an opened or saved file is: the app's folder in the drive, the
 *  app's own data, somewhere the user chose in the drive, or this device. */
type DriveWhere = "drive" | "app" | "picked" | "device";
/** Whose a chosen file is: the user's own, or a team's. */
interface DriveFrom {
    kind: "mine" | "team";
    team?: {
        id: string;
        name: string;
    };
    /** The app of the user's that published it (`drive.published()`). */
    app?: {
        id: string;
        name: string;
        slug: string;
    };
}
/** An app of the user's with files it has published. */
interface PublishedApp {
    id: string;
    name: string;
    slug: string;
    icon: string;
    /** Newest first. */
    files: DriveFile[];
}
interface DriveOptions {
    /** Top folders of `client.files` the file window leaves out: the app's
     *  own data, which nobody should open by hand. `true` leaves all of it out. */
    hide?: string[] | true;
}
interface DriveOpenOptions {
    /** MIME types ("image/*") and endings (".psd"), as `<input accept>`. */
    accept?: string | string[];
    multiple?: boolean;
    /** For "From this device": `<input capture>`. */
    capture?: string;
}
interface DriveSaveAsOptions {
    /** The name suggested; its ending is kept when the user leaves it out.
     *  It may start with a folder ("Exports/report.pdf"). */
    name: string;
    type?: string;
    /** Leave out "Save to this device". */
    device?: boolean;
}
interface DriveSaveOptions {
    /** The file's name in the app's folder; may start with a folder. A name
     *  that is taken becomes "name (2).ext". */
    name: string;
    type?: string;
    /** The corner note that says where it went (default true, in a page). */
    note?: boolean;
    onProgress?: OnUploadProgress;
    signal?: AbortSignal;
}
interface DrivePickOptions {
    accept?: string | string[];
    multiple?: boolean;
    /** Ask to write the files back too (`file.save`), for a day. */
    write?: boolean;
}
/** What the save window gives for a chosen place. */
interface DrivePlace {
    name: string;
    from: DriveFrom;
    /** Writes the file there. Once, within 15 minutes. */
    put(body: Blob | string, opts?: {
        type?: string;
        onProgress?: OnUploadProgress;
        signal?: AbortSignal;
    }): Promise<DriveFile>;
    /** The same with bytes the server fetches (a result's link). */
    putFromURL(url: string, opts?: {
        type?: string;
    }): Promise<DriveFile>;
}
/** A file as the server lends it (gateway/drive_grants.go). */
interface LentFile {
    name: string;
    size: number;
    type: string;
    modified?: string;
    etag?: string;
    url: string;
    grant?: string;
    expires_at: number;
    from?: DriveFrom;
}
/**
 * A file the user opened or saved, wherever it is. The app reads it and
 * saves it back the same way for every place.
 */
declare class DriveFile {
    private readonly drive;
    readonly where: DriveWhere;
    name: string;
    size: number;
    type: string;
    modified: Date | undefined;
    /** Its path in `drive.files` ("drive") or `client.files` ("app"). */
    readonly path: string | undefined;
    readonly from: DriveFrom | undefined;
    private etag;
    /** @internal */
    url: string | undefined;
    private grant;
    private local;
    /** @internal */
    constructor(drive: DriveService, where: DriveWhere, f: {
        name: string;
        size?: number;
        type?: string;
        modified?: Date;
        path?: string;
        etag?: string;
        url?: string;
        grant?: string;
        from?: DriveFrom;
        local?: Blob;
    });
    /** Whether `save` writes it back where it is. A file of this device, or
     *  one the user may only read, is saved with `drive.saveAs`. */
    get canSave(): boolean;
    /** Its address on the files host, for a small picture. @internal */
    get publicURL(): string | undefined;
    /** The same file, moved: this handle follows it. @internal */
    follow(to: DriveFile): void;
    /** A name to keep (a recent-files list, the document last open) and give
     *  back to `drive.at()`: "drive:/Reports/plan.docx". Null for what cannot
     *  be reached again later. */
    get ref(): string | null;
    blob(opts?: {
        signal?: AbortSignal;
    }): Promise<Blob>;
    file(opts?: {
        signal?: AbortSignal;
    }): Promise<File>;
    text(opts?: {
        signal?: AbortSignal;
    }): Promise<string>;
    /**
     * Writes it back where it is. When someone else (another device, a team
     * member) has changed it since it was read, the user is asked first: the
     * answer is false when they keep the other version. `force` replaces it
     * without asking; with no page to ask in, the write fails with a 412.
     */
    save(body: Blob | string, opts?: {
        force?: boolean;
        type?: string;
        onProgress?: OnUploadProgress;
        signal?: AbortSignal;
    }): Promise<boolean>;
    private write;
    /** The version there now; "" when the file is gone. */
    private current;
}
declare class DriveService {
    private readonly transport;
    private readonly appFiles;
    private readonly project;
    private readonly options;
    private readonly auth;
    private readonly sendButton?;
    /** The app's own folder in the user's drive (我的网盘/<app>): the same
     *  calls as `client.files`. What the user makes with the app goes here,
     *  with a name a person would give it. */
    readonly files: FilesService;
    /** @internal */
    constructor(transport: Transport, appFiles: FilesService, project: string | undefined, events: SDKEvents | undefined, filesBase: string | false | undefined, options?: DriveOptions, auth?: BrowserAuth | null, sendButton?: ((blob: Blob, name: string, done: () => void) => HTMLElement) | undefined);
    /**
     * Saves a file in the app's folder without asking anything, and shows in
     * the page's corner where it went, with "Open" and "Change place…". A
     * name that is taken gets a number. For an export button; `saveAs` asks.
     */
    save(body: Blob | string, opts: DriveSaveOptions): Promise<DriveFile>;
    /**
     * The same with a file the server fetches itself: a model's result, a
     * file's `url`. Nothing passes through the page, so a long video is kept
     * in a moment.
     */
    saveFromURL(url: string, opts: Omit<DriveSaveOptions, "onProgress">): Promise<DriveFile>;
    /**
     * Publishes a file: a copy in the app's `_published` folder in the user's
     * drive, which every app of theirs can open. The others show it in their
     * file window under this app's name. Takes what the app made, or a file
     * of the drive. A name that is taken gets a number.
     */
    publish(body: Blob | string | DriveFile, opts?: Partial<DriveSaveOptions>): Promise<DriveFile>;
    /**
     * The same with a file the server fetches itself: a model's result, a
     * file's `url`. Nothing passes through the page.
     */
    publishFromURL(url: string, opts: Omit<DriveSaveOptions, "onProgress">): Promise<DriveFile>;
    /**
     * For a publish button of the app's own: what publishing does, in one
     * line and the page's language, shown while the pointer rests on the
     * button or the keyboard is on it. The SDK's own buttons have it.
     */
    publishTip(button: HTMLElement): void;
    /** What a send button holds, published. @internal */
    publishSource(s: {
        name?: string;
        type?: string;
    } & ({
        blob: Blob;
    } | {
        path: string;
    } | {
        url: string;
    })): Promise<void>;
    /**
     * What the user's other apps have published, newest first: the file
     * window lists it by itself. The files are read as any other
     * (`file.blob()`) and never written: an app works on a copy.
     */
    published(): Promise<PublishedApp[]>;
    private notePublished;
    /** The corner note of a saved file; with the bytes it can be sent on to another app too. */
    private noteSaved;
    /** Writes a new file, numbering its name when taken. */
    private create;
    private numberedWrite;
    /** The drive page at a folder of the app's: an address for a link. */
    private pageOf;
    /** A saved file moved to a place the user chooses; null when they don't. */
    private elsewhere;
    /** The file a `ref` names. Nothing is asked of the server until it is
     *  read, which throws a 404 when it is no longer there. */
    at(ref: string): DriveFile;
    /** The files the user last changed, newest first: the app's folder in the
     *  drive, and the app's own data of before there was a drive. */
    recent(opts?: {
        accept?: string | string[];
        limit?: number;
    }): Promise<DriveFile[]>;
    /** Everything in one of the two folders that a person may see. @internal */
    listed(where: "drive" | "app"): Promise<DriveFile[]>;
    /**
     * The platform's window for opening files: the app's folder in the drive,
     * what the app stored before there was a drive, this device, and
     * "Elsewhere…" for the rest of the drive and the user's teams. Answers the
     * files chosen, [] when the user closes it.
     */
    open(opts?: DriveOpenOptions): Promise<DriveFile[]>;
    /**
     * The window for saving: a name and a folder in the app's folder, this
     * device, or "Elsewhere…". Answers the saved file (keep it: its `save`
     * writes there again), or null when the user closes it. `body` may be a
     * function, called with the name once the user has chosen, for a file
     * that takes work to make. A write that fails is told in the window.
     * Its "Publish" button puts the file where the user's other apps can open
     * it, in place of the folder shown.
     */
    saveAs(body: Blob | string | ((name: string) => Blob | Promise<Blob>), opts: DriveSaveAsOptions): Promise<DriveFile | null>;
    private env;
    /**
     * Lets the user choose files anywhere in their drive or their teams', in
     * a window of the platform's site. Call it from a click: a window opens.
     * The app can read what was chosen for a day, and write it back too with
     * `write: true` where the user may. [] when they close it.
     */
    pick(opts?: DrivePickOptions): Promise<DriveFile[]>;
    /** Lets the user choose a name and a place anywhere in their drive or
     *  their teams' for one file; null when they close the window. */
    pickSave(opts: {
        name: string;
        size?: number;
    }): Promise<DrivePlace | null>;
    private ask;
    /** @internal */
    filesOf(where: DriveWhere): FilesService;
    /** @internal */
    fetchLent(url: string, signal?: AbortSignal): Promise<Response>;
    /** @internal */
    writeGrant(grant: string, blob: Blob, opts: {
        etag?: string;
        onProgress?: OnUploadProgress;
        signal?: AbortSignal;
    }): Promise<LentFile>;
    private stored;
    private lent;
    /** An error of a file read or write in a sentence for the user, in the
     *  page's language. */
    explain(err: unknown): string;
}

interface EmbeddingsParams {
    /** Single string OR array of strings — gateway forwards either
     *  shape verbatim. Passing a string returns `data: [{...}]` (1
     *  element), passing an array returns one element per input. */
    input: string | string[];
    /** OpenAI per-end-user observability tag. */
    user?: string;
    /** "float" (default) or "base64". `base64` packs vectors as
     *  little-endian float32 + base64-encoded — saves bandwidth for
     *  high-D embeddings (3072-D × 1000 docs is ~3× smaller than the
     *  JSON float-array form). */
    encoding_format?: "float" | "base64";
    /** Truncate the output vector. text-embedding-3-* only — other
     *  models reject. */
    dimensions?: number;
}
interface Embedding {
    object: "embedding";
    /** Vector. When `encoding_format` was "float" (default), this is
     *  `number[]`. When "base64", this is the encoded `string`. */
    embedding: number[] | string;
    index: number;
}
/** OpenAI's usage block plus the gateway's billing extension
 *  (`total_cost` in USD).
 *
 *  Shape parallels the `Usage` type used by chat / image / video so
 *  callers can read `.total_cost` on every response uniformly. */
interface EmbeddingsUsage extends Usage {
    prompt_tokens: number;
    total_tokens: number;
}
interface EmbeddingsResponse {
    object: "list";
    data: Embedding[];
    model: string;
    usage: EmbeddingsUsage;
}
declare class EmbeddingsService {
    private readonly transport;
    private readonly events;
    constructor(transport: Transport, events: SDKEvents);
    /**
     * Create one or more embeddings.
     *
     * ```ts
     * const r = await client.embeddings.create("text-embedding-3-small", {
     *   input: ["alpha", "beta"],
     *   dimensions: 1536,
     * });
     * for (const e of r.data) {
     *   console.log(e.index, (e.embedding as number[]).slice(0, 4));
     * }
     * console.log(`Cost: $${r.usage.total_cost.toFixed(6)}`);
     * ```
     */
    create(model: string, params: EmbeddingsParams, init?: {
        signal?: AbortSignal;
    }): Promise<EmbeddingsResponse>;
}

/** How a sender words a send: "edit" (work on it) or "open" (show it). */
type HandoffAction = "open" | "edit";
/** An app that takes a file type (`client.apps.receivers`). */
interface ReceiverApp {
    slug: string;
    name: string;
    icon_url: string;
    /** Where the app runs (https://<slug>.runapps.dev). */
    url: string;
    /** The actions it offers for the type: "edit", "open". */
    actions: HandoffAction[];
}
/** A file in a handoff: a files-host link and what it is. */
interface HandoffFile {
    url: string;
    name: string;
    type: string;
    size?: number;
}
/** A file to send: a path in this app's storage, a Blob, or a link on the
 *  files host this app already holds (a signed or public link). */
type HandoffSource = {
    path: string;
    name?: string;
    type?: string;
} | {
    blob: Blob;
    name: string;
    type?: string;
} | {
    url: string;
    name: string;
    type?: string;
    size?: number;
};
interface SendOptions {
    files: HandoffSource[];
    /** "edit" (default) or "open": how the receiver is asked to treat it. */
    action?: HandoffAction;
}
/**
 * What a receive handler may answer besides doing the work:
 *  - `"later"`: the user put it off. It stays in the inbox and is offered
 *    again the next time the app starts (not to the other tabs now).
 *  - `"pass"`: not here (e.g. no document open in this tab). It stays, and
 *    another open tab of the app may take it.
 * Returning anything else (or nothing) means taken: it leaves the inbox.
 */
type ReceiveAnswer = "later" | "pass" | void | undefined | unknown;
interface ReceiveOptions {
    /** Ask the user first, in a small dialog the SDK shows ("<app> sent you
     *  2 files — Receive / Later / Ignore"); the handler runs only on
     *  Receive. Apps that ask in their own UI leave this off and answer
     *  "later" from the handler. */
    confirm?: boolean;
}
/** Files another app sent this one (`client.apps.onReceive`). */
interface ReceivedHandoff {
    id: string;
    /** The sending app (slug). */
    from: string;
    action: HandoffAction;
    files: HandoffFile[];
    /** Copy file `index` into this app's storage at `path`, server side
     *  (the bytes do not pass through the browser). */
    importTo(path: string, index?: number): Promise<FileObject>;
    /** Download file `index`. */
    blob(index?: number): Promise<Blob>;
    /** The sending app's name and icon, for "Received from …". */
    fromApp(): Promise<{
        name: string;
        icon_url: string;
    }>;
}
/** The wire form of a handoff, in the inbox page's URL fragment. */
interface HandoffPayload {
    v: 2;
    id: string;
    from: string;
    action: HandoffAction;
    files: HandoffFile[];
}
declare function encodeHandoff(obj: unknown): string;
declare function decodeHandoff(s: string): unknown;
/** The slug of an app page's own host, or "" off the platform's hosts
 *  (`<slug>.runapps.dev`, or `<slug>.localhost` in local development). */
declare function appSlugOf(hostname: string): string;
/** Where another app runs, seen from this page: the same scheme, domain
 *  and port, with that app's slug as the subdomain. */
declare function appOriginFrom(pageOrigin: string, slug: string): string;
/** Whether an origin is an app host. */
declare function isAppOrigin(origin: string): boolean;
/** Whether a sent link points at the platform's files host (or, from a
 *  local app page, the local backend). */
declare function isFilesURL(url: string, local: boolean): boolean;
/** Validates a handoff as it arrives; null when anything is off. */
declare function parseHandoffPayload(raw: unknown, local: boolean): HandoffPayload | null;
/**
 * App handoff: send files to another app on the platform, and receive what
 * other apps send this one.
 *
 * ```ts
 * // Send: which apps edit a video, then send one from a click.
 * const apps = await client.apps.receivers({ type: "video/mp4" });
 * button.onclick = () => client.apps.send(apps[0].slug, { files: [{ path: "clips/a.mp4" }] });
 *
 * // Receive: whatever another app sends, now or while this app was closed.
 * client.apps.onReceive(async (h) => {
 *   const obj = await h.importTo("received/" + h.files[0].name);
 *   addToDocument(obj);
 * });
 * ```
 *
 * An app declares what it takes in its bundle.json:
 * `{"receives": [{"types": ["video/*"], "action": "edit"}]}`.
 */
declare class AppsService {
    private transport;
    private files;
    private readonly project;
    private readonly signedIn;
    private readonly local;
    private handlers;
    private delivering;
    /** Told when something was taken from the inbox, put off or left. @internal */
    inboxChanged: (() => void) | undefined;
    private listening;
    /** Puts a file in the app's drive folder; set by the client. @internal */
    saveToDrive: ((blob: Blob, name: string) => Promise<void>) | null;
    /** Publishes a file for the user's other apps; set by the client. @internal */
    publish: ((source: HandoffSource) => Promise<void>) | null;
    constructor(transport: Transport, files: FilesService, project: string | undefined, signedIn: () => boolean);
    /** This app's slug: its host's subdomain, else the `project` option. */
    get self(): string;
    /**
     * The apps that take a file type, as their bundles declare, in library
     * order and the page's language; this app is left out. Signed in, the
     * list also has the unlisted apps the user has.
     */
    receivers(opts: {
        type: string;
        action?: HandoffAction;
        signal?: AbortSignal;
    }): Promise<ReceiverApp[]>;
    /**
     * Send files to another app. Call it straight from the click that asks
     * for it: the app's inbox opens in a new tab (that needs the user
     * gesture), so the window is opened first and pointed at the inbox once
     * the links are signed. If the app is already open in a tab, that tab
     * takes the files and the new tab says so; otherwise the new tab becomes
     * the app.
     */
    send(to: string, opts: SendOptions): Promise<{
        id: string;
    }>;
    /**
     * Receive what other apps send this one: each handoff once, whether it
     * arrives now (in this tab or, with the app open in several tabs, in one
     * of them) or arrived while the app was closed. Nothing is taken without
     * the app saying so: with `confirm: true` the SDK asks the user first;
     * otherwise the handler decides, and may answer "later" (the user put it
     * off: offered again at the next start) or "pass" (not here: another
     * tab may take it). A handoff leaves the inbox once a handler is done
     * with it; a handler that throws leaves it for later too.
     */
    onReceive(handler: (h: ReceivedHandoff) => ReceiveAnswer, opts?: ReceiveOptions): () => void;
    /**
     * The standard "Send to…" button, for an app's export panel (next to its
     * Download / Save buttons) — every app puts the same control in the same
     * kind of place. It lists the apps that take `type`, stays hidden when
     * there are none, and sends from the click (a new tab opens there).
     * `files` may be a function, read at click time, for a panel whose file
     * changes; it must return synchronously (the click must not await).
     * Pass `className` to look like the app's own buttons.
     */
    sendButton(opts: {
        type: string;
        files: HandoffSource[] | (() => HandoffSource[]);
        action?: HandoffAction;
        className?: string;
        label?: string;
        /** A send icon before the label (default true), sized to the text. */
        icon?: boolean;
        onSent?: (app: ReceiverApp) => void;
        /** Leave "Publish for your other apps" out of the menu. */
        publish?: boolean;
        onError?: (e: unknown) => void;
    }): HTMLElement;
    /**
     * After the app downloads a file (an export, a "Save to device"), offer
     * to send it on: a small card in the corner — "<file> · Send to… · ×" —
     * the same in every app, shown only when some app takes the file's type
     * and not for a file the app already shows a sendButton for. It notices
     * downloads made the usual way (a link with `download` to a blob: or
     * data: URL, clicked or dispatched).
     *
     * On an app's own address it is on by itself, for a user who is signed in
     * (`downloadCard: false` turns that off); this call is for a dev server,
     * and offers it to a visitor who is not signed in too.
     */
    watchDownloads(): void;
    /** @internal */
    watch(everyone: boolean): void;
    /**
     * Offer to send a file the app just made — saved to the user's storage,
     * say, rather than downloaded: the same corner card watchDownloads shows
     * after a download ("Exported <file> · Send to… · ×"), only when some
     * app takes the type, and not for a file a sendButton already offers.
     * Call it once the export has succeeded.
     */
    offer(blob: Blob, name: string): void;
    /** How many sent files wait here that the app could take (it has a
     *  receive handler) and has not. For the app bar. @internal */
    waitingFiles(): number;
    /** Offers the app everything that waits, what was put off too. @internal */
    offerWaiting(): void;
    /** Removes a handoff from the inbox without taking it. */
    dismiss(id: string): void;
    /** Handoffs waiting for this app (sent while it was closed, or not yet
     *  taken), without taking them. An app checks it at start, to skip its
     *  start screen or last document when it was opened to receive files. */
    waiting(): {
        id: string;
        from: string;
        action: HandoffAction;
        files: HandoffFile[];
    }[];
    /** Hears the inbox page (BroadcastChannel) and other tabs (storage). */
    private listen;
    /**
     * Hands one inbox entry to the handlers. Every open tab hears of it, so
     * tabs take turns under a lock named after the handoff (Web Locks,
     * shared by the origin's tabs): the one holding it reads the entry again
     * — another tab may have taken it — and only a tab whose handlers all
     * succeed removes it.
     */
    private deliver;
    /** `sweep`: the start-up pass, which also offers what was put off;
     *  live arrivals skip it, so "Later" in one tab is not asked in the
     *  next one. */
    private deliverLocked;
    private received;
    /** Drops inbox entries older than a week. */
    private prune;
    /**
     * Deletes what earlier sends stored under handoff/ once its link has
     * expired: the receiving app has its own copy by then, or never will.
     * At most once a day, and only in an app that has stored some.
     */
    private sweepSent;
    /** Links for the files to send; paths are signed, blobs stored first. */
    private prepare;
}

/** A file in an app's public folder. */
interface SharedFile {
    /** Path inside the folder (no `_public/`). */
    path: string;
    size: number;
    content_type?: string;
    etag?: string;
    last_modified?: string;
    /** Needs no token: use it in `<img src>`, fetch(), a model call. */
    url: string;
}
interface SharedListResult {
    files: SharedFile[];
    next_cursor?: string;
}
interface SharedListOptions {
    prefix?: string;
    cursor?: string;
    limit?: number;
    signal?: AbortSignal;
}
declare class SharedService {
    private readonly transport;
    private readonly files;
    private readonly project;
    private readonly fixedSlug?;
    constructor(transport: Transport, files: FilesService, project: string | undefined, fixedSlug?: string | undefined);
    /** The public folder of another app, to read. */
    of(slug: string): SharedService;
    private slug;
    /** The address of a file; it needs no token. */
    url(path: string): string;
    private fetchFile;
    /** The folder's files in path order, a page at a time. */
    list(opts?: SharedListOptions): Promise<SharedListResult>;
    get(path: string, init?: {
        signal?: AbortSignal;
    }): Promise<Blob>;
    text(path: string, init?: {
        signal?: AbortSignal;
    }): Promise<string>;
    json<T = unknown>(path: string, init?: {
        signal?: AbortSignal;
    }): Promise<T>;
    /**
     * Copy a file into the signed-in user's own files for this app. The
     * platform does the copying, so nothing goes through the page; it is
     * billed to the user like any other write. Their copy is theirs: a later
     * update of the original does not touch it.
     */
    copy(path: string, to: string, opts?: PutFromURLOptions): Promise<FileObject>;
    /** Whether the signed-in user created this app, so may publish to its
     *  folder. For showing the publishing controls to the right person. */
    canPublish(init?: {
        signal?: AbortSignal;
    }): Promise<boolean>;
    /**
     * Publish a file: for the app's creator, signed in to this app. These
     * are the ordinary file calls on `_public/<path>`, so `ifMatch` guards a
     * read-modify-write as usual. In anyone else's hands the same write only
     * lands in their own files, where nobody reads it.
     */
    put(path: string, body: Parameters<FilesService["put"]>[1], opts?: PutOptions): Promise<FileObject>;
    /** Remove a published file. */
    remove(path: string, init?: {
        signal?: AbortSignal;
    }): Promise<void>;
}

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
type ServerRunStatusName = "running" | "waiting" | "waitingForPause" | "paused" | "complete" | "errored" | "terminated";
interface ServerRunStep {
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
interface ServerRunState {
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
    /** The page given to `create` (as a full address), if any. */
    page?: string;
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
interface ServerRunEvent {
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
interface ServerRunCreateOptions {
    /** The run's id, chosen by the page (at most 100 characters, no "/").
     *  While a run of that id is going, `create` answers it instead of
     *  starting another; once it has ended, `create` with it fails
     *  (`exists`) until the run is deleted. Without one the platform names it. */
    id?: string;
    /** What the function gets as `req.body`. */
    params?: unknown;
    /** A spending limit for this run, USD, below the one the app sets. */
    maxCost?: number;
    /** The page of the app that shows this run, so its user can come back
     *  to it from the dashboard's Background runs: a path ("/project/42",
     *  "#/book/7") or a full address on the app's own origin. Anything else
     *  is dropped; without one the dashboard opens the app's home page. */
    page?: string;
    signal?: AbortSignal;
}
interface ServerRunSubscribeOptions {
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
interface ServerRunSubscription extends AsyncIterable<ServerRunEvent> {
    next(): Promise<IteratorResult<ServerRunEvent, undefined>>;
    /** Hand this to `subscribe({ cursor })` later (another page, after a
     *  reload) to go on from here. */
    readonly cursor: string;
    /** Stop waiting. */
    close(): void;
}
declare class ServerRun {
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
declare class ServerFunctionError extends Error {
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
interface ServerLogLine {
    t: number;
    level: "log" | "warn" | "error";
    text: string;
}
interface ServerCallOptions {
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
interface ServerRunningCall {
    id: string;
    fn: string;
    key?: string;
    started_at: string;
    cost: number;
    progress?: unknown;
}
declare class ServerService {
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

interface SyncOptions {
    /** Observe only these databases (by name). Default: every database the
     *  app opens, except the SDK's own. */
    databases?: string[];
    /** Leave out a whole database (`"cache"`) or one store (`"app/videos"`). */
    exclude?: string[];
    /** Shards per store. Default 8. Changing it later splits data: pick once. */
    shards?: number;
    /** How long to gather local writes before pushing. Default 2500 ms. */
    pushDelayMs?: number;
    /** Background pull interval while the page is visible. Default 60 s. */
    pullIntervalMs?: number;
    /** How long a database open waits for the first pull. Default 5 s. */
    openTimeoutMs?: number;
    /** Path prefix in the user's file space. Default "db". */
    prefix?: string;
    /** @internal How old an unfolded journal must be before a device other
     *  than its writer folds it. Default 2 min. */
    journalFoldAfterMs?: number;
    /** @internal How long a journal is kept after it was seen folded.
     *  Default 1 h. */
    journalKeepMs?: number;
}
interface SyncState {
    /** off: no signed-in user; idle: everything pushed; syncing: a push or
     *  pull is running; offline: changes waiting for the network; error:
     *  the last attempt failed, will retry. */
    state: "off" | "idle" | "syncing" | "offline" | "error";
    /** Local changes not yet on the server. */
    pending: number;
    /** Changes that can never be synced (a value sync cannot store, such
     *  as a function or a DOM node) and were set aside. */
    failed?: number;
    /** When a round last compared this device with the cloud. Unset until
     *  the first one has: on a new device that is after the app opened
     *  its database and the first download landed. */
    lastSyncedAt?: number;
    /** When a sync last moved data — pushed local writes or applied
     *  another device's. A quiet pull that found nothing leaves it. */
    lastChangeAt?: number;
    error?: string;
}
interface DbChange {
    db: string;
    store: string;
    /** Primary keys that changed; empty when the whole store was cleared. */
    keys: IDBValidKey[];
    cleared: boolean;
    /** remote: another device's change, just applied here. tab: another
     *  tab of this browser wrote to the shared database (IndexedDB has
     *  no event for that). */
    source: "remote" | "tab";
}
/** The part of the Web Storage API the engine uses. */
interface KVStorage {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
    removeItem(key: string): void;
    key(index: number): string | null;
    readonly length: number;
}
/** What the engine needs from the rest of the SDK. */
interface SyncDeps {
    remote: SyncRemote;
    events: SDKEvents;
    /** Signed-in user id, or null. */
    userId: () => string | null;
    /** Subscribe to sign-in changes. */
    onAuthChange: (cb: () => void) => () => void;
    /** The IndexedDB factory to observe. Default: the global one. */
    factory?: IDBFactory;
    /** Synchronous storage shared by the tabs of the origin. Default:
     *  localStorage in a browser, memory elsewhere. */
    storage?: KVStorage;
}
/** The storage side. Implemented over FilesService; tests use memory. */
interface SyncRemote {
    list(prefix: string): Promise<{
        path: string;
        etag: string;
    }[]>;
    getJSON(path: string, ifNoneMatch?: string): Promise<{
        status: "ok";
        value: unknown;
        etag: string;
        serverTime?: number;
    } | {
        status: "missing";
        serverTime?: number;
    } | {
        status: "unchanged";
        serverTime?: number;
    }
    /** Not JSON (a write cut short): neither data nor absence. */
     | {
        status: "corrupt";
        etag: string;
    }>;
    /** `keepalive`: the page is going away; let a small write finish after it. */
    putJSON(path: string, value: unknown, cond: {
        ifMatch?: string;
        ifNoneMatch?: boolean;
    }, opts?: {
        keepalive?: boolean;
    }): Promise<{
        status: "ok";
        etag: string;
        serverTime?: number;
    } | {
        status: "conflict";
    }>;
    /** Delete a file; a missing one is not an error. */
    remove(path: string): Promise<void>;
    putBlob(path: string, blob: Blob): Promise<void>;
    getBlob(path: string): Promise<Blob>;
}
declare class SyncEngine {
    private readonly deps;
    readonly options: Required<SyncOptions>;
    private readonly log;
    private readonly hook;
    private readonly clock;
    private readonly storage;
    private readonly tabId;
    private readonly schemas;
    /** Shard ETags this device has applied. */
    private readonly etags;
    /** The last copy of a shard this engine read or wrote, with its etag:
     *  the next write merges into it and sends If-Match, and only a 412
     *  (someone else wrote in between) costs a read. Oldest first. */
    private readonly shardCache;
    /** Journals read (they never change), by path. */
    private readonly journalCache;
    /** Every shard path the last listing showed, and the prefixes that
     *  listing covered: a path under a covered prefix that isn't listed
     *  does not exist, and is created with If-None-Match, unread. */
    private readonly listedPaths;
    private readonly listedPrefixes;
    /** Databases this device has pulled at least once (writes made before
     *  are weak, see LoggedOp.weak). */
    private readonly pulled;
    /** Failed applies per shard path (see MAX_APPLY_ATTEMPTS). */
    private readonly applyFailures;
    private readonly conns;
    /** This tab's WAL, by commit. */
    private readonly walBatches;
    private walNext;
    private state;
    private paused;
    private disposed;
    private leader;
    private pushTimer;
    private pushDeadline;
    /** The page is going away (pagehide): writes ask to outlive it. */
    private leaving;
    /** Databases the app opened in this page — the ones a scan for
     *  records sync has never seen may open. */
    private readonly openedHere;
    /** Called when this tab is granted the sync lock. */
    private leaderWaiters;
    /** Followers waiting for the leader to pull a database for them. */
    private readonly pullWaiters;
    private pullTimer;
    private backoffMs;
    private backoffUntil;
    private chain;
    private readonly cleanup;
    private channel;
    private metaLoaded;
    /** Ops of other users in the log (not counted as pending). */
    private foreign;
    /** Set while a sync cycle pushes or applies something. */
    private moved;
    /** Set when an apply logged records the cloud did not have. */
    private adoptedAny;
    private pendingCache;
    private readyResolve;
    private readonly readyPromise;
    constructor(deps: SyncDeps, options?: SyncOptions);
    status(): SyncState;
    /** Resolves once the first sync has run (or there is nobody to sync
     *  for). */
    ready(): Promise<void>;
    /** Push pending changes and pull remote ones now. */
    now(): Promise<void>;
    pause(): void;
    resume(): void;
    dispose(): void;
    /** Send to the other tabs of this origin. */
    private post;
    private safeGet;
    private safeSet;
    /** The tabs of an origin write with one clock: the server offset the
     *  syncing tab learned, and the latest write time any of them made or
     *  saw. Without it a tab that never syncs itself would stamp its writes
     *  with the device's own (possibly wrong) time, and lose to a write
     *  that was in fact made earlier. */
    private readSharedClock;
    private saveClock;
    private readSeq;
    private bumpSeq;
    private writeWal;
    /** Every tab's WAL entries, by storage key. */
    private readWal;
    private onCommit;
    private logChain;
    private enqueueLog;
    /** Ops written before this device ever pulled their database lose to
     *  the cloud's copy (an app writing its defaults on a new device). */
    private markWeak;
    private isPulled;
    /** The app emptied stores while nobody was signed in: forget what this
     *  device held of them, so the next pull fills them again. */
    private forgetLocal;
    private onOpen;
    /** Pull one database now (an open waits for it). */
    private pullOne;
    private askLeaderToPull;
    private onDeleteDatabase;
    private attachBrowserTriggers;
    private becameLeader;
    /** Resolves true once this tab holds the sync lock, false after `ms`. */
    private becomesLeader;
    private updatePullTimer;
    /** Push what is waiting now (the page is being hidden or left). */
    private flush;
    private schedulePush;
    private schedule;
    private enqueue;
    private setState;
    private refreshPending;
    private fail;
    private dbPrefix;
    private journalPrefix;
    private shardPath;
    /** db, store and shard of a shard path; null for anything else. */
    private parseShardPath;
    private parseJournalPath;
    private loadMeta;
    /** Shard ETags an SDK before 0.20 applied (whole shards, without
     *  recording records). A shard still at that version is recorded from
     *  its content, without writing anything here. An older SDK still open
     *  in another tab keeps writing these. */
    private legacyEtags;
    /** Schemas as the tabs last saw them (a follower may have opened a
     *  database this tab never did). */
    private reloadSchemas;
    private checker;
    /** The local copy belongs to one user. Another user signing in on the
     *  same browser starts from the server's copy, never from theirs; the
     *  first user's unsent changes stay in the log, for when they sign in
     *  here again. */
    private ensureOwner;
    /** Writes whose logging never finished (their tab closed between the
     *  commit and the log write): log them again from the database. */
    private recoverWal;
    private sync;
    private storeExcluded;
    private shardOf;
    private readShard;
    private push;
    private pushDb;
    private encodeOp;
    /** Merge ops into one shard and write it; retried on a 412. The first
     *  try starts from the cached copy, or from nothing when the last
     *  listing showed no such shard — no read either way. Returns the
     *  shard as it now is, and its ETag (none when there is no file). */
    private writeShard;
    /** A shard this device just wrote is the cloud's current version: it
     *  holds what this device pushed, merged with what others wrote (a
     *  field merge, a retried write after a 412, a clear). Apply it here,
     *  as a pull would. */
    private applyWritten;
    private cacheShard;
    private knownAbsent;
    /** Remember what a listing of `prefix` showed (see listedPaths). */
    private rememberListing;
    private storeBlob;
    /** Pull every database this device knows, or one. Per-database
     *  failures are collected, so one bad database does not stop the
     *  others. */
    private pullDbs;
    private pullDb;
    private journalOps;
    private foldJournal;
    /**
     * Records already in the app's database before sync saw them — written
     * before the SDK loaded, or before the app used sync at all — are in no
     * log, so nothing would ever push them and they would stay on this
     * device. Once per store, every local record the cloud has no entry for
     * goes into the log stamped older than any real write: the ordinary
     * push adds it, and an edit made elsewhere still wins. Records the
     * cloud has are left alone (the pull has applied the cloud's version).
     */
    private adoptScan;
    /** Pending ops, re-read only when some tab logged something since. */
    private pendingOps;
    private buildGuard;
    /**
     * Bring the app's database in line with shards as read (or as just
     * written), record by record:
     *  - a record newer than the version held here is written (or, for a
     *    deletion, deleted), unless a local write newer than it is on its
     *    way to the cloud;
     *  - a record held here that its shard no longer has (a clear, a
     *    deletion whose tombstone has expired) is deleted;
     *  - a local record the cloud has never had is logged for upload.
     * A record that cannot be stored (a key that does not fit the store, a
     * unique index) is skipped and retried, never stalling the rest.
     * Returns the scanned stores whose scan was complete.
     */
    private applyDb;
    private applyTx;
    private applyStore;
    private emitChange;
    /** A connection to an app database; null when it does not exist (the
     *  engine never creates one). */
    private conn;
    /** Run `fn` on one store; false when the database or store does not
     *  exist. */
    private withStore;
}

declare class FilesRemote implements SyncRemote {
    private readonly files;
    constructor(files: FilesService);
    list(prefix: string): Promise<{
        path: string;
        etag: string;
    }[]>;
    getJSON(path: string, ifNoneMatch?: string): Promise<{
        status: "corrupt";
        etag: string;
    } | {
        status: "missing";
        etag?: undefined;
    } | {
        serverTime: number;
        status: "unchanged";
        etag?: undefined;
    } | {
        serverTime?: undefined;
        status: "unchanged";
        etag?: undefined;
    } | {
        serverTime: number;
        status: "missing";
        etag?: undefined;
    } | {
        serverTime: number;
        status: "ok";
        value: {} | null;
        etag: string;
    } | {
        serverTime?: undefined;
        status: "ok";
        value: {} | null;
        etag: string;
    }>;
    putJSON(path: string, value: unknown, cond: {
        ifMatch?: string;
        ifNoneMatch?: boolean;
    }, opts?: {
        keepalive?: boolean;
    }): Promise<{
        status: "ok";
        etag: string;
        serverTime: number | undefined;
    } | {
        status: "conflict";
        etag?: undefined;
        serverTime?: undefined;
    }>;
    remove(path: string): Promise<void>;
    putBlob(path: string, blob: Blob): Promise<void>;
    getBlob(path: string): Promise<Blob>;
}

type CommittedOp = {
    store: string;
    kind: "put";
    key: IDBValidKey;
    value: unknown;
    prior?: unknown;
} | {
    store: string;
    kind: "del";
    key: IDBValidKey;
} | {
    store: string;
    kind: "clear";
};
interface HookOptions {
    /** Which databases (by name) to observe. */
    include: (dbName: string) => boolean;
    /** Stores to leave out of sync. */
    excludeStore: (dbName: string, store: string) => boolean;
    /** A readwrite transaction on an observed database committed. */
    onCommit: (dbName: string, ops: CommittedOp[]) => void;
    /** The app opened an observed database. The open request's success is
     *  held until this resolves (or `openTimeoutMs` passes). */
    onOpen: (db: IDBDatabase, dbName: string) => Promise<void> | void;
    /** The app deleted an observed database (called once the delete has
     *  succeeded; a blocked or failed delete changes nothing). */
    onDeleteDatabase: (dbName: string) => void;
    openTimeoutMs: number;
    /** Only observe this factory's databases. Default: the global one at
     *  install time. */
    factory?: IDBFactory;
}
interface InstalledHook {
    /** The factory's untouched open — for the SDK's own databases. */
    originalOpen: (name: string, version?: number) => IDBOpenDBRequest;
    /** A connection the SDK opened for itself: never observed, even when
     *  its database is one the app uses. */
    markInternal(db: IDBDatabase): void;
    uninstall(): void;
}
/**
 * Install the hook for one subscriber. The prototypes are patched on the
 * first install and restored when the last subscriber uninstalls.
 */
declare function installIndexedDBHook(opts: HookOptions): InstalledHook | null;

/**
 * Keeps the screen on while the app is doing something a sleeping
 * screen would break.
 *
 * A phone that locks suspends the page: a streaming reply is cut off
 * (and billed for what it had produced), a realtime voice session
 * closes, an upload stops. So while such work is in flight the SDK
 * holds a screen wake lock (`navigator.wakeLock`), and lets it go a
 * while after the last of it ends.
 *
 * What holds the screen on, and for how long:
 *
 *   - a streaming call and a realtime session: until it ends;
 *   - any other model or tool call (a job polled to its end by
 *     `generateAsync` / `editAsync` / `speechAsync` / `transcribeAsync` included): until
 *     it ends, but no longer than `maxWaitMs` after it began or the user
 *     last touched the page — the job itself runs on the gateway, so a
 *     sleeping screen only delays the result, and a 20-minute video is
 *     no reason to burn the battery;
 *   - a status poll (`image.getAsyncStatus` / `waitGenerate`, `audio.getSpeechStatus` / `waitSpeech`, `video.getStatus`,
 *     `video.wait`): 30 s per poll, under the same limit;
 *   - a file call still running after 2 s (an upload);
 *   - whatever the app holds itself with `client.keepAwake.hold()`.
 *
 * After the last of these ends the screen stays on for `graceMs` more
 * (not after file calls: an app that autosaves would never sleep), which
 * bridges the gap between the rounds of an agent and leaves time to
 * read the answer.
 *
 * The browser decides the rest: a hidden page loses the lock (it is
 * asked for again when the page is shown, if work is still going on), a
 * device in power-saving mode may refuse it, and nothing here stops the
 * user from locking the phone by hand. A browser without the API, or a
 * refusal, changes nothing else in the SDK.
 */

interface KeepAwakeOptions {
    /** Hold the screen on for the SDK's own calls. Default true; `false`
     *  leaves only what the app holds with `client.keepAwake.hold()`. */
    auto?: boolean;
    /** How long the screen stays on after the last activity ended, ms.
     *  Default 60 000. */
    graceMs?: number;
    /** The longest a wait that survives a sleeping screen (a polled job, a
     *  call that does not stream) keeps the screen on, counted from when it
     *  began or from the user's last touch or key, ms. Default 300 000. */
    maxWaitMs?: number;
}
interface KeepAwakeHoldOptions {
    /** Let the screen sleep after this long even if the hold is not
     *  released, counted from the hold or the user's last touch or key. */
    maxMs?: number;
}
/** `client.keepAwake`. */
interface KeepAwakeHandle {
    /** Whether this browser can keep the screen on at all. */
    readonly supported: boolean;
    /** Whether the screen is being kept on right now. */
    readonly active: boolean;
    /**
     * Keep the screen on for work of the app's own (an export, a long
     * computation). Returns the release; call it when the work ends —
     * calling it twice is harmless.
     */
    hold(opts?: KeepAwakeHoldOptions): () => void;
}
/** The parts of the browser this needs; tests pass their own. */
interface KeepAwakeEnv {
    wakeLock?: {
        request(type: "screen"): Promise<WakeLockSentinelLike>;
    } | undefined;
    /** Whether the page is showing. */
    visible(): boolean;
    /** Calls back when the page is shown or hidden. */
    onVisibility(cb: () => void): void;
    /** Calls back on a touch, click or key. */
    onInteraction(cb: () => void): void;
    now(): number;
    setTimeout(cb: () => void, ms: number): unknown;
    clearTimeout(t: unknown): void;
}
interface WakeLockSentinelLike {
    release(): Promise<void>;
    addEventListener?(type: "release", cb: () => void): void;
}
declare class KeepAwake implements KeepAwakeHandle {
    readonly supported: boolean;
    private readonly env;
    private readonly graceMs;
    private readonly maxWaitMs;
    private readonly holds;
    private readonly fileTimers;
    private readonly unsubs;
    private graceUntil;
    private lastInteraction;
    private sentinel;
    private requesting;
    private refusedAt;
    private timer;
    private seq;
    private disposed;
    constructor(events?: SDKEvents, options?: KeepAwakeOptions, env?: KeepAwakeEnv | null);
    get active(): boolean;
    hold(opts?: KeepAwakeHoldOptions): () => void;
    /** Stop: release the lock and listen to nothing more. */
    dispose(): void;
    private add;
    private settle;
    /** Until when the screen is wanted on; Infinity while open-ended work runs. */
    private wantedUntil;
    private evaluate;
    private acquire;
}

/**
 * Auth strategy.
 *
 *   - `"static"` (default): use `apiKey` or `apiKeyResolver` directly.
 *   - `"runapps"`: opt into the built-in browser auth flow that
 *     handshakes with `https://www.runapps.ai/api/sdk/grant`.  No
 *     external auth.js script needed; the SDK consumes the URL
 *     fragment after the redirect-back, exposes `client.user` and
 *     `client.signIn()`, and renders an identity badge.  Only useful
 *     in browsers — in Node this falls back to throwing the same
 *     "missing apiKey" error you'd get with no auth config.
 */
type AuthProvider = "static" | "runapps" | "runjobs";
interface ClientOptions {
    /** A personal API key (`rk_…`) or another static key. Leave it out in an
     *  app published on RunApps: the browser client then signs the user in. */
    apiKey?: string;
    /**
     * Dynamic API key resolver.  See `AuthProvider` for the typical
     * runapps.ai browser-bundle wiring.
     *
     * Wins over `apiKey` when both are supplied.
     */
    apiKeyResolver?: () => string | Promise<string>;
    /**
     * Auth strategy. Rarely needed: in a browser with no `apiKey` /
     * `apiKeyResolver` the client uses `"runapps"` (the platform sign-in),
     * otherwise `"static"` (the key you pass).
     */
    authProvider?: AuthProvider;
    /**
     * The side of the window the app bar (Dock) sits on until the user
     * chooses one: "top" unless told. The bar is a thin line that slides out
     * the user's apps and account; name another side when the app keeps
     * something at the middle of its top edge.
     */
    dockPosition?: DockPosition;
    /** @deprecated The app bar took the badge's place, and is always there. */
    showIdentityBadge?: boolean;
    /**
     * How the browser auth flow obtains a token when there is none:
     * `"redirect"` (default) navigates the page away and back, losing
     * unsaved state; `"popup"` signs in through a popup window and
     * resumes the pending call, so the page keeps its state. See
     * `BrowserAuthOptions.signInMode`.
     */
    signInMode?: "redirect" | "popup";
    /** After the user downloads a file the app made, a card in the corner
     *  offers to keep it in their drive, publish it for their other apps or
     *  send it to one (`client.apps.watchDownloads`). On by itself on the
     *  app's own address; false leaves it out. */
    downloadCard?: boolean;
    /** @deprecated See `dockPosition`. */
    badgePosition?: "bottom-right" | "bottom-left" | "top-right" | "top-left";
    /** @deprecated See `showIdentityBadge`. */
    hideIdentityBadge?: boolean;
    /**
     * Pin the runapps.ai grant flow to a specific project (only used
     * when `authProvider: "runapps"`).  When set, `/api/sdk/grant`
     * receives `project_id=<value>` and mints an `rrt_*` resource
     * token bound to THAT project — required for `client.files.*`
     * calls from any origin that isn't a registered (origin, app)
     * pair (e.g. a bundle running on `localhost:5173` during dev).
     *
     * Production bundles served from a registered origin can omit
     * this; the gateway derives the project from the (origin, app)
     * pair.
     */
    project?: string;
    /**
     * Where file calls go. By default the SDK asks the gateway for a
     * per-user base on the files host (`https://files.runapps.ai/u/<hash>`)
     * and falls back to the classic `/v1/files` paths on older gateways.
     * `false` keeps the classic paths; a URL overrides the base.
     */
    filesBase?: string | false;
    /** Override the default base URL, `https://www.runapps.ai` (the
     *  platform: personal keys and app tokens are both accepted there). */
    baseURL?: string;
    /** Optional fetch override (e.g. node-fetch with custom agent). */
    fetch?: typeof fetch;
    /**
     * RunApps Sync: keep the data the app stores in IndexedDB on every
     * device the user signs in on. **On by default** in an app on RunApps
     * (browser sign-in mode): the SDK observes every database the app
     * opens, pushes committed writes a few seconds later, pulls other
     * devices' changes when the page is opened, focused or comes back
     * online, and shows the state on the badge. Pass `false` to turn it
     * off, or options to limit it to some databases / leave stores out.
     * See `client.sync`.
     */
    sync?: boolean | SyncOptions;
    /**
     * The user's drive (`client.drive`). `hide` names the top folders of
     * `client.files` that hold the app's own data, so the file window does
     * not list them; `true` leaves all of the app's data out of it.
     */
    drive?: DriveOptions;
    /**
     * Keep the screen on while the app works. **On by default** in a
     * browser that can (the Screen Wake Lock API): while a reply streams,
     * a realtime session is open, a job is being waited for or a file
     * uploads, the SDK holds a screen wake lock, and lets it go a minute
     * after the last of them ends — so a phone does not lock in the middle
     * of a reply and cut it off. Waits that survive a sleeping screen (a
     * polled job) hold it for five minutes at most. Pass `false` to turn
     * it off, or options to change the times or keep only
     * `client.keepAwake.hold()`. See `client.keepAwake`.
     */
    keepAwake?: boolean | KeepAwakeOptions;
    /**
     * What the app calls its build ("1.4.2", a git describe…). It rides
     * along with a report the user sends from the badge's "Report a
     * problem" (`client.report`), so the creator knows which build it was.
     */
    appVersion?: string;
}
/**
 * Top-level RunApps SDK client.  Construct once, share across services.
 *
 * Browser bundle (resource projects on runapps.ai):
 *
 * ```html
 * <script src="https://cdn.jsdelivr.net/npm/@runappsai/sdk/dist/sdk.umd.js"></script>
 * <script>
 *   const client = new RunApps();
 *   const res = await client.chat.create({
 *     model: "gpt-4o-mini",
 *     messages: [{ role: "user", content: "hello" }],
 *   });
 * </script>
 * ```
 *
 * Node / server-side:
 *
 * ```ts
 * import { RunApps } from "@runappsai/sdk";
 * const client = new RunApps({ apiKey: process.env.RUNAPPS_API_KEY! });
 * ```
 */
declare class RunApps {
    readonly chat: ChatService;
    readonly models: ModelsService;
    readonly image: ImageService;
    readonly audio: AudioService;
    readonly video: VideoService;
    readonly files: FilesService;
    readonly embeddings: EmbeddingsService;
    /** Realtime voice sessions over WebSocket — see `RealtimeService.connect`. */
    readonly realtime: RealtimeService;
    /** App handoff: send files to another app and receive what other apps
     *  send this one — see `AppsService`. */
    readonly apps: AppsService;
    /** This app's public folder, and other apps': files the creator publishes
     *  outside the bundle, readable with no token. */
    readonly shared: SharedService;
    /** Server functions: the app's code under `.private/server/`, run by the
     *  platform — `call(name, data)`, `fetch(routePath)`, `running()`, `cancel(id)`;
     *  durable runs: `create(name, opts)`, `get(id)`, `list()`. */
    readonly server: ServerService;
    /** Teams the user is in: `list()`, `get(id)`; each team's `files` is the
     *  app's folder in it, shared with the other members. */
    readonly spaces: SpacesService;
    /**
     * The user's drive (网盘): what they make and keep. `drive.files` is the
     * app's own folder there, `drive.save()` puts a file in it, `drive.open()`
     * and `drive.saveAs()` are the platform's file window, and `drive.pick()`
     * reaches the rest of the drive and the user's teams.
     */
    readonly drive: DriveService;
    /** The platform's tools (web search, reading pages): `list`, `call`, and `chat.create({ platformTools })`. */
    readonly tools: ToolsService;
    /** Search and read the web from code. */
    readonly web: WebService;
    private readonly transport;
    /** The `project` option, when given (read by @runappsai/agent to scope workspaces). */
    readonly projectName: string | undefined;
    /**
     * Browser auth helper, populated only when `authProvider: "runapps"`.
     * Use `client.signIn()` and `client.user` for the common cases; the
     * full instance is exposed for advanced flows (manual `onTokenChange`
     * subscription, etc.).
     */
    readonly auth: BrowserAuth | null;
    /**
     * RunApps Sync (see `ClientOptions.sync`), or null when it
     * is off. `status()` gives the state the badge shows; `ready()`
     * resolves once the first sync has run; `now()` pushes
     * and pulls immediately; `client.events.on("db:change", …)` tells the
     * app which store received remote changes so it can re-read.
     */
    readonly sync: {
        status(): SyncState;
        ready(): Promise<void>;
        now(): Promise<void>;
        pause(): void;
        resume(): void;
        dispose(): void;
    } | null;
    /**
     * Runtime event bus for SDK-call telemetry. Every LLM-ish service
     * (chat / embeddings / image / audio / video) fires
     * `request:start`, `request:streamDelta`, `request:end`, and
     * `request:error` events here so UI overlays — like the bottom-right
     * identity badge's activity ring — can render real-time state
     * without business code threading anything through.
     *
     * Zero-cost when nobody subscribes (emit is a few property reads).
     * Subscribe via `client.events.on("request:start", handler)` — the
     * returned closure is the unsubscribe.
     */
    readonly events: SDKEvents;
    /**
     * The screen wake lock the SDK holds while the app works (see
     * `ClientOptions.keepAwake`). `hold()` keeps the screen on for work of
     * the app's own — an export, a long computation — until the function
     * it returns is called; `supported` and `active` say whether the
     * browser can and whether the screen is being kept on now. Where the
     * browser cannot, or with `keepAwake: false`, `hold()` does nothing.
     */
    readonly keepAwake: KeepAwakeHandle;
    /**
     * "Report a problem": the user tells the app's creator what went
     * wrong. `open()` shows the SDK's own window (also a row of the
     * badge's popover): a sentence, an optional screenshot the user
     * attaches and sees first, and what the page remembered — its last
     * uncaught errors and platform calls. `send()` is the same for a form
     * of the app's own. Nothing is ever sent by itself.
     */
    readonly report: ReportService;
    constructor(options?: ClientOptions);
    /** Force a redirect to the runapps.ai grant page.  No-op in static
     *  auth mode or in Node. */
    signIn(): Promise<void> | void;
    /**
     * Clear the cached token + identity from memory and localStorage.
     * The next API call will trigger sign-in again (redirect to grant
     * page).  Wire this to a "Sign out" button in your settings UI.
     *
     * No-op in static auth mode or in Node.
     */
    signOut(): void;
    /**
     * The caller as the platform sees them, with the gated features the
     * platform enabled for them (none at present: the list is empty), so an
     * app shows a gated control only to those who have it.
     */
    me(init?: {
        signal?: AbortSignal;
    }): Promise<Me>;
    /** Currently-authenticated user (runapps auth mode), or null. */
    get user(): BrowserUser | null;
}
/** `client.me()`: the signed-in user and their gated features. */
interface Me {
    id: string;
    name: string;
    /** Feature names the platform enabled for this user. */
    features: string[];
    /** The most one stored file may hold, in bytes. */
    max_file_bytes?: number;
    /** Whether they created the app this client is bound to. */
    is_creator?: boolean;
}

/** This release, as package.json names it (tests/report.test.mjs checks they agree). */
declare const SDK_VERSION = "0.43.6";

/** Wire-format options shape returned by /v1/models.
 *  @deprecated Read `model.input_schema` (docs/input-schema.md). */
interface Schema {
    /**
     * Per-field constraints, keyed by canonical request field name
     * (matching the JSON keys on Image/Video/Speech/Embed/Transcribe
     * params). A field absent from this map is NOT accepted by the
     * model.
     */
    inputs?: Record<string, FieldSchema>;
    /** Cross-field rules. */
    constraints?: Constraint[];
    /** Rich content (TTS voices, emotions). */
    catalog?: Catalog;
}
/** @deprecated Part of the legacy options schema; read `model.input_schema`. */
interface FieldSchema {
    type: "string" | "int" | "float" | "bool" | "url" | "url[]" | "string[]" | "file";
    /** Default when omitted is "optional". */
    presence?: "required" | "optional" | "forbidden";
    min?: number;
    max?: number;
    default?: unknown;
    enum?: unknown[];
    max_items?: number;
    /** Lower-bound counterpart of max_items. Applies to array types
     *  AND `repeatable` object groups. Nil = no minimum. */
    min_items?: number;
    /**
     * What the model does with a media input:
     *   "first_frame" — the clip opens on this image
     *   "last_frame"  — the clip ends on this image
     *   "source"      — what gets processed (video to edit, portrait to
     *                   animate, driving audio)
     *   "motion"      — a video whose motion alone is used
     *   "reference"   — 1..N guides (subjects, style, voices)
     */
    role?: "first_frame" | "last_frame" | "source" | "motion" | "reference";
    /** Kind of file a media input takes. Set on every media field. */
    media?: "image" | "video" | "audio";
    /** MIME types taken (e.g. ["audio/mpeg"]) when narrower than the
     *  usual formats for `media`; absent = the usual formats. */
    accept?: string[];
    /** When present, this field is a structured sub-object. The wire
     *  value is `{<inner-name>: <value>, ...}` matching this inner
     *  schema; renderers recurse into it. With `repeatable: true` the
     *  wire value becomes an array of such objects (e.g. multi-utterance
     *  TTS "+ add another group"). */
    fields?: Record<string, FieldSchema>;
    /** Pairs with `fields`: array-of-objects rather than a single
     *  nested object. Ignored when `fields` is absent. */
    repeatable?: boolean;
    /** Human-readable display label. Falls back to the field name. */
    label?: string;
    /** One-sentence tooltip / sub-text explainer. */
    help?: string;
    /**
     * Widget override hint:
     *   "textarea"     — large multi-line string
     *   "slider"       — numeric with min/max
     *   "radio"        — small enum
     *   "voice_picker" — string with values from catalog.voices
     *   "code"         — long string with syntax highlighting
     *   "segmented"    — pill-shaped row of enum values (compact,
     *                    horizontal). Best for short ordered enums
     *                    like the resolution tier (512P / 1K / 2K /
     *                    4K) in image generation. Renders as a single
     *                    line; selected option has solid background.
     *   "tile"         — grid of square cards, each carrying a small
     *                    visual proxy for the value (aspect-ratio
     *                    shape icon, or fit-brackets for the
     *                    "adaptive" sentinel). Used for aspect_ratio
     *                    in image generation. When the enum includes
     *                    "adaptive" or "auto", that entry is
     *                    promoted to a row-spanning anchor block.
     *   "tabs"         — horizontal tab strip. Same data contract as
     *                    "radio" but a different visual. Drives
     *                    `ui.show_when` on sibling fields.
     *   "card_group"   — bordered card containing the field's nested
     *                    `fields`. With `repeatable: true` the card
     *                    becomes a "+ add another"-able stack.
     * Unknown values fall back to the type default (forward-compat).
     */
    widget?: string;
    /**
     * Nested presentational hints:
     *   "group" (string)      — sectional grouping ("main"/"advanced"/"output").
     *   "order" (int)         — display order within the group; lower first.
     *   "card_label" (string) — title above a card_group; "{{i}}" is
     *                           substituted with the card index for
     *                           repeatable groups.
     *   "show_when" ({field, equals} or {field, in: [...]})
     *                         — purely-visual conditional: hide this
     *                           field unless a sibling's value matches.
     *                           Validator ignores it; server still
     *                           accepts conditionally-hidden fields.
     */
    ui?: {
        group?: string;
        order?: number;
        card_label?: string;
        show_when?: {
            field: string;
            equals?: unknown;
            in?: unknown[];
        };
        [k: string]: unknown;
    };
}
/** @deprecated Part of the legacy options schema; read `model.input_schema`. */
type ConstraintKind = "any_of_required" | "mutually_exclusive" | "group_mutex" | "requires_all" | "requires_any" | "items_total" | "pixel_bounds";
/** @deprecated Part of the legacy options schema; read `model.input_schema`. */
interface Group {
    /** Stable id; also the value the discriminator field
     *  (`Constraint.name`) takes when this group is active. */
    name?: string;
    /** Tab strip display label. Falls back to `name`. */
    label?: string;
    fields: string[];
}
/** @deprecated Part of the legacy options schema; read `model.input_schema`. */
interface Constraint {
    kind: ConstraintKind;
    fields?: string[];
    /**
     * On a `group_mutex` constraint, names the discriminator field
     * selecting which group is active. The renderer auto-injects a
     * `tabs` input with this name (enum = group names) and gives
     * every group member an implicit `show_when` pointing at it.
     * When omitted, the constraint behaves as legacy anonymous-group
     * mutex — all members render flat, mutex enforced at submit.
     */
    name?: string;
    /**
     * Human-readable title for the synthesized tab widget (e.g.
     * "Animation mode"). Falls back to `name` when omitted.
     */
    label?: string;
    /**
     * Used by `group_mutex`. Wire shape is either the legacy
     * `string[][]` (each `[a,b,...]` reads as an anonymous
     * `{fields:[a,b,...]}` Group) or the new `Group[]`. Consumers
     * should normalize via `normalizeGroups()` before reading.
     */
    groups?: Group[] | string[][];
    /** On a named `group_mutex`: the group a client starts on when the
     *  user hasn't picked one. Absent = the first group. */
    default?: string;
    /**
     * Used by `requires_all` and `requires_any`: when this field is set,
     * every `then` field (`requires_all`) or at least one of them
     * (`requires_any`) must be set too.
     */
    when?: string;
    then?: string[];
    /** `items_total`: the item count across `fields` (each array entry
     *  and each set single-value field counts 1) must be within
     *  [min, max]. `pixel_bounds`: the pixel range. */
    min?: number;
    max?: number;
}
/** @deprecated Part of the legacy options schema; read `model.input_schema`. */
interface Catalog {
    voices?: Array<Record<string, unknown>>;
    emotions?: string[];
}
/**
 * Parse the model's wire-format `options` blob into the typed Schema.
 * Returns null when the model has no options or the blob can't be
 * structurally decoded — callers fall back to whatever default
 * behaviour they had pre-schema.
 * @deprecated Read `model.input_schema` (docs/input-schema.md); voices
 * and emotions are in its `x-catalog`.
 */
declare function getOptionsSchema(model: Model): Schema | null;
/**
 * True iff the model takes the request field `name` (listed and not
 * forbidden). Use for "should I show this UI chip" decisions.
 */
declare function acceptsField(model: Model, name: string): boolean;
/**
 * True iff the model requires `name`. Use for red-star UI marks and
 * submit-button gating.
 */
declare function requiresField(model: Model, name: string): boolean;
/**
 * The values `name` may take (its `enum`), or null if it has none.
 * Use to populate dropdown options on the client.
 */
declare function allowedValuesFor(model: Model, name: string): unknown[] | null;

interface ValidationError {
    field: string;
    reason: string;
    /** The keyword that failed (`maximum`, `required`, `dependentRequired`, `x-modes`, …).
     *  Set when checked against an `input_schema`. */
    rule?: string;
    /** On a broken cross-field rule (input_schema): what it says, by a stable name,
     *  with `fields` / `when` / `modes` / `min` / `max` / `count`; see RuleKind. */
    kind?: RuleKind;
    fields?: string[];
    when?: string;
    modes?: Array<{
        name: string;
        title?: string;
        fields: string[];
    }>;
    min?: number;
    max?: number;
    count?: number;
}
interface ValidateOptions {
    /** What is known of the files the body links to (keyed by URL), to check `x-limits`. */
    files?: Record<string, FileFacts>;
}
/**
 * Every problem with a request body, at once, for a form to show; empty
 * when it passes. Pass the model: its `input_schema` is checked (the
 * standard keywords, the cross-field rules with their `description` as
 * the reason, `x-items-total`, `x-pixel-bounds`, and `x-limits` for the
 * files `opts.files` describes). Keys with an empty value (`""`, `[]`,
 * `{}`, `null`) count as not given; keys the schema doesn't list are not
 * checked.
 *
 * An `input_schema` object may be passed instead of the model. The legacy
 * `options` schema (`{inputs, constraints}`, or a model publishing no
 * `input_schema`) is still checked the old way; that form is deprecated.
 *
 * ```ts
 * const problems = validateRequest(model, { prompt, last_frame_url });
 * // [{ field: "last_frame_url", rule: "dependentRequired", reason: "last_frame_url needs first_frame_url" }]
 * ```
 */
declare function validateRequest(schema: Model | InputSchema | Schema | null | undefined, req?: Record<string, unknown>, opts?: ValidateOptions): ValidationError[];

/**
 * What a call costs by the catalogue alone, without asking the gateway:
 * `estimateCost(model, params)` takes the call's own params — the same
 * ones `generate` and `quote` take — and answers in `Quote`'s shape.
 *
 * It follows the gateway's billing rules for a model with a fixed price:
 *
 * - video is billed per second at the rate of its resolution, the
 *   "<resolution>+audio" row while `generate_audio` (or `audio`) is true;
 *   the seconds are `duration` (whole seconds), else `frames` at 24 fps,
 *   else the model's default length (5 s when it states none);
 * - an image per picture at the rate of its quality where the table prices
 *   quality (GPT Image), else of its resolution; `n` pictures where the
 *   model takes `n`, one where it doesn't;
 * - a field the params leave out is the model's default for it; a
 *   resolution the table doesn't list is billed at the table's dearest row.
 *
 * What the request itself adds — a fee per reference picture, the seconds
 * of a reference clip, a surcharge for a long clip — and any fee the
 * platform or the app's creator adds are in `quote` only: use this for a
 * number shown at once, offline or for many calls, and `quote` for the
 * exact charge before a dear call starts. Null when the price depends on
 * what the call returns (tokens, the length of speech, an upscale's size).
 */

interface CostEstimate extends Quote {
    /** USD a unit: a second of video, or a picture. */
    unit_cost: number;
    /** How many units: seconds, or pictures. */
    units: number;
    unit: "second" | "image";
    /** The row of `fixed_cost_by_resolution` it is billed at ("1080p+audio",
     *  "high"); absent for a model with one price. */
    rate?: string;
}
type Params = Record<string, unknown>;
/**
 * What `generate(model.id, params)` would cost at the model's list price,
 * in USD, or null when that isn't known before the call.
 *
 * ```ts
 * const [seedance] = (await client.models.list()).filter((m) => m.id === "Seedance 2.5");
 * estimateCost(seedance, { prompt: "a wave", resolution: "1080p", duration: 5 });
 * // { total_cost: 2.7855, unit_cost: 0.5571, units: 5, unit: "second", rate: "1080p", note: "1080p · 5 s" }
 * ```
 */
declare function estimateCost(model: Model, params?: Params): CostEstimate | null;
/**
 * The cheapest and dearest a unit of `model` costs, in USD: equal for a
 * model with one price, else across its `fixed_cost_by_resolution` — for a
 * model picker, which shows no call's settings. Null without a fixed price.
 */
declare function unitCostRange(model: Model): {
    min: number;
    max: number;
} | null;

/**
 * Media helpers shared by image / video / chat-multimodal endpoints.
 *
 * The gateway accepts media payloads as `data:<mime>;base64,<payload>`
 * URIs on every `*_url` field — `encodeImageUrl` is the bridge from
 * raw bytes to that wire format. Replaces the deprecated `*_b64` SDK
 * fields, which were removed in favour of routing every payload
 * through `*_url`.
 */
/**
 * Wrap raw image bytes as a `data:<mime>;base64,<payload>` URI.
 *
 * MIME is sniffed from the magic bytes (PNG / JPEG / GIF / WebP). On
 * unrecognised input we default to `application/octet-stream` — most
 * upstreams accept and re-sniff server-side.
 *
 * @param bytes Image bytes — `Uint8Array`, `ArrayBuffer`, or `Blob`.
 * @returns A data: URI suitable for any `*_url` field on the gateway.
 *
 * @example
 * ```ts
 * import { encodeImageUrl } from "@runappsai/sdk";
 * const png = await fs.readFile("frame.png");
 * await client.video.generate("Veo 3.1", {
 *   prompt: "...",
 *   first_frame_url: encodeImageUrl(png),
 * });
 * ```
 */
declare function encodeImageUrl(bytes: Uint8Array | ArrayBuffer | Blob): string;
/**
 * Resolve a media URL to raw bytes plus the declared mime label.
 *
 * Inverse of `encodeImageUrl`. Two transport modes handled:
 *   - "data:<mime>;base64,<payload>"  — decode the inline payload
 *   - "https://...", "http://..."     — `fetch()` + `.arrayBuffer()`,
 *                                       mime from the response's
 *                                       `Content-Type` header
 *
 * Returns `{bytes: Uint8Array, contentType: string}`. Pairs with
 * `encodeImageUrl` so callers can round-trip bytes through the gateway
 * without thinking about which transport mode the response chose.
 *
 * @example
 * ```ts
 * import { decodeMediaUrl } from "@runappsai/sdk";
 * const job = await client.image.generateAsync("Seedream 5.0", {...});
 * const { bytes, contentType } = await decodeMediaUrl(job.data[0].url);
 * await fs.writeFile("out.png", bytes);
 * ```
 */
declare function decodeMediaUrl(url: string): Promise<{
    bytes: Uint8Array;
    contentType: string;
}>;

export { APIError, type ActiveCall, type ActivitySnapshot, ActivityTracker, AppsService, type AsyncImageInit, type AsyncImageJob, type AsyncImageProgress, type AudioFileInput, type AudioWaitInit, type AuthProvider, BrowserAuth, type BrowserAuthOptions, type BrowserUser, type Catalog, type ChatChoice, type ChatChoiceMessage, type ChatChunkChoice, type ChatChunkDelta, type ChatCompletion, type ChatCompletionChunk, type ChatCompletionParams, type ChatMessage, type ChatResponseFormat, type ChatTool, type ChatToolCall, RunApps as Client, type ClientOptions, type CompletedCall, type Constraint, type ConstraintKind, type ContentPart, type CostEstimate, type DbChange, type DbChangeEvent, type DeleteManyResult, type DockPosition, DriveFile, type DriveFrom, type DriveOpenOptions, type DriveOptions, type DrivePickOptions, type DrivePlace, type DriveSaveAsOptions, type DriveSaveOptions, DriveService, type DriveWhere, type Embedding, type EmbeddingsParams, type EmbeddingsResponse, type EmbeddingsUsage, type FieldSchema, type BatchOp as FileBatchOp, type BatchResult as FileBatchResult, type FileFacts, type ListOptions as FileListOptions, type FileListResult, type FileObject, type PutFromURLOptions as FilePutFromURLOptions, type PutOptions as FilePutOptions, type SignOptions as FileSignOptions, type FileToken, type FileTokenOptions, type FileTokenRule, type FileTokenStats, FilesRemote, type FrameTime, type HandoffAction, type HandoffFile, type HandoffPayload, type HandoffSource, type ImageEditParams, type ImageFileInput, type ImageGenerateParams, type ImageResponse, type ImageResult, type ImageUsage, type InputMode, type InputModes, type InputRule, type InputSchema, type JSONSchema, type JobPollEvent, KeepAwake, type KeepAwakeEnv, type KeepAwakeHandle, type KeepAwakeHoldOptions, type KeepAwakeOptions, type Me, type MediaCite, type MediaCounts, type MediaKind, type MediaLimits, type MediaPlacement, type MediaRole, type MediaSlot, type Model, type ModelListOptions, type ModelSlot, type ModesSpec, type OnUploadProgress, type PlatformTool, type PlatformToolCallEvent, type PlatformToolName, type PlatformToolResult, type PlatformToolsOption, ProblemRecorder, type PromptInput, type PromptRef, type PropertySchema, type PublishedApp, type Quote, type RealtimeCloseInfo, type RealtimeConnectOptions, type RealtimeEvent, RealtimeSession, type RealtimeSpeech, type RealtimeUsage, type ReasoningEffort, type ReceiveAnswer, type ReceiveOptions, type ReceivedHandoff, type ReceiverApp, type RecordedCall, type RecordedError, type ReportContext, type ReportInput, type ReportOptions, ReportService, type RequestEndEvent, type RequestErrorEvent, type RequestStartEvent, type RequestStreamDeltaEvent, type RuleKind, RunApps, RunApps as RunJobs, type SDKCapability, type SDKEventMap, SDKEvents, SDK_VERSION, type Schema, type SendOptions, type ServerCallOptions, ServerFunctionError, type ServerLogLine, ServerRun, type ServerRunCreateOptions, type ServerRunEvent, type ServerRunState, type ServerRunStatusName, type ServerRunStep, type ServerRunSubscribeOptions, type ServerRunSubscription, type ServerRunningCall, ServerService, type ServerToolName, ServerTools, type SessionStats, type SharedFile, type SharedListOptions, type SharedListResult, SharedService, Space, type SpaceChange, type SpaceChanges, type SpaceInfo, type SpaceMember, type SpaceOp, type SpaceRole, SpacesService, type SpeakChunk, type SpeakSource, type SpeechJob, type SpeechParams, type SpeechResponse, type StreamOptions, type SyncDeps, SyncEngine, type SyncOptions, type SyncRemote, type SyncState, type SyncStateEvent, type Tag, ToolsService, type TranscribeJob, type TranscribeParams, type TranscribeResponse, type Unsubscribe, type UploadProgress, type Usage, type ValidateOptions, type ValidationError, type Vendor, type VideoAttachment, type VideoFrame, type VideoFrames, type VideoFramesJob, type VideoFramesOptions, type VideoGenerateParams, type VideoStatus, type VideoTask, type VideoUsageTokens, type WaitOptions, type WakeLockSentinelLike, type WebPage, type WebSearchData, type WebSearchResult, WebService, type WebSocketConstructor, type WebSocketLike, acceptsField, acceptsModality, allowedValuesFor, appOriginFrom, appSlugOf, assistantMessage, audioPart, base64ToBytes, bytesToBase64, citation, decodeHandoff, decodeMediaUrl, defaultModel, defaultVoice, describeRules, encodeHandoff, encodeImageUrl, estimateCost, fillOrder, fitContext, float32FromPCM16, getOptionsSchema, hasCapabilityTag, imagePart, inputModes, installIndexedDBHook, isAppOrigin, isFilesURL, mediaSlots, newRequestId, parseHandoffPayload, parseJSONLoose, pcm16FromFloat32, pickMode, placeMedia, placedFields, reasoningEffort, requiresField, slotModel, supportsInstructText, supportsVoiceClone, systemMessage, textPart, toolResultMessage, unitCostRange, userMessage, userMessageParts, validateRequest, videoPart, withoutQueries };
