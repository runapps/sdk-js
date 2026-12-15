import { pollWithRetry } from "./poll.js";
import { wrapEvents } from "./event-wrap.js";
import { APIError } from "./errors.js";
const FRAMES_SYNC_MAX = 4;
function framesBody(url, o) {
    const b = { url };
    if (o.at !== undefined)
        b.at = o.at;
    if (o.count !== undefined)
        b.count = o.count;
    if (o.format !== undefined)
        b.format = o.format;
    if (o.quality !== undefined)
        b.quality = o.quality;
    if (o.maxWidth !== undefined)
        b.max_width = o.maxWidth;
    if (o.maxHeight !== undefined)
        b.max_height = o.maxHeight;
    return b;
}
const frameFailureStatus = {
    unsupported_video: 422,
    video_too_large: 413,
    video_unreachable: 400,
    timeout: 504,
};
function framesFailed(j) {
    const status = (j.code && frameFailureStatus[j.code]) || 502;
    const e = new APIError(status, "video_frames_failed", j.error ?? "taking the pictures failed", j.code);
    e.jobId = j.id;
    return e;
}
export class VideoService {
    transport;
    events;
    constructor(transport, events) {
        this.transport = transport;
        this.events = events;
    }
    /** Submit a video generation task.
     *
     * Telemetry note: only the submit step fires start/end on
     * `client.events` — the per-call latency reflects the gateway
     * accepting the job, NOT how long upstream takes to render. The
     * caller's poll loop sees status flips but the SDK doesn't emit
     * end events for those (would otherwise leave the badge "active"
     * for as long as the upstream renders, sometimes minutes). */
    async generate(model, params, init) {
        return wrapEvents(this.events, { model, capability: "video_generation" }, () => this.transport.postJSON("/v1/videos/generations", { model, ...params }, init));
    }
    /** What `generate(model, params)` would cost, without running it. */
    async quote(model, params, init) {
        const r = await this.transport.postJSON("/v1/quote/videos/generations", { model, ...params }, init);
        return r.quote;
    }
    /** Fetch the current status of a task. */
    async getStatus(taskID, init) {
        this.events.emit("job:poll", { id: taskID, capability: "video_generation" });
        return this.transport.getJSON(`/v1/videos/generations/${encodeURIComponent(taskID)}`, init);
    }
    /**
     * Poll `getStatus()` until the task reaches a terminal state
     * (`succeeded` / `failed`). Default poll interval is 5s. A poll that
     * fails on the network, with a 5xx or with a 429 is retried (up to 5
     * times in a row or 60 s); if it gives up, the error carries `jobId`
     * and the task is still running, so call `wait()` again later.
     */
    async wait(taskID, opts = {}) {
        const interval = opts.pollIntervalMs ?? 5000;
        while (true) {
            const status = await pollWithRetry(taskID, () => this.getStatus(taskID, { signal: opts.signal }), opts.signal);
            if (status.status === "succeeded" || status.status === "failed") {
                return status;
            }
            await sleep(interval, opts.signal);
        }
    }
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
    async frames(url, opts = {}) {
        const n = opts.at?.length ?? opts.count ?? 0;
        const useJob = opts.async ?? n > FRAMES_SYNC_MAX;
        const init = opts.signal ? { signal: opts.signal } : undefined;
        if (!useJob) {
            return wrapEvents(this.events, { model: "video-frames", capability: "video_frames" }, () => this.transport.postJSON("/v1/video/frames", framesBody(url, opts), init));
        }
        const job = await this.submitFrames(url, opts);
        return this.waitFrames(job.id, opts, job);
    }
    /** Submit-only `frames()`: answers the job at once; finish it with
     *  `waitFrames(id)` or poll `getFramesStatus(id)` (a job survives a
     *  page reload and a server restart). */
    async submitFrames(url, opts = {}) {
        const init = opts.signal ? { signal: opts.signal } : undefined;
        return wrapEvents(this.events, { model: "video-frames", capability: "video_frames" }, () => this.transport.postJSON("/v1/async/video/frames", framesBody(url, opts), init));
    }
    /** One poll of a frames job. */
    async getFramesStatus(id, init) {
        this.events.emit("job:poll", { id, capability: "video_frames" });
        return this.transport.getJSON(`/v1/async/video/frames/${encodeURIComponent(id)}`, init);
    }
    /** Poll a frames job until it ends; throws an `APIError` with `code`
     *  (and `jobId`) when it failed. */
    async waitFrames(id, opts = {}, first) {
        const interval = opts.pollIntervalMs ?? 1000;
        const signal = opts.signal;
        let last = "";
        const report = (j) => {
            if (!opts.onProgress || !j.progress)
                return;
            const key = `${j.progress.done}/${j.progress.total}`;
            if (key === last)
                return;
            last = key;
            try {
                opts.onProgress({ done: j.progress.done, total: j.progress.total });
            }
            catch {
                /* never fail the job over the callback */
            }
        };
        let current = first ?? (await pollWithRetry(id, () => this.getFramesStatus(id, { signal }), signal));
        report(current);
        while (current.status !== "succeeded" && current.status !== "failed") {
            await sleep(interval, signal);
            current = await pollWithRetry(id, () => this.getFramesStatus(id, { signal }), signal);
            report(current);
        }
        if (current.status === "failed")
            throw framesFailed(current);
        return {
            video: current.video,
            data: current.data ?? [],
            expires_at: current.expires_at ?? 0,
            usage: current.usage ?? { frames: 0, total_cost: 0 },
        };
    }
    /**
     * Download the raw video bytes for a completed task — only when the page
     * needs the bytes themselves (to edit or analyse them). To keep the
     * video, `client.files.putFromURL(path, status.video_url)` instead: no
     * download into the page and no upload back.
     */
    async getContent(taskID, init) {
        return this.transport.getRaw(`/v1/videos/${encodeURIComponent(taskID)}/content`, init);
    }
}
function sleep(ms, signal) {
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
            reject(signal.reason ?? new Error("aborted"));
        };
        signal?.addEventListener("abort", onAbort, { once: true });
    });
}
//# sourceMappingURL=video.js.map