import type { Transport } from "./transport.js";
import { pollWithRetry } from "./poll.js";
import type { Quote } from "./quote.js";
import type { PromptInput } from "./chat.js";
import type { Usage } from "./types.js";
import type { SDKEvents } from "./events.js";
import { wrapEvents } from "./event-wrap.js";
import { decodeMediaUrl } from "./media.js";

/* ------------------------------------------------------------------ */
/* TTS                                                                 */
/* ------------------------------------------------------------------ */
/*                                                                     */
/* Voice metadata (id / name / gender / preview_url / supported        */
/* emotions) is no longer fetched through a dedicated endpoint —       */
/* every text_to_speech row on /v1/models carries its full catalog     */
/* under `options.voices` and `options.supported_emotions`. Use        */
/* `client.models.get(name)` (or the entry from `client.models.list`)  */
/* and read those fields off `model.options`.                          */
/* ------------------------------------------------------------------ */

export interface SpeechParams {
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

export interface SpeechResponse {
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
export interface SpeechJob {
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
export interface AudioWaitInit {
  /** Stops the wait (the job itself keeps running). */
  signal?: AbortSignal;
  /** Between polls; default 3000 ms (the first poll comes after 2 s). */
  pollIntervalMs?: number;
}

const LINK_TYPES: Record<string, string> = {
  mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg", opus: "audio/ogg", flac: "audio/flac",
  aac: "audio/aac", m4a: "audio/mp4", pcm: "audio/pcm", webm: "audio/webm",
};

/** Turns the gateway's `audio_url` into a SpeechResponse. A data: URI or
 *  an http(s) URL is decoded into bytes. Anything else is a link the
 *  platform handed over in place of the bytes (a server function gets
 *  media that way): the result carries it as `url`, with no bytes. */
async function speechResult(
  audioURL: string,
  usage: Usage,
  metadata?: Record<string, unknown>,
): Promise<SpeechResponse> {
  const meta = metadata && typeof metadata === "object" ? { metadata } : {};
  if (/^(data:|https?:\/\/)/i.test(audioURL)) {
    const { bytes, contentType } = await decodeMediaUrl(audioURL);
    return { data: bytes, contentType, usage, ...meta };
  }
  const ext = (/\.([a-z0-9]+)$/i.exec(audioURL)?.[1] ?? "").toLowerCase();
  const res = { contentType: LINK_TYPES[ext] ?? "", usage, url: audioURL, ...meta } as SpeechResponse;
  Object.defineProperty(res, "data", {
    enumerable: false,
    get() {
      throw new Error(
        "runapps: this speech result is a link (result.url), not bytes. Keep it with files.putFromURL(path, result.url), return fetch(result.url), or read it with (await fetch(result.url)).arrayBuffer()",
      );
    },
  });
  return res;
}

/* ------------------------------------------------------------------ */
/* STT                                                                 */
/* ------------------------------------------------------------------ */

/** Same shape as image.ImageFileInput — kept independent so callers can import either. */
export interface AudioFileInput {
  data: Blob | ArrayBuffer | Uint8Array | string;
  filename: string;
  contentType?: string;
}

export interface TranscribeParams {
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
export interface TranscribeJob {
  id: string;
  status: "queued" | "running" | "succeeded" | "failed" | (string & {});
  text?: string;
  usage?: Usage;
  error?: string;
  [key: string]: unknown;
}

export interface TranscribeResponse {
  text: string;
  usage: Usage;
  /** Raw upstream payload — segment timings, etc., when present. */
  raw?: Record<string, unknown>;
}

/* ------------------------------------------------------------------ */
/* Service                                                             */
/* ------------------------------------------------------------------ */

export class AudioService {
  constructor(
    private readonly transport: Transport,
    private readonly events: SDKEvents,
  ) {}

  // (Removed: listVoices — fetch voice metadata via client.models.get /
  //  client.models.list and read model.options.voices /
  //  model.options.supported_emotions.)

  /** What `speech(model, params)` (or `speechAsync`) would cost, without running it. */
  async quoteSpeech(
    model: string,
    params: SpeechParams,
    init?: { signal?: AbortSignal },
  ): Promise<Quote> {
    const r = await this.transport.postJSON<{ quote: Quote }>(
      "/v1/quote/audio/speech",
      buildSpeechBody(model, params),
      init,
    );
    return r.quote;
  }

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
  async speech(
    model: string,
    params: SpeechParams,
    init?: { signal?: AbortSignal },
  ): Promise<SpeechResponse> {
    return wrapEvents(
      this.events,
      { model, capability: "text_to_speech" },
      async () => {
        // Wire shape: {audio_url: "data:<mime>;base64,...", usage: ...}.
        const raw = await this.transport.postJSON<{
          audio_url: string;
          usage: Usage;
          metadata?: Record<string, unknown>;
        }>(
          "/v1/audio/speech",
          buildSpeechBody(model, params),
          init,
        );
        return speechResult(raw.audio_url, raw.usage, raw.metadata);
      },
      (r) => ({ costUSD: r.usage?.total_cost }),
    );
  }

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
  async speechAsync(
    model: string,
    params: SpeechParams,
    init?: AudioWaitInit,
  ): Promise<SpeechResponse> {
    return wrapEvents(
      this.events,
      { model, capability: "text_to_speech" },
      async () => {
        const job = await this.postSpeechJob(model, params, init);
        return this.pollSpeech(job.id, init, job);
      },
      (r) => ({ costUSD: r.usage?.total_cost }),
    );
  }

