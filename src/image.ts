import type { Transport } from "./transport.js";
import { pollWithRetry } from "./poll.js";
import type { Quote } from "./quote.js";
import type { PromptInput } from "./chat.js";
import type { Usage } from "./types.js";
import type { SDKEvents } from "./events.js";
import { wrapEvents } from "./event-wrap.js";

/**
 * Image generation request.
 *
 * Sizing: prefer the 2-axis `resolution` + `aspect_ratio` controls —
 * the gateway translates them into a concrete WxH from the target
 * model's declared size enum. `size` is the legacy explicit override;
 * when set, it wins over `(resolution, aspect_ratio)`. When none of
 * the three is set, the gateway / upstream applies its own default.
 */
export interface ImageGenerateParams {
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
export interface ImageResult {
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

export interface ImageUsage extends Usage {
  generated_images?: number;
  output_tokens?: number;
  total_tokens?: number;
  /** Tool name → invocation count (e.g. Seedream 5.0 lite web_search). */
  tool_usage?: Record<string, number>;
}

export interface ImageResponse {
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
export interface AsyncImageJob {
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
export interface AsyncImageProgress {
  /** Whole percent 0-100; 0 = unknown. See `AsyncImageJob.progress`. */
  progress: number;
  eta_s?: number;
  stage?: string;
}

/** Options of `generateAsync()` and `editAsync()`. */
export interface AsyncImageInit {
  signal?: AbortSignal;
  /** Between polls; default 2000 ms. */
  pollIntervalMs?: number;
  onProgress?: (p: AsyncImageProgress) => void;
}

/** Minimal interface for an image / mask file passed to `edit()`. */
export interface ImageFileInput {
  /** File contents — Blob, ArrayBuffer, Uint8Array, or string. */
  data: Blob | ArrayBuffer | Uint8Array | string;
  /** File name including extension (sent in the multipart field). */
  filename: string;
  /** Optional MIME type — inferred from the extension when omitted. */
  contentType?: string;
}

export interface ImageEditParams {
  image: ImageFileInput;
  mask?: ImageFileInput;
  /** The prompt text, a private prompt `{ id, vars }`, or a list. */
  prompt: string | PromptInput;
  size?: string;
  n?: number;
  user?: string;
}

/* ------------------------------------------------------------------ */

export class ImageService {
  constructor(
    private readonly transport: Transport,
    private readonly events: SDKEvents,
  ) {}

  /** What `generate(model, params)` (or `generateAsync`) would cost, without running it. */
  async quote(
    model: string,
    params: ImageGenerateParams,
    init?: { signal?: AbortSignal },
  ): Promise<Quote> {
    const r = await this.transport.postJSON<{ quote: Quote }>(
      "/v1/quote/images/generations",
      { model, ...params },
      init,
    );
    return r.quote;
  }

