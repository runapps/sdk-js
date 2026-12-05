import { pollWithRetry } from "./poll.js";
import { wrapEvents } from "./event-wrap.js";
/* ------------------------------------------------------------------ */
export class ImageService {
    transport;
    events;
    constructor(transport, events) {
        this.transport = transport;
        this.events = events;
    }
    /** What `generate(model, params)` (or `generateAsync`) would cost, without running it. */
    async quote(model, params, init) {
        const r = await this.transport.postJSON("/v1/quote/images/generations", { model, ...params }, init);
        return r.quote;
    }
    /**
     * Generate images from a text prompt via the synchronous endpoint.
     * For long-running requests (large Seedream batches, slow upstreams)
     * use `generateAsync()` to avoid 100-second origin timeouts.
     */
    async generate(model, params, init) {
        return wrapEvents(this.events, { model, capability: "image_generation" }, () => this.transport.postJSON("/v1/images/generations", { model, ...params }, init), (r) => ({ costUSD: r.usage?.total_cost }));
    }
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
    async generateAsync(model, params, init) {
        return wrapEvents(this.events, { model, capability: "image_generation" }, () => this.runAsync(() => this.transport.postJSON("/v1/async/images/generations", { model, ...params }, { signal: init?.signal }), (id) => this.getAsyncStatus(id, { signal: init?.signal }), "image generation failed", init), (r) => ({ costUSD: r.usage?.total_cost }));
    }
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
    async editAsync(model, params, init) {
        const form = buildEditForm(model, params);
        return wrapEvents(this.events, { model, capability: "image_edit" }, () => this.runAsync(() => this.transport.postMultipart("/v1/async/images/edits", form, { signal: init?.signal }), (id) => this.getAsyncEditStatus(id, { signal: init?.signal }), "image edit failed", init), (r) => ({ costUSD: r.usage?.total_cost }));
    }
    /** submit, then poll until the job ends; see generateAsync. */
    async runAsync(submit, status, failure, init) {
        const interval = init?.pollIntervalMs ?? 2000;
        const signal = init?.signal;
        const onProgress = init?.onProgress;
        let last = "";
        const report = (j) => {
            if (!onProgress || typeof j.progress !== "number")
                return;
            const p = { progress: j.progress };
            if (typeof j.eta_s === "number")
                p.eta_s = j.eta_s;
            if (typeof j.stage === "string" && j.stage)
                p.stage = j.stage;
            const key = JSON.stringify(p);
            if (key === last)
                return;
            last = key;
            try {
                onProgress(p);
            }
            catch {
                /* see generateAsync: never fail the job over the callback */
            }
        };
        let current = await submit();
        report(current);
        while (current.status !== "succeeded" && current.status !== "failed") {
            await sleep(interval, signal);
            const id = current.id;
            current = await pollWithRetry(id, () => status(id), signal);
            report(current);
        }
        if (current.status === "failed") {
            throw new Error(current.error ?? failure);
        }
        return {
            created: current.created_at ?? Math.floor(Date.now() / 1000),
            data: current.data ?? [],
            usage: current.usage ?? { total_cost: 0 },
        };
    }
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
    async submitGenerate(model, params, init) {
        return wrapEvents(this.events, { model, capability: "image_generation" }, () => this.transport.postJSON("/v1/async/images/generations", { model, ...params }, init));
    }
    /**
     * Single poll of an in-flight async image job. Returns the same
     * shape `submitGenerate()` returned, with `data[]` populated once
     * `status` flips to `succeeded`. Caller decides cadence + bail-out;
     * the gateway's per-poll `current_time` / `created_at` together
     * give a server-truth elapsed reading regardless of client clock skew.
     */
    async getAsyncStatus(id, init) {
        this.events.emit("job:poll", { id, capability: "image_generation" });
        return this.transport.getJSON(`/v1/async/images/generations/${encodeURIComponent(id)}`, init);
    }
    /** Submit-only `editAsync()`: returns the job at once; finish it with
     *  `waitEdit(id)` or poll `getAsyncEditStatus(id)`. */
    async submitEdit(model, params, init) {
        const form = buildEditForm(model, params);
        return wrapEvents(this.events, { model, capability: "image_edit" }, () => this.transport.postMultipart("/v1/async/images/edits", form, init));
    }
    /**
     * Waits for a generation job started earlier (`submitGenerate()`, or a
     * `generateAsync()` whose wait was cut short: its error carries `jobId`)
     * and resolves to the same `ImageResponse`. `signal`, `pollIntervalMs`
     * and `onProgress` as in `generateAsync()`.
     */
    async waitGenerate(id, init) {
        const status = (jid) => this.getAsyncStatus(jid, { signal: init?.signal });
        return this.runAsync(() => pollWithRetry(id, () => status(id), init?.signal), status, "image generation failed", init);
    }
    /** `waitGenerate()` for an edit job (`submitEdit()` / `editAsync()`). */
    async waitEdit(id, init) {
        const status = (jid) => this.getAsyncEditStatus(jid, { signal: init?.signal });
        return this.runAsync(() => pollWithRetry(id, () => status(id), init?.signal), status, "image edit failed", init);
    }
    /** Single poll of an async edit job (`editAsync`); same shape as `getAsyncStatus`. */
    async getAsyncEditStatus(id, init) {
        this.events.emit("job:poll", { id, capability: "image_edit" });
        return this.transport.getJSON(`/v1/async/images/edits/${encodeURIComponent(id)}`, init);
    }
    /**
     * Edit an image (inpaint / outpaint / variations) via multipart upload.
     * Provider-dependent — only available on `gpt-image-1` and similar.
     */
    async edit(model, params, init) {
        const form = buildEditForm(model, params);
        return wrapEvents(this.events, { model, capability: "image_edit" }, () => this.transport.postMultipart("/v1/images/edits", form, init), (r) => ({ costUSD: r.usage?.total_cost }));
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
function buildEditForm(model, params) {
    const form = new FormData();
    form.set("model", model);
    form.set("prompt", typeof params.prompt === "string" ? params.prompt : JSON.stringify(params.prompt));
    if (params.size)
        form.set("size", params.size);
    if (params.n !== undefined)
        form.set("n", String(params.n));
    if (params.user)
        form.set("user", params.user);
    form.set("image", toBlob(params.image), params.image.filename);
    if (params.mask)
        form.set("mask", toBlob(params.mask), params.mask.filename);
    return form;
}
/** Internal: coerce ImageFileInput to a Blob the multipart layer accepts. */
function toBlob(input) {
    const ct = input.contentType ?? guessMime(input.filename);
    if (input.data instanceof Blob) {
        return input.data.type === ct ? input.data : new Blob([input.data], { type: ct });
    }
    if (typeof input.data === "string") {
        return new Blob([input.data], { type: ct });
    }
    // ArrayBuffer | Uint8Array — wrap in Blob. Cast widens TS's strict
    // Uint8Array<ArrayBuffer> back to BlobPart (it's accepted at runtime).
    return new Blob([input.data], { type: ct });
}
function guessMime(filename) {
    const ext = filename.toLowerCase().split(".").pop() ?? "";
    switch (ext) {
        case "png":
            return "image/png";
        case "jpg":
        case "jpeg":
            return "image/jpeg";
        case "webp":
            return "image/webp";
        case "gif":
            return "image/gif";
        default:
            return "application/octet-stream";
    }
}
//# sourceMappingURL=image.js.map