  /**
   * Submit-only `speechAsync()`: starts the job and returns it
   * (`{ id, status }`) without waiting. Keep the `id` (localStorage, your
   * own files) and finish with `waitSpeech(id)`, or poll it yourself with
   * `getSpeechStatus(id)`. The job runs and is billed whether or not
   * anyone waits for it.
   */
  async submitSpeech(
    model: string,
    params: SpeechParams,
    init?: { signal?: AbortSignal },
  ): Promise<SpeechJob> {
    return wrapEvents(
      this.events,
      { model, capability: "text_to_speech" },
      () => this.postSpeechJob(model, params, init),
    );
  }

  /** One poll of a speech job. `audio_url` (and `metadata`) are there once
   *  `status` is `succeeded`; `waitSpeech()` decodes them for you. */
  async getSpeechStatus(
    id: string,
    init?: { signal?: AbortSignal },
  ): Promise<SpeechJob> {
    this.events.emit("job:poll", { id, capability: "text_to_speech" });
    return this.transport.getJSON<SpeechJob>(
      `/v1/async/audio/speech/${encodeURIComponent(id)}`,
      init,
    );
  }

  /**
   * Waits for a speech job started earlier (`submitSpeech()`, or one whose
   * wait was cut short) and resolves to the same `SpeechResponse` as
   * `speechAsync()`. Throws the job's error if it failed; a poll that
   * gives up on the network throws an error carrying `jobId`.
   */
  async waitSpeech(id: string, init?: AudioWaitInit): Promise<SpeechResponse> {
    return this.pollSpeech(id, init);
  }

  private async postSpeechJob(
    model: string,
    params: SpeechParams,
    init?: { signal?: AbortSignal },
  ): Promise<SpeechJob> {
    const job = await this.transport.postJSON<SpeechJob>(
      "/v1/async/audio/speech",
      buildSpeechBody(model, params),
      init?.signal ? { signal: init.signal } : undefined,
    );
    if (!job || !job.id) throw new Error("runapps: speech submit response missing job id");
    return job;
  }

  /** Polls until the job ends; `job`, when given, is its last known state
   *  (the submit's answer), so the first poll waits a moment. */
  private async pollSpeech(id: string, init?: AudioWaitInit, job?: SpeechJob): Promise<SpeechResponse> {
    const signal = init?.signal;
    const interval = init?.pollIntervalMs ?? 3000;
    let wait = Math.min(2000, interval); // a short clip is often done in 2-5 s
    for (;;) {
      if (job?.status === "succeeded") {
        if (!job.audio_url) throw new Error("runapps: speech job succeeded but no audio_url returned");
        return speechResult(job.audio_url, job.usage ?? { total_cost: 0 }, job.metadata);
      }
      if (job?.status === "failed") throw new Error(job.error || "runapps: speech job failed");
      if (job) {
        await sleep(wait, signal);
        wait = interval;
      }
      job = await pollWithRetry(id, () => this.getSpeechStatus(id, { signal }), signal);
    }
  }

  /** Transcribe audio to text via multipart upload. */
  async transcribe(
    model: string,
    params: TranscribeParams,
    init?: { signal?: AbortSignal },
  ): Promise<TranscribeResponse> {
    const form = buildTranscribeForm(model, params);
    return wrapEvents(
      this.events,
      { model, capability: "speech_to_text" },
      () =>
        this.transport.postMultipart<TranscribeResponse>(
          "/v1/audio/transcriptions",
          form,
          init,
        ),
      (r) => ({ costUSD: r.usage?.total_cost }),
    );
  }

  /**
   * Async equivalent of `transcribe()`: submits the upload (or `url`),
   * polls the job to its end and returns the same `TranscribeResponse`.
   * Use it for long audio (lectures, podcasts) that may take minutes.
   * Waits as long as the job runs; `signal` stops the wait, not the job.
   * To keep a job across a page reload, use `submitTranscribe()` and
   * `waitTranscribe(id)`.
   */
  async transcribeAsync(
    model: string,
    params: TranscribeParams,
    init?: AudioWaitInit,
  ): Promise<TranscribeResponse> {
    return wrapEvents(
      this.events,
      { model, capability: "speech_to_text" },
      async () => {
        const job = await this.postTranscribeJob(model, params, init);
        return this.pollTranscribe(job.id, init, job);
      },
      (r) => ({ costUSD: r.usage?.total_cost }),
    );
  }

  /** Submit-only `transcribeAsync()`: returns the job (`{ id, status }`)
   *  at once; finish with `waitTranscribe(id)` or poll `getTranscribeStatus(id)`. */
  async submitTranscribe(
    model: string,
    params: TranscribeParams,
    init?: { signal?: AbortSignal },
  ): Promise<TranscribeJob> {
    return wrapEvents(
      this.events,
      { model, capability: "speech_to_text" },
      () => this.postTranscribeJob(model, params, init),
    );
  }