  /**
   * Generate images from a text prompt via the synchronous endpoint.
   * For long-running requests (large Seedream batches, slow upstreams)
   * use `generateAsync()` to avoid 100-second origin timeouts.
   */
  async generate(
    model: string,
    params: ImageGenerateParams,
    init?: { signal?: AbortSignal },
  ): Promise<ImageResponse> {
    return wrapEvents(
      this.events,
      { model, capability: "image_generation" },
      () =>
        this.transport.postJSON<ImageResponse>(
          "/v1/images/generations",
          { model, ...params },
          init,
        ),
      (r) => ({ costUSD: r.usage?.total_cost }),
    );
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
  async generateAsync(
    model: string,
    params: ImageGenerateParams,
    init?: AsyncImageInit,
  ): Promise<ImageResponse> {
    return wrapEvents(
      this.events,
      { model, capability: "image_generation" },
      () =>
        this.runAsync(
          () =>
            this.transport.postJSON<AsyncImageJob>(
              "/v1/async/images/generations",
              { model, ...params },
              { signal: init?.signal },
            ),
          (id) => this.getAsyncStatus(id, { signal: init?.signal }),
          "image generation failed",
          init,
        ),
      (r) => ({ costUSD: r.usage?.total_cost }),
    );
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
  async editAsync(
    model: string,
    params: ImageEditParams,
    init?: AsyncImageInit,
  ): Promise<ImageResponse> {
    const form = buildEditForm(model, params);
    return wrapEvents(
      this.events,
      { model, capability: "image_edit" },
      () =>
        this.runAsync(
          () =>
            this.transport.postMultipart<AsyncImageJob>(
              "/v1/async/images/edits",
              form,
              { signal: init?.signal },
            ),
          (id) => this.getAsyncEditStatus(id, { signal: init?.signal }),
          "image edit failed",
          init,
        ),
      (r) => ({ costUSD: r.usage?.total_cost }),
    );
  }

  /** submit, then poll until the job ends; see generateAsync. */
  private async runAsync(
    submit: () => Promise<AsyncImageJob>,
    status: (id: string) => Promise<AsyncImageJob>,
    failure: string,
    init?: AsyncImageInit,
  ): Promise<ImageResponse> {
    const interval = init?.pollIntervalMs ?? 2000;
    const signal = init?.signal;
    const onProgress = init?.onProgress;
    let last = "";
    const report = (j: AsyncImageJob) => {
      if (!onProgress || typeof j.progress !== "number") return;
      const p: AsyncImageProgress = { progress: j.progress };
      if (typeof j.eta_s === "number") p.eta_s = j.eta_s;
      if (typeof j.stage === "string" && j.stage) p.stage = j.stage;
      const key = JSON.stringify(p);
      if (key === last) return;
      last = key;
      try {
        onProgress(p);
      } catch {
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
    } satisfies ImageResponse;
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
  async submitGenerate(
    model: string,
    params: ImageGenerateParams,
    init?: { signal?: AbortSignal },
  ): Promise<AsyncImageJob> {
    return wrapEvents(
      this.events,
      { model, capability: "image_generation" },
      () =>
        this.transport.postJSON<AsyncImageJob>(
          "/v1/async/images/generations",
          { model, ...params },
          init,
        ),
    );
  }

  /**
   * Single poll of an in-flight async image job. Returns the same
   * shape `submitGenerate()` returned, with `data[]` populated once
   * `status` flips to `succeeded`. Caller decides cadence + bail-out;
   * the gateway's per-poll `current_time` / `created_at` together
   * give a server-truth elapsed reading regardless of client clock skew.
   */
  async getAsyncStatus(
    id: string,
    init?: { signal?: AbortSignal },
  ): Promise<AsyncImageJob> {
    this.events.emit("job:poll", { id, capability: "image_generation" });
    return this.transport.getJSON<AsyncImageJob>(
      `/v1/async/images/generations/${encodeURIComponent(id)}`,
      init,
    );
  }

  /** Submit-only `editAsync()`: returns the job at once; finish it with
   *  `waitEdit(id)` or poll `getAsyncEditStatus(id)`. */
  async submitEdit(
    model: string,
    params: ImageEditParams,
    init?: { signal?: AbortSignal },
  ): Promise<AsyncImageJob> {
    const form = buildEditForm(model, params);
    return wrapEvents(
      this.events,
      { model, capability: "image_edit" },
      () => this.transport.postMultipart<AsyncImageJob>("/v1/async/images/edits", form, init),
    );
  }

  /**
   * Waits for a generation job started earlier (`submitGenerate()`, or a
   * `generateAsync()` whose wait was cut short: its error carries `jobId`)
   * and resolves to the same `ImageResponse`. `signal`, `pollIntervalMs`
   * and `onProgress` as in `generateAsync()`.
   */
  async waitGenerate(id: string, init?: AsyncImageInit): Promise<ImageResponse> {
    const status = (jid: string) => this.getAsyncStatus(jid, { signal: init?.signal });
    return this.runAsync(() => pollWithRetry(id, () => status(id), init?.signal), status, "image generation failed", init);
  }

  /** `waitGenerate()` for an edit job (`submitEdit()` / `editAsync()`). */
  async waitEdit(id: string, init?: AsyncImageInit): Promise<ImageResponse> {
    const status = (jid: string) => this.getAsyncEditStatus(jid, { signal: init?.signal });
    return this.runAsync(() => pollWithRetry(id, () => status(id), init?.signal), status, "image edit failed", init);
  }

  /** Single poll of an async edit job (`editAsync`); same shape as `getAsyncStatus`. */
  async getAsyncEditStatus(
    id: string,
    init?: { signal?: AbortSignal },
  ): Promise<AsyncImageJob> {
    this.events.emit("job:poll", { id, capability: "image_edit" });
    return this.transport.getJSON<AsyncImageJob>(
      `/v1/async/images/edits/${encodeURIComponent(id)}`,
      init,
    );
  }

  /**
   * Edit an image (inpaint / outpaint / variations) via multipart upload.
   * Provider-dependent — only available on `gpt-image-1` and similar.
   */
  async edit(
    model: string,
    params: ImageEditParams,
    init?: { signal?: AbortSignal },
  ): Promise<ImageResponse> {
    const form = buildEditForm(model, params);
    return wrapEvents(
      this.events,
      { model, capability: "image_edit" },
      () =>
        this.transport.postMultipart<ImageResponse>(
          "/v1/images/edits",
          form,
          init,
        ),
      (r) => ({ costUSD: r.usage?.total_cost }),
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

function buildEditForm(model: string, params: ImageEditParams): FormData {
  const form = new FormData();
  form.set("model", model);
  form.set("prompt", typeof params.prompt === "string" ? params.prompt : JSON.stringify(params.prompt));
  if (params.size) form.set("size", params.size);
  if (params.n !== undefined) form.set("n", String(params.n));
  if (params.user) form.set("user", params.user);
  form.set("image", toBlob(params.image), params.image.filename);
  if (params.mask) form.set("mask", toBlob(params.mask), params.mask.filename);
  return form;
}

/** Internal: coerce ImageFileInput to a Blob the multipart layer accepts. */
function toBlob(input: ImageFileInput): Blob {
  const ct = input.contentType ?? guessMime(input.filename);
  if (input.data instanceof Blob) {
    return input.data.type === ct ? input.data : new Blob([input.data], { type: ct });
  }
  if (typeof input.data === "string") {
    return new Blob([input.data], { type: ct });
  }
  // ArrayBuffer | Uint8Array — wrap in Blob. Cast widens TS's strict
  // Uint8Array<ArrayBuffer> back to BlobPart (it's accepted at runtime).
  return new Blob([input.data as BlobPart], { type: ct });
}

function guessMime(filename: string): string {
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
