import { pollWithRetry } from "./poll.js";
import { wrapEvents } from "./event-wrap.js";
import { decodeMediaUrl } from "./media.js";
const LINK_TYPES = {
    mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg", opus: "audio/ogg", flac: "audio/flac",
    aac: "audio/aac", m4a: "audio/mp4", pcm: "audio/pcm", webm: "audio/webm",
};
/** Turns the gateway's `audio_url` into a SpeechResponse. A data: URI or
 *  an http(s) URL is decoded into bytes. Anything else is a link the
 *  platform handed over in place of the bytes (a server function gets
 *  media that way): the result carries it as `url`, with no bytes. */
async function speechResult(audioURL, usage, metadata) {
    const meta = metadata && typeof metadata === "object" ? { metadata } : {};
    if (/^(data:|https?:\/\/)/i.test(audioURL)) {
        const { bytes, contentType } = await decodeMediaUrl(audioURL);
        return { data: bytes, contentType, usage, ...meta };
    }
    const ext = (/\.([a-z0-9]+)$/i.exec(audioURL)?.[1] ?? "").toLowerCase();
    const res = { contentType: LINK_TYPES[ext] ?? "", usage, url: audioURL, ...meta };
    Object.defineProperty(res, "data", {
        enumerable: false,
        get() {
            throw new Error("runapps: this speech result is a link (result.url), not bytes. Keep it with files.putFromURL(path, result.url), return fetch(result.url), or read it with (await fetch(result.url)).arrayBuffer()");
        },
    });
    return res;
}
/* ------------------------------------------------------------------ */
/* Service                                                             */
/* ------------------------------------------------------------------ */
export class AudioService {
    transport;
    events;
    constructor(transport, events) {
        this.transport = transport;
        this.events = events;
    }
    // (Removed: listVoices — fetch voice metadata via client.models.get /
    //  client.models.list and read model.options.voices /
    //  model.options.supported_emotions.)
    /** What `speech(model, params)` (or `speechAsync`) would cost, without running it. */
    async quoteSpeech(model, params, init) {
        const r = await this.transport.postJSON("/v1/quote/audio/speech", buildSpeechBody(model, params), init);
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
    async speech(model, params, init) {
        return wrapEvents(this.events, { model, capability: "text_to_speech" }, async () => {
            // Wire shape: {audio_url: "data:<mime>;base64,...", usage: ...}.
            const raw = await this.transport.postJSON("/v1/audio/speech", buildSpeechBody(model, params), init);
            return speechResult(raw.audio_url, raw.usage, raw.metadata);
        }, (r) => ({ costUSD: r.usage?.total_cost }));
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
    async speechAsync(model, params, init) {
        return wrapEvents(this.events, { model, capability: "text_to_speech" }, async () => {
            const job = await this.postSpeechJob(model, params, init);
            return this.pollSpeech(job.id, init, job);
        }, (r) => ({ costUSD: r.usage?.total_cost }));
    }
    /**
     * Submit-only `speechAsync()`: starts the job and returns it
     * (`{ id, status }`) without waiting. Keep the `id` (localStorage, your
     * own files) and finish with `waitSpeech(id)`, or poll it yourself with
     * `getSpeechStatus(id)`. The job runs and is billed whether or not
     * anyone waits for it.
     */
    async submitSpeech(model, params, init) {
        return wrapEvents(this.events, { model, capability: "text_to_speech" }, () => this.postSpeechJob(model, params, init));
    }
    /** One poll of a speech job. `audio_url` (and `metadata`) are there once
     *  `status` is `succeeded`; `waitSpeech()` decodes them for you. */
    async getSpeechStatus(id, init) {
        this.events.emit("job:poll", { id, capability: "text_to_speech" });
        return this.transport.getJSON(`/v1/async/audio/speech/${encodeURIComponent(id)}`, init);
    }
    /**
     * Waits for a speech job started earlier (`submitSpeech()`, or one whose
     * wait was cut short) and resolves to the same `SpeechResponse` as
     * `speechAsync()`. Throws the job's error if it failed; a poll that
     * gives up on the network throws an error carrying `jobId`.
     */
    async waitSpeech(id, init) {
        return this.pollSpeech(id, init);
    }
    async postSpeechJob(model, params, init) {
        const job = await this.transport.postJSON("/v1/async/audio/speech", buildSpeechBody(model, params), init?.signal ? { signal: init.signal } : undefined);
        if (!job || !job.id)
            throw new Error("runapps: speech submit response missing job id");
        return job;
    }
    /** Polls until the job ends; `job`, when given, is its last known state
     *  (the submit's answer), so the first poll waits a moment. */
    async pollSpeech(id, init, job) {
        const signal = init?.signal;
        const interval = init?.pollIntervalMs ?? 3000;
        let wait = Math.min(2000, interval); // a short clip is often done in 2-5 s
        for (;;) {
            if (job?.status === "succeeded") {
                if (!job.audio_url)
                    throw new Error("runapps: speech job succeeded but no audio_url returned");
                return speechResult(job.audio_url, job.usage ?? { total_cost: 0 }, job.metadata);
            }
            if (job?.status === "failed")
                throw new Error(job.error || "runapps: speech job failed");
            if (job) {
                await sleep(wait, signal);
                wait = interval;
            }
            job = await pollWithRetry(id, () => this.getSpeechStatus(id, { signal }), signal);
        }
    }
    /** Transcribe audio to text via multipart upload. */
    async transcribe(model, params, init) {
        const form = buildTranscribeForm(model, params);
        return wrapEvents(this.events, { model, capability: "speech_to_text" }, () => this.transport.postMultipart("/v1/audio/transcriptions", form, init), (r) => ({ costUSD: r.usage?.total_cost }));
    }
    /**
     * Async equivalent of `transcribe()`: submits the upload (or `url`),
     * polls the job to its end and returns the same `TranscribeResponse`.
     * Use it for long audio (lectures, podcasts) that may take minutes.
     * Waits as long as the job runs; `signal` stops the wait, not the job.
     * To keep a job across a page reload, use `submitTranscribe()` and
     * `waitTranscribe(id)`.
     */
    async transcribeAsync(model, params, init) {
        return wrapEvents(this.events, { model, capability: "speech_to_text" }, async () => {
            const job = await this.postTranscribeJob(model, params, init);
            return this.pollTranscribe(job.id, init, job);
        }, (r) => ({ costUSD: r.usage?.total_cost }));
    }
    /** Submit-only `transcribeAsync()`: returns the job (`{ id, status }`)
     *  at once; finish with `waitTranscribe(id)` or poll `getTranscribeStatus(id)`. */
    async submitTranscribe(model, params, init) {
        return wrapEvents(this.events, { model, capability: "speech_to_text" }, () => this.postTranscribeJob(model, params, init));
    }
    /** One poll of a transcription job; `text` and the model's own fields
     *  (segments, words, …) are there once `status` is `succeeded`. */
    async getTranscribeStatus(id, init) {
        this.events.emit("job:poll", { id, capability: "speech_to_text" });
        return this.transport.getJSON(`/v1/async/audio/transcriptions/${encodeURIComponent(id)}`, init);
    }
    /** Waits for a transcription job started earlier and resolves to the
     *  same `TranscribeResponse` as `transcribeAsync()`. */
    async waitTranscribe(id, init) {
        return this.pollTranscribe(id, init);
    }
    async postTranscribeJob(model, params, init) {
        const job = await this.transport.postMultipart("/v1/async/audio/transcriptions", buildTranscribeForm(model, params), init?.signal ? { signal: init.signal } : undefined);
        if (!job || !job.id)
            throw new Error("runapps: transcribe submit response missing job id");
        return job;
    }
    async pollTranscribe(id, init, job) {
        const signal = init?.signal;
        const interval = init?.pollIntervalMs ?? 3000;
        let wait = Math.min(2000, interval);
        for (;;) {
            if (job?.status === "succeeded")
                return assembleTranscribeResponse(job);
            if (job?.status === "failed")
                throw new Error(job.error || "runapps: transcribe job failed");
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
function assembleTranscribeResponse(payload) {
    const out = {
        text: payload.text ?? "",
        usage: payload.usage ?? { total_cost: 0 },
    };
    const raw = {};
    for (const [k, v] of Object.entries(payload)) {
        if (k === "text" || k === "usage" || k === "id" || k === "status")
            continue;
        raw[k] = v;
    }
    if (Object.keys(raw).length > 0) {
        out.raw = raw;
    }
    return out;
}
function sleep(ms, signal) {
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
function buildSpeechBody(model, params) {
    const { extra, ...canonical } = params;
    const body = { model, ...canonical };
    if (extra) {
        for (const [k, v] of Object.entries(extra)) {
            if (k in body)
                continue;
            body[k] = v;
        }
    }
    return body;
}
function buildTranscribeForm(model, params) {
    const form = new FormData();
    form.set("model", model);
    if (params.language)
        form.set("language", params.language);
    if (params.prompt)
        form.set("prompt", typeof params.prompt === "string" ? params.prompt : JSON.stringify(params.prompt));
    if (params.response_format)
        form.set("response_format", params.response_format);
    if (params.timestamp_granularities) {
        for (const g of params.timestamp_granularities) {
            form.append("timestamp_granularities[]", g);
        }
    }
    if (params.user)
        form.set("user", params.user);
    if (!params.file) {
        if (!params.url)
            throw new Error("runapps: transcribe needs `file` or `url`");
        form.set("url", params.url);
        return form;
    }
    const ct = params.file.contentType ?? guessAudioMime(params.file.filename);
    const blob = params.file.data instanceof Blob
        ? params.file.data
        : new Blob([params.file.data], { type: ct });
    form.set("file", blob, params.file.filename);
    return form;
}
function guessAudioMime(filename) {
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
//# sourceMappingURL=audio.js.map