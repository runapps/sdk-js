// generateAsync's onProgress: called when progress / eta_s / stage
// change, never without a `progress` (gateways before 2026-12-01), and a
// throwing callback can't fail the job. Runs against the compiled dist/.
import { test } from "node:test";
import assert from "node:assert/strict";

import { RunJobs } from "../dist/index.js";

/** Replays `bodies` in order: the first answers the submit POST, the rest the polls. */
function jobFetch(bodies) {
  const calls = [];
  let i = 0;
  const fetch = async (url, init) => {
    calls.push({ url: String(url), method: init?.method ?? "GET" });
    const body = bodies[Math.min(i++, bodies.length - 1)];
    return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  return { fetch, calls };
}

const done = { id: "j1", status: "succeeded", progress: 100, data: [{ url: "https://x/a.png" }], usage: { total_cost: 0.03 }, created_at: 1 };

test("onProgress: fires on changes, final 100, skips repeats", async () => {
  const { fetch, calls } = jobFetch([
    { id: "j1", status: "queued", progress: 0, stage: "queued, position 1" },
    { id: "j1", status: "running", progress: 11, eta_s: 140, stage: "denoising, step 1 of 40" },
    { id: "j1", status: "running", progress: 11, eta_s: 140, stage: "denoising, step 1 of 40" },
    { id: "j1", status: "running", progress: 91, eta_s: 9, stage: "denoising, step 39 of 40" },
    done,
  ]);
  const client = new RunJobs({ apiKey: "gw-test", fetch });
  const seen = [];
  const r = await client.image.generateAsync("Qwen-Image 2.1", { prompt: "p" }, {
    pollIntervalMs: 1,
    onProgress: (p) => seen.push(p),
  });
  assert.deepEqual(seen, [
    { progress: 0, stage: "queued, position 1" },
    { progress: 11, eta_s: 140, stage: "denoising, step 1 of 40" },
    { progress: 91, eta_s: 9, stage: "denoising, step 39 of 40" },
    { progress: 100 },
  ]);
  assert.equal(r.data[0].url, "https://x/a.png");
  assert.equal(calls[0].method, "POST");
  assert.match(calls[1].url, /\/v1\/async\/images\/generations\/j1$/);
});

test("onProgress: never called by an older gateway without progress", async () => {
  const { fetch } = jobFetch([
    { id: "j1", status: "queued" },
    { id: "j1", status: "running" },
    { ...done, progress: undefined },
  ]);
  const client = new RunJobs({ apiKey: "gw-test", fetch });
  const seen = [];
  const r = await client.image.generateAsync("Seedream 5.0", { prompt: "p" }, { pollIntervalMs: 1, onProgress: (p) => seen.push(p) });
  assert.deepEqual(seen, []);
  assert.equal(r.data.length, 1);
});

test("onProgress: a throwing callback doesn't fail the job; old call shape still works", async () => {
  const bodies = [{ id: "j1", status: "running", progress: 40 }, done];
  const client = new RunJobs({ apiKey: "gw-test", fetch: jobFetch(bodies).fetch });
  const r = await client.image.generateAsync("Qwen-Image 2.1", { prompt: "p" }, {
    pollIntervalMs: 1,
    onProgress: () => { throw new Error("ui bug"); },
  });
  assert.equal(r.usage.total_cost, 0.03);

  const old = new RunJobs({ apiKey: "gw-test", fetch: jobFetch(bodies).fetch });
  const r2 = await old.image.generateAsync("Qwen-Image 2.1", { prompt: "p" }, { pollIntervalMs: 1 });
  assert.equal(r2.data.length, 1);
  const r3 = await new RunJobs({ apiKey: "gw-test", fetch: jobFetch([done]).fetch }).image.generateAsync("Qwen-Image 2.1", { prompt: "p" });
  assert.equal(r3.data.length, 1);
});
