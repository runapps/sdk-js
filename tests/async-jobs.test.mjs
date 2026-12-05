// Async jobs that outlive a page: submit, keep the id, wait later.
// Speech, transcription and image edits, against a fake gateway.
import { test } from "node:test";
import assert from "node:assert/strict";

import { RunApps } from "../dist/index.js";

const json = (v, status = 200) =>
  new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json" } });

// A gateway whose job `id` answers `states` in turn (the last repeats).
function gateway(routes) {
  const calls = [];
  const seen = new Map();
  const fetch = async (url, init = {}) => {
    const u = new URL(url);
    calls.push(`${init.method || "GET"} ${u.pathname}`);
    for (const [prefix, answer] of routes) {
      if (u.pathname === prefix || u.pathname.startsWith(prefix + "/")) {
        if (typeof answer === "function") return json(answer(init));
        const n = seen.get(prefix) ?? 0;
        seen.set(prefix, n + 1);
        return json(answer[Math.min(n, answer.length - 1)]);
      }
    }
    return json({ error: { message: "no route " + u.pathname } }, 404);
  };
  return { fetch, calls };
}

const client = (fetch) => new RunApps({ apiKey: "rk_test", baseURL: "https://gw.test", fetch });
const wav = "data:audio/wav;base64," + Buffer.from("RIFF0000").toString("base64");
const fast = { pollIntervalMs: 1 };

test("submitSpeech returns the job; waitSpeech finishes it later, metadata kept", async () => {
  const g = gateway([
    ["/v1/async/audio/speech", (init) => (init.method === "POST" ? { id: "s1", status: "queued" } : null)],
  ]);
  const c = client(g.fetch);
  const job = await c.audio.submitSpeech("Suno", { input: "la la" });
  assert.deepEqual(job, { id: "s1", status: "queued" });

  // "After a reload": a new client, only the id.
  const g2 = gateway([
    ["/v1/async/audio/speech/s1", [
      { id: "s1", status: "running" },
      { id: "s1", status: "succeeded", audio_url: wav, usage: { total_cost: 0.07 }, metadata: { takes: [{ id: "a" }] } },
    ]],
  ]);
  const polls = [];
  const c2 = client(g2.fetch);
  c2.events.on("job:poll", (e) => polls.push(e));
  const r = await c2.audio.waitSpeech("s1", fast);
  assert.equal(r.contentType, "audio/wav");
  assert.equal(new TextDecoder().decode(r.data), "RIFF0000");
  assert.equal(r.usage.total_cost, 0.07);
  assert.deepEqual(r.metadata, { takes: [{ id: "a" }] });
  assert.equal(g2.calls.length, 2, "polled at once, no wait before the first poll");
  assert.deepEqual(polls[0], { id: "s1", capability: "text_to_speech" });
});

test("speechAsync = submit + wait; a failed job throws its error", async () => {
  const g = gateway([
    ["/v1/async/audio/speech/s2", [{ id: "s2", status: "failed", error: "voice not found" }]],
    ["/v1/async/audio/speech", [{ id: "s2", status: "queued" }]],
  ]);
  await assert.rejects(client(g.fetch).audio.speechAsync("TTS", { input: "x" }, fast), /voice not found/);
  assert.deepEqual(g.calls, ["POST /v1/async/audio/speech", "GET /v1/async/audio/speech/s2"]);
});

test("sync speech passes metadata through too", async () => {
  const g = gateway([["/v1/audio/speech", [{ audio_url: wav, usage: { total_cost: 0 }, metadata: { k: 1 } }]]]);
  const r = await client(g.fetch).audio.speech("TTS", { input: "x" });
  assert.deepEqual(r.metadata, { k: 1 });
});

test("submitTranscribe / getTranscribeStatus / waitTranscribe", async () => {
  const g = gateway([
    ["/v1/async/audio/transcriptions/t1", [
      { id: "t1", status: "running" },
      { id: "t1", status: "succeeded", text: "hello", usage: { total_cost: 0.01, seconds: 3 }, words: [{ w: "hello" }] },
    ]],
    ["/v1/async/audio/transcriptions", [{ id: "t1", status: "queued" }]],
  ]);
  const c = client(g.fetch);
  const job = await c.audio.submitTranscribe("Whisper", { url: "https://x.test/a.mp3" });
  assert.equal(job.id, "t1");
  const st = await c.audio.getTranscribeStatus("t1");
  assert.equal(st.status, "running");
  const r = await c.audio.waitTranscribe("t1", fast);
  assert.equal(r.text, "hello");
  assert.deepEqual(r.raw, { words: [{ w: "hello" }] });
});

test("transcribeAsync polls until the job ends, however many polls it takes", async () => {
  let n = 0;
  const g = gateway([
    ["/v1/async/audio/transcriptions/t9", () => (++n < 400 ? { id: "t9", status: "running" } : { id: "t9", status: "succeeded", text: "done" })],
    ["/v1/async/audio/transcriptions", [{ id: "t9", status: "queued" }]],
  ]);
  const r = await client(g.fetch).audio.transcribeAsync("Whisper", { url: "https://x.test/a.mp3" }, fast);
  assert.equal(r.text, "done");
});

test("an abort stops the wait", async () => {
  const g = gateway([["/v1/async/audio/speech/s3", [{ id: "s3", status: "running" }]]]);
  const ac = new AbortController();
  const p = client(g.fetch).audio.waitSpeech("s3", { signal: ac.signal, pollIntervalMs: 50 });
  setTimeout(() => ac.abort(), 20);
  await assert.rejects(p, (e) => e.name === "AbortError");
});

test("image: submitEdit, then waitEdit; waitGenerate resumes a generation", async () => {
  const g = gateway([
    ["/v1/async/images/edits/e1", [
      { id: "e1", status: "running", progress: 40 },
      { id: "e1", status: "succeeded", progress: 100, data: [{ url: "https://img.test/1.png" }], usage: { total_cost: 0.04 } },
    ]],
    ["/v1/async/images/edits", [{ id: "e1", status: "queued" }]],
    ["/v1/async/images/generations/g1", [
      { id: "g1", status: "succeeded", data: [{ url: "https://img.test/2.png" }], usage: { total_cost: 0.03 } },
    ]],
  ]);
  const c = client(g.fetch);
  const job = await c.image.submitEdit("GPT Image", {
    image: { data: new Uint8Array([1, 2]), filename: "a.png" },
    prompt: "make it blue",
  });
  assert.equal(job.id, "e1");
  const seen = [];
  const r = await c.image.waitEdit("e1", { ...fast, onProgress: (p) => seen.push(p.progress) });
  assert.equal(r.data[0].url, "https://img.test/1.png");
  assert.deepEqual(seen, [40, 100]);
  const r2 = await c.image.waitGenerate("g1", fast);
  assert.equal(r2.data[0].url, "https://img.test/2.png");
  assert.equal(g.calls.filter((x) => x.startsWith("GET /v1/async/images/generations")).length, 1);
});