  /** One poll of a transcription job; `text` and the model's own fields
   *  (segments, words, …) are there once `status` is `succeeded`. */
  async getTranscribeStatus(
    id: string,
    init?: { signal?: AbortSignal },
  ): Promise<TranscribeJob> {
    this.events.emit("job:poll", { id, capability: "speech_to_text" });
    return this.transport.getJSON<TranscribeJob>(
      `/v1/async/audio/transcriptions/${encodeURIComponent(id)}`,
      init,
    );
  }

  /** Waits for a transcription job started earlier and resolves to the
   *  same `TranscribeResponse` as `transcribeAsync()`. */
  async waitTranscribe(id: string, init?: AudioWaitInit): Promise<TranscribeResponse> {
    return this.pollTranscribe(id, init);
  }

  private async postTranscribeJob(
    model: string,
    params: TranscribeParams,
    init?: { signal?: AbortSignal },
  ): Promise<TranscribeJob> {
    const job = await this.transport.postMultipart<TranscribeJob>(
      "/v1/async/audio/transcriptions",
      buildTranscribeForm(model, params),
      init?.signal ? { signal: init.signal } : undefined,
    );
    if (!job || !job.id) throw new Error("runapps: transcribe submit response missing job id");
    return job;
  }

  private async pollTranscribe(id: string, init?: AudioWaitInit, job?: TranscribeJob): Promise<TranscribeResponse> {
    const signal = init?.signal;
    const interval = init?.pollIntervalMs ?? 3000;
    let wait = Math.min(2000, interval);
    for (;;) {
      if (job?.status === "succeeded") return assembleTranscribeResponse(job);
      if (job?.status === "failed") throw new Error((job.error as string) || "runapps: transcribe job failed");
      if (job) {
        await sleep(wait, signal);
        wait = interval;
      }
      job = await pollWithRetry(id, () => this.getTranscribeStatus(id, { signal }), signal);
    }
  }
}


/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

/**
 * Pulls canonical text + usage out of a succeeded transcribe-status
 * payload, leaves the rest under .raw — matches the sync response
 * shape produced by `transcribe()`.
 */
function assembleTranscribeResponse(payload: Record<string, unknown>): TranscribeResponse {
  const out: TranscribeResponse = {
    text: (payload.text as string) ?? "",
    usage: (payload.usage as Usage) ?? { total_cost: 0 },
  };
  const raw: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(payload)) {
    if (k === "text" || k === "usage" || k === "id" || k === "status") continue;
    raw[k] = v;
  }
  if (Object.keys(raw).length > 0) {
    out.raw = raw;
  }
  return out;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("aborted", "AbortError"));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException("aborted", "AbortError"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * buildSpeechBody assembles the wire body for /v1/audio/speech (and
 * its async sibling): `{model, ...canonical, ...extra}` flattened at
 * the top level. The gateway's extractSpeechExtra peels non-canonical
 * keys back into req.Extra, so the round-trip is symmetric. Canonical
 * fields always win over `extra` keys of the same name — never let
 * Extra silently override a typed field.
 */
function buildSpeechBody(model: string, params: SpeechParams): Record<string, unknown> {
  const { extra, ...canonical } = params;
  const body: Record<string, unknown> = { model, ...canonical };
  if (extra) {
    for (const [k, v] of Object.entries(extra)) {
      if (k in body) continue;
      body[k] = v;
    }
  }
  return body;
}

function buildTranscribeForm(model: string, params: TranscribeParams): FormData {
  const form = new FormData();
  form.set("model", model);
  if (params.language) form.set("language", params.language);
  if (params.prompt) form.set("prompt", typeof params.prompt === "string" ? params.prompt : JSON.stringify(params.prompt));
  if (params.response_format) form.set("response_format", params.response_format);
  if (params.timestamp_granularities) {
    for (const g of params.timestamp_granularities) {
      form.append("timestamp_granularities[]", g);
    }
  }
  if (params.user) form.set("user", params.user);

  if (!params.file) {
    if (!params.url) throw new Error("runapps: transcribe needs `file` or `url`");
    form.set("url", params.url);
    return form;
  }
  const ct = params.file.contentType ?? guessAudioMime(params.file.filename);
  const blob =
    params.file.data instanceof Blob
      ? params.file.data
      : new Blob([params.file.data as BlobPart], { type: ct });
  form.set("file", blob, params.file.filename);
  return form;
}

function guessAudioMime(filename: string): string {
  const ext = filename.toLowerCase().split(".").pop() ?? "";
  switch (ext) {
    case "mp3":
      return "audio/mpeg";
    case "wav":
      return "audio/wav";
    case "m4a":
      return "audio/mp4";
    case "flac":
      return "audio/flac";
    case "ogg":
      return "audio/ogg";
    case "webm":
      return "audio/webm";
    default:
      return "application/octet-stream";
  }
}

// (base64ToBytes was here — promoted to media.ts as part of
// decodeMediaUrl. The audio path now goes through that single helper
// so image and audio decode through one implementation.)
