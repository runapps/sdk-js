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
import type { SDKEvents } from "./events.js";
export interface KeepAwakeOptions {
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
export interface KeepAwakeHoldOptions {
    /** Let the screen sleep after this long even if the hold is not
     *  released, counted from the hold or the user's last touch or key. */
    maxMs?: number;
}
/** `client.keepAwake`. */
export interface KeepAwakeHandle {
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
export interface KeepAwakeEnv {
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
export interface WakeLockSentinelLike {
    release(): Promise<void>;
    addEventListener?(type: "release", cb: () => void): void;
}
export declare class KeepAwake implements KeepAwakeHandle {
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
//# sourceMappingURL=keep-awake.d.ts.map