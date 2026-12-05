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

import type { SDKEvents, Unsubscribe } from "./events.js";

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
  wakeLock?: { request(type: "screen"): Promise<WakeLockSentinelLike> } | undefined;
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

const DEFAULT_GRACE_MS = 60_000;
const DEFAULT_MAX_WAIT_MS = 300_000;
/** One status poll keeps the screen on this long. */
const POLL_HOLD_MS = 30_000;
/** A file call counts once it has run this long. */
const FILE_DELAY_MS = 2_000;
/** After a refusal, do not ask again for this long. */
const RETRY_AFTER_MS = 5_000;
const MAX_TIMER_MS = 2_147_000_000;

interface Hold {
  startedAt: number;
  /** Cap, counted from the later of startedAt and the last interaction. */
  maxMs?: number;
  /** Ends by itself (a poll). */
  expiresAt?: number;
}

function browserEnv(): KeepAwakeEnv | null {
  if (typeof document === "undefined" || typeof navigator === "undefined") return null;
  const wl = (navigator as Navigator & { wakeLock?: KeepAwakeEnv["wakeLock"] }).wakeLock;
  const target: EventTarget = typeof window !== "undefined" ? window : document;
  return {
    wakeLock: wl && typeof wl.request === "function" ? wl : undefined,
    visible: () => document.visibilityState === "visible",
    onVisibility: (cb) => document.addEventListener("visibilitychange", cb),
    onInteraction: (cb) => {
      const o = { capture: true, passive: true } as AddEventListenerOptions;
      target.addEventListener("pointerdown", cb, o);
      target.addEventListener("keydown", cb, o);
    },
    now: () => Date.now(),
    setTimeout: (cb, ms) => setTimeout(cb, ms),
    clearTimeout: (t) => clearTimeout(t as ReturnType<typeof setTimeout>),
  };
}

export class KeepAwake implements KeepAwakeHandle {
  readonly supported: boolean;
  private readonly env: KeepAwakeEnv | null;
  private readonly graceMs: number;
  private readonly maxWaitMs: number;
  private readonly holds = new Map<string, Hold>();
  private readonly fileTimers = new Map<string, unknown>();
  private readonly unsubs: Unsubscribe[] = [];
  private graceUntil = 0;
  private lastInteraction = 0;
  private sentinel: WakeLockSentinelLike | null = null;
  private requesting = false;
  private refusedAt = -Infinity;
  private timer: unknown = null;
  private seq = 0;
  private disposed = false;

  constructor(events?: SDKEvents, options: KeepAwakeOptions = {}, env: KeepAwakeEnv | null = browserEnv()) {
    this.env = env;
    this.supported = !!env?.wakeLock;
    this.graceMs = nonNegative(options.graceMs, DEFAULT_GRACE_MS);
    this.maxWaitMs = nonNegative(options.maxWaitMs, DEFAULT_MAX_WAIT_MS);
    if (!this.supported || !env) return;

    env.onVisibility(() => this.evaluate());
    env.onInteraction(() => {
      this.lastInteraction = env.now();
      // A touch gives a capped wait its time again.
      if (this.holds.size > 0 && !this.sentinel) this.evaluate();
    });
    if (!events || options.auto === false) return;

    this.unsubs.push(
      events.on("request:start", (e) => {
        if (e.capability === "files") {
          // Most file calls are over in a moment; only one that is still
          // running after a while (an upload) is worth the screen.
          this.fileTimers.set(
            e.id,
            env.setTimeout(() => {
              this.fileTimers.delete(e.id);
              this.add(e.id, { maxMs: this.maxWaitMs });
            }, FILE_DELAY_MS),
          );
          return;
        }
        this.add(e.id, e.streaming ? {} : { maxMs: this.maxWaitMs });
      }),
      events.on("request:end", (e) => this.settle(e.id, e.capability !== "files")),
      events.on("request:error", (e) => this.settle(e.id, e.capability !== "files")),
      events.on("job:poll", (e) => {
        const key = "poll:" + e.capability + ":" + e.id;
        const now = env.now();
        const prev = this.holds.get(key);
        // The same job polled again keeps its start, so the cap counts
        // from the first poll and not from the latest.
        this.holds.set(key, { startedAt: prev ? prev.startedAt : now, maxMs: this.maxWaitMs, expiresAt: now + POLL_HOLD_MS });
        this.evaluate();
      }),
    );
  }

