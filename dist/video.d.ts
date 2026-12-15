import type { Transport } from "./transport.js";
import type { Quote } from "./quote.js";
import type { PromptInput } from "./chat.js";
import type { Usage } from "./types.js";
import type { SDKEvents } from "./events.js";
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
/**
 * Which pictures `video.frames()` takes: a time in seconds, a share of
 * the video (`"50%"`), `"first"` or `"last"` (the very last picture, the
 * one a "continue from here" video starts with).
 */
export type FrameTime = number | `${number}%` | "first" | "last";
/** Options of `video.frames()`. */
export interface VideoFramesOptions {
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
export interface VideoFrame {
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
export interface VideoFrames {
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
export interface VideoFramesJob extends Partial<VideoFrames> {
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
export interface WaitOptions {
    /** Defaults to 5000ms. */
    pollIntervalMs?: number;
    signal?: AbortSignal;
}
export declare class VideoService {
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
//# sourceMappingURL=video.d.ts.map