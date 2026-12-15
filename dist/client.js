import { Transport } from "./transport.js";
import { ChatService } from "./chat.js";
import { ModelsService } from "./models.js";
import { ImageService } from "./image.js";
import { AudioService } from "./audio.js";
import { RealtimeService } from "./realtime.js";
import { VideoService } from "./video.js";
import { FilesService } from "./files.js";
import { EmbeddingsService } from "./embeddings.js";
import { AssetsService } from "./assets.js";
import { AppsService } from "./apps.js";
import { BrowserAuth } from "./browser-auth.js";
import { SharedService } from "./shared.js";
import { ServerService } from "./server.js";
import { ToolsService, WebService } from "./tools.js";
import { FilesRemote, SyncEngine } from "./sync/index.js";
import { SDKEvents } from "./events.js";
import { KeepAwake } from "./keep-awake.js";
import { ProblemRecorder, ReportService } from "./report.js";
import { openReportDialog } from "./report-ui.js";
// The platform, not the bare gateway: personal rk_ keys are checked and
// billed by www.runapps.ai, which forwards to the gateway. api.runapps.ai
// only knows the gateway's own keys.
const DEFAULT_BASE_URL = "https://www.runapps.ai";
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
export class RunApps {
    chat;
    models;
    image;
    audio;
    video;
    files;
    embeddings;
    /** Realtime voice sessions over WebSocket — see `RealtimeService.connect`. */
    realtime;
    /** Seedance asset verification (a gated feature) — see `AssetsService`. */
    assets;
    /** App handoff: send files to another app and receive what other apps
     *  send this one — see `AppsService`. */
    apps;
    /** This app's public folder, and other apps': files the creator publishes
     *  outside the bundle, readable with no token. */
    shared;
    /** Server functions: the app's code under `.private/server/`, run by the
     *  platform — `call(name, data)`, `fetch(routePath)`, `running()`, `cancel(id)`;
     *  durable runs: `create(name, opts)`, `get(id)`, `list()`. */
    server;
    /** The platform's tools (web search, reading pages): `list`, `call`, and `chat.create({ platformTools })`. */
    tools;
    /** Search and read the web from code. */
    web;
    transport;
    /** The `project` option, when given (read by @runappsai/agent to scope workspaces). */
    projectName;
    /**
     * Browser auth helper, populated only when `authProvider: "runapps"`.
     * Use `client.signIn()` and `client.user` for the common cases; the
     * full instance is exposed for advanced flows (manual `onTokenChange`
     * subscription, etc.).
     */
    auth = null;
    /**
     * RunApps Sync (see `ClientOptions.sync`), or null when it
     * is off. `status()` gives the state the badge shows; `ready()`
     * resolves once the first sync has run; `now()` pushes
     * and pulls immediately; `client.events.on("db:change", …)` tells the
     * app which store received remote changes so it can re-read.
     */
    sync = null;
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
    events = new SDKEvents();
    /**
     * The screen wake lock the SDK holds while the app works (see
     * `ClientOptions.keepAwake`). `hold()` keeps the screen on for work of
     * the app's own — an export, a long computation — until the function
     * it returns is called; `supported` and `active` say whether the
     * browser can and whether the screen is being kept on now. Where the
     * browser cannot, or with `keepAwake: false`, `hold()` does nothing.
     */
    keepAwake;
    /**
     * "Report a problem": the user tells the app's creator what went
     * wrong. `open()` shows the SDK's own window (also a row of the
     * badge's popover): a sentence, an optional screenshot the user
     * attaches and sees first, and what the page remembered — its last
     * uncaught errors and platform calls. `send()` is the same for a form
     * of the app's own. Nothing is ever sent by itself.
     */
    report;
    constructor(options = {}) {
        // With no key and no explicit authProvider, a browser client uses the
        // platform sign-in: `new RunApps()` is all an app needs. Elsewhere
        // (Node, workers without a window) there is no one to sign in.
        const provider = options.authProvider ??
            (!options.apiKey && !options.apiKeyResolver && typeof window !== "undefined"
                ? "runapps"
                : "static");
        let apiKeyResolver = options.apiKeyResolver;
        let baseURL = options.baseURL;
        let onUnauthorized;
        let peekToken;
        // What the page remembers for a report the user may send: its last
        // uncaught errors and the SDK's last calls. In memory only.
        const recorder = new ProblemRecorder();
        recorder.attach(this.events);
        if (typeof window !== "undefined" && typeof window.addEventListener === "function")
            recorder.watch(window);
        if (provider === "runapps" || provider === "runjobs") {
            // The grant page (/api/sdk/grant) and the gateway both live on
            // www.runapps.ai.  An explicit baseURL keeps control.
            baseURL = baseURL ?? "https://www.runapps.ai";
            // Badge default: SHOWN. The badge is now a real-time activity
            // indicator (LED + ring + popover) — useful enough that we'd
            // rather have the rare "I already have my own UI" bundle opt
            // OUT with `showIdentityBadge: false` than have every bundle
            // miss the live feedback by default. The legacy
            // `hideIdentityBadge` flag still wins when set, for callers
            // that explicitly suppressed the badge under the old default.
            const showBadge = options.showIdentityBadge !== undefined
                ? options.showIdentityBadge
                : options.hideIdentityBadge !== undefined
                    ? !options.hideIdentityBadge
                    : true;
            const auth = new BrowserAuth({
                origin: baseURL,
                hideBadge: !showBadge,
                // Pipe the shared event bus into BrowserAuth so the badge can
                // render its real-time activity ring / LED / popover. Safe to
                // pass even when the caller never subscribes — emit is a few
                // property reads when nobody's listening.
                events: this.events,
                // The service is made further down (it needs the transport,
                // which needs this auth): the badge only calls it on a click.
                report: { recorder, open: () => this.report.open() },
                ...(options.badgePosition !== undefined && { badgePosition: options.badgePosition }),
                ...(options.project !== undefined && { project: options.project }),
                ...(options.signInMode !== undefined && { signInMode: options.signInMode }),
            });
            this.auth = auth;
            // The browser auth resolver wins over any caller-supplied one
            // because the auth flow owns token issuance + refresh from now on.
            apiKeyResolver = auth.getToken;
            // 401 from the gateway → token was revoked server-side (typically
            // because the user unsubscribed in another tab).  Drop the cached
            // token so the transport's auto-retry hits a fresh signIn() flow.
            onUnauthorized = () => auth.invalidate();
            peekToken = auth.peekToken;
        }
        if (!options.apiKey && !apiKeyResolver) {
            throw new Error("runapps: pass `apiKey` (or `apiKeyResolver`); outside a browser there is no sign-in to fall back to");
        }
        const transport = new Transport({
            baseURL: baseURL ?? DEFAULT_BASE_URL,
            ...(options.apiKey !== undefined && { apiKey: options.apiKey }),
            ...(apiKeyResolver !== undefined && { apiKeyResolver }),
            ...(onUnauthorized !== undefined && { onUnauthorized }),
            ...(peekToken !== undefined && { peekToken }),
            ...(options.fetch ? { fetchImpl: options.fetch } : {}),
        });
        // Service constructors receive the shared event bus so each call
        // path (chat/embeddings/image/audio/video) can emit
        // start/end/error around its network operations. Files and Models
        // intentionally don't take it — they're infrastructure, not
        // user-facing LLM calls, and surfacing them would clutter the
        // badge with /v1/models polls.
        this.tools = new ToolsService(transport, this.events);
        this.web = new WebService(this.tools);
        this.chat = new ChatService(transport, this.events, this.tools);
        this.models = new ModelsService(transport, options.project);
        this.image = new ImageService(transport, this.events);
        this.audio = new AudioService(transport, this.events);
        this.video = new VideoService(transport, this.events);
        // `project` also scopes the file URLs (/v1/p/<project>/files/...),
        // so two apps never issue byte-identical file requests.  Omitted →
        // legacy unscoped /v1/files/... paths.
        this.projectName = options.project;
        this.files = new FilesService(transport, options.project, this.events, options.filesBase);
        this.embeddings = new EmbeddingsService(transport, this.events);
        this.realtime = new RealtimeService(transport, this.events);
        this.assets = new AssetsService(transport);
        this.apps = new AppsService(transport, this.files, options.project, () => !!options.apiKey || !!options.apiKeyResolver || !!this.auth?.user);
        this.shared = new SharedService(transport, this.files, options.project);
        this.server = new ServerService(transport, options.project);
        this.transport = transport;
        this.report = new ReportService(transport, recorder, {
            ...(options.appVersion !== undefined && { appVersion: options.appVersion }),
            ...(typeof document !== "undefined" && {
                openDialog: (service, prefill) => {
                    openReportDialog(service, {
                        ...(prefill?.message !== undefined && { message: prefill.message }),
                        // A key-based client has no sign-in of its own to wait for.
                        signedIn: this.auth ? this.auth.user !== null : true,
                    });
                },
            }),
        });
        this.keepAwake =
            options.keepAwake === false
                ? { supported: false, active: false, hold: () => () => { } }
                : new KeepAwake(this.events, typeof options.keepAwake === "object" ? options.keepAwake : {});
        // Sync: an app on RunApps gets it unless it says no. It
        // stores under the signed-in user, so only browser sign-in mode has
        // someone to sync for.
        const wantSync = options.sync ?? this.auth !== null;
        if (wantSync && typeof indexedDB !== "undefined" && this.auth) {
            const auth = this.auth;
            const engine = new SyncEngine({
                // Its own file service, without the event bus: sync traffic
                // must not spin the badge every minute.
                remote: new FilesRemote(new FilesService(transport, options.project, undefined, options.filesBase)),
                events: this.events,
                userId: () => auth.ownerId(),
                onAuthChange: (cb) => auth.onIdentityChange(cb),
            }, typeof wantSync === "object" ? wantSync : {});
            this.sync = engine;
        }
    }
    /** Force a redirect to the runapps.ai grant page.  No-op in static
     *  auth mode or in Node. */
    signIn() {
        return this.auth?.signIn();
    }
    /**
     * Clear the cached token + identity from memory and localStorage.
     * The next API call will trigger sign-in again (redirect to grant
     * page).  Wire this to a "Sign out" button in your settings UI.
     *
     * No-op in static auth mode or in Node.
     */
    signOut() {
        this.auth?.signOut();
    }
    /**
     * The caller as the platform sees them, with the gated features the
     * platform enabled for them (e.g. "seedance_asset_verify"), so an app
     * shows a gated control only to those who have it.
     */
    me(init) {
        return this.transport.getJSON("/v1/me", init);
    }
    /** Currently-authenticated user (runapps auth mode), or null. */
    get user() {
        return this.auth?.user ?? null;
    }
}
//# sourceMappingURL=client.js.map