  get active(): boolean {
    return this.sentinel !== null;
  }

  hold(opts: KeepAwakeHoldOptions = {}): () => void {
    if (!this.supported || this.disposed) return () => {};
    const key = "hold:" + ++this.seq;
    this.add(key, typeof opts.maxMs === "number" && opts.maxMs > 0 ? { maxMs: opts.maxMs } : {});
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.settle(key, true);
    };
  }

  /** Stop: release the lock and listen to nothing more. */
  dispose(): void {
    this.disposed = true;
    for (const u of this.unsubs.splice(0)) u();
    for (const t of this.fileTimers.values()) this.env?.clearTimeout(t);
    this.fileTimers.clear();
    this.holds.clear();
    this.graceUntil = 0;
    this.evaluate();
  }

  private add(key: string, h: Omit<Hold, "startedAt">): void {
    if (!this.env || this.disposed) return;
    this.holds.set(key, { startedAt: this.env.now(), ...h });
    this.evaluate();
  }

  private settle(key: string, grace: boolean): void {
    if (!this.env) return;
    const t = this.fileTimers.get(key);
    if (t !== undefined) {
      this.env.clearTimeout(t);
      this.fileTimers.delete(key);
    }
    if (!this.holds.delete(key)) return;
    if (grace) this.graceUntil = Math.max(this.graceUntil, this.env.now() + this.graceMs);
    this.evaluate();
  }

  /** Until when the screen is wanted on; Infinity while open-ended work runs. */
  private wantedUntil(now: number): number {
    let until = this.graceUntil;
    for (const [key, h] of this.holds) {
      if (h.expiresAt !== undefined && h.expiresAt <= now) {
        this.holds.delete(key);
        continue;
      }
      let u = h.expiresAt ?? Infinity;
      if (h.maxMs !== undefined) u = Math.min(u, Math.max(h.startedAt, this.lastInteraction) + h.maxMs);
      if (u > until) until = u;
    }
    return until;
  }

  private evaluate(): void {
    const env = this.env;
    if (!env) return;
    if (this.timer !== null) {
      env.clearTimeout(this.timer);
      this.timer = null;
    }
    const now = env.now();
    const until = this.disposed ? 0 : this.wantedUntil(now);
    if (until > now && env.visible()) {
      this.acquire(now);
      if (until !== Infinity) {
        this.timer = env.setTimeout(() => {
          this.timer = null;
          this.evaluate();
        }, Math.min(until - now + 5, MAX_TIMER_MS));
      }
      return;
    }
    const s = this.sentinel;
    if (s) {
      this.sentinel = null;
      s.release().catch(() => {});
    }
  }

  private acquire(now: number): void {
    const wl = this.env?.wakeLock;
    if (!wl || this.sentinel || this.requesting || now - this.refusedAt < RETRY_AFTER_MS) return;
    this.requesting = true;
    let p: Promise<WakeLockSentinelLike>;
    try {
      p = wl.request("screen");
    } catch {
      this.requesting = false;
      this.refusedAt = now;
      return;
    }
    p.then(
      (s) => {
        this.requesting = false;
        this.sentinel = s;
        // The browser takes the lock back when the page is hidden; it is
        // asked for again when the page shows, if still wanted.
        s.addEventListener?.("release", () => {
          if (this.sentinel === s) this.sentinel = null;
        });
        // What was wanted may have ended while the request was out.
        this.evaluate();
      },
      () => {
        // Refused (power saving, not visible, a permissions policy): the
        // next activity asks again.
        this.requesting = false;
        this.refusedAt = this.env ? this.env.now() : now;
      },
    );
  }
}

function nonNegative(v: number | undefined, fallback: number): number {
  return typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : fallback;
}
