import type { Transport } from "./transport.js";
import type { Quote } from "./quote.js";
import type { PromptInput } from "./chat.js";
import type { Usage } from "./types.js";
import type { SDKEvents } from "./events.js";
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
export declare class AudioService {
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
//# sourceMappingURL=audio.d.ts.map