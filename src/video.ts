import type { Transport } from "./transport.js";
import { pollWithRetry } from "./poll.js";
import type { Quote } from "./quote.js";
import type { PromptInput } from "./chat.js";
import type { Usage } from "./types.js";
import type { SDKEvents } from "./events.js";
import { wrapEvents } from "./event-wrap.js";

/* ------------------------------------------------------------------ */
/* Request                                                             */
/* ------------------------------------------------------------------ */

/**
 * Video generation params. Most fields map 1:1 to the gateway's
 * `/v1/videos/generations` body. Optional booleans (`generate_audio`,
 * `watermark`, `camera_fixed`, `return_last_frame`, `draft`) are
 * tri-state — omit to use the upstream default; explicit `false`
 * forces off.
 */
export interface VideoGenerateParams {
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

/* ------------------------------------------------------------------ */
/* Response                                                            */
/* ------------------------------------------------------------------ */

export interface VideoTask {
  id: string;
  status: string;
  usage: Usage;
  /**
   * Seedance, for users with `seedance_asset_verify`: what the platform's
   * automatic face check did with each picture of the call, in request
   * order. Absent for other models and other users.
   */
  asset_verify?: AssetVerifyEntry[];
}

/** One picture of a Seedance call, as the automatic face check left it. */
export interface AssetVerifyEntry {
  /** `first_frame_url`, `last_frame_url` or `reference_image_urls[i]`. */
  field: string;
  /**
   * `active`: a face, sent as `asset` (`cached`: the library already held it);
   * `no_face`: sent as it was; `provided`: you sent an `asset://` yourself;
   * `unverified`: could not be checked (`code`, `error`), sent as it was;
   * `rejected` / `busy`: the failure that stopped the call (only in the error).
   */
  status: "active" | "no_face" | "provided" | "unverified" | "rejected" | "busy";
  asset?: string;
  asset_id?: string;
  faces: number;
  cached?: boolean;
  code?: string;
  error?: string;
}

export interface VideoUsageTokens {
  completion_tokens?: number;
  total_tokens?: number;
}

export interface VideoStatus {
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

/* ------------------------------------------------------------------ */
/* Service                                                             */
/* ------------------------------------------------------------------ */

export interface WaitOptions {
  /** Defaults to 5000ms. */
  pollIntervalMs?: number;
  signal?: AbortSignal;
}

export class VideoService {
  constructor(
    private readonly transport: Transport,
    private readonly events: SDKEvents,
  ) {}

  /** Submit a video generation task.
   *
   * Telemetry note: only the submit step fires start/end on
   * `client.events` — the per-call latency reflects the gateway
   * accepting the job, NOT how long upstream takes to render. The
   * caller's poll loop sees status flips but the SDK doesn't emit
   * end events for those (would otherwise leave the badge "active"
   * for as long as the upstream renders, sometimes minutes). */
  async generate(
    model: string,
    params: VideoGenerateParams,
    init?: { signal?: AbortSignal },
  ): Promise<VideoTask> {
    return wrapEvents(
      this.events,
      { model, capability: "video_generation" },
      () =>
        this.transport.postJSON<VideoTask>(
          "/v1/videos/generations",
          { model, ...params },
          init,
        ),
    );
  }

  /** What `generate(model, params)` would cost, without running it. */
  async quote(
    model: string,
    params: VideoGenerateParams,
    init?: { signal?: AbortSignal },
  ): Promise<Quote> {
    const r = await this.transport.postJSON<{ quote: Quote }>(
      "/v1/quote/videos/generations",
      { model, ...params },
      init,
    );
    return r.quote;
  }

  /** Fetch the current status of a task. */
  async getStatus(
    taskID: string,
    init?: { signal?: AbortSignal },
  ): Promise<VideoStatus> {
    this.events.emit("job:poll", { id: taskID, capability: "video_generation" });
    return this.transport.getJSON<VideoStatus>(
      `/v1/videos/generations/${encodeURIComponent(taskID)}`,
      init,
    );
  }

  /**
   * Poll `getStatus()` until the task reaches a terminal state
   * (`succeeded` / `failed`). Default poll interval is 5s. A poll that
   * fails on the network, with a 5xx or with a 429 is retried (up to 5
   * times in a row or 60 s); if it gives up, the error carries `jobId`
   * and the task is still running, so call `wait()` again later.
   */
  async wait(taskID: string, opts: WaitOptions = {}): Promise<VideoStatus> {
    const interval = opts.pollIntervalMs ?? 5000;
    while (true) {
      const status = await pollWithRetry(
        taskID,
        () => this.getStatus(taskID, { signal: opts.signal }),
        opts.signal,
      );
      if (status.status === "succeeded" || status.status === "failed") {
        return status;
      }
      await sleep(interval, opts.signal);
    }
  }

  /**
   * Download the raw video bytes for a completed task — only when the page
   * needs the bytes themselves (to edit or analyse them). To keep the
   * video, `client.files.putFromURL(path, status.video_url)` instead: no
   * download into the page and no upload back.
   */
  async getContent(
    taskID: string,
    init?: { signal?: AbortSignal },
  ): Promise<{ data: Uint8Array; contentType: string }> {
    return this.transport.getRaw(
      `/v1/videos/${encodeURIComponent(taskID)}/content`,
      init,
    );
  }
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason ?? new Error("aborted"));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal!.reason ?? new Error("aborted"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}
