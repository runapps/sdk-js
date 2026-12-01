// Poll retries: a network blip, 5xx or 429 while polling an async job
// must not reject the call (the job keeps running and is billed); other
// 4xx and aborts stop at once; giving up carries the job id; the submit
// is never retried. Runs against the compiled dist/.
import { test } from "node:test";
import assert from "node:assert/strict";

import { RunJobs, APIError } from "../dist/index.js";
import { pollWithRetry } from "../dist/poll.js";

const fast = { delaysMs: [1, 2, 3], maxFailures: 5, maxFailingMs: 60_000, maxRetryAfterMs: 30_000 };
const api = (status, retryAfter) => new APIError(status, "upstream_error", "x", undefined, retryAfter);

test("pollWithRetry: retries network errors, 5xx and 429, then returns", async () => {
  const errs = [new TypeError("fetch failed"), api(502), api(503), api(429, 0)];
  let n = 0;
  const r = await pollWithRetry("j1", async () => { if (n < errs.length) throw errs[n++]; return "ok"; }, undefined, fast);
  assert.equal(r, "ok");
  assert.equal(n, 4);
});

test("pollWithRetry: other 4xx throw at once with jobId", async () => {
  for (const code of [400, 401, 404]) {
    let n = 0;
    await assert.rejects(
      pollWithRetry("j1", async () => { n++; throw api(code); }, undefined, fast),
      (e) => e instanceof APIError && e.statusCode === code && e.jobId === "j1",
    );
    assert.equal(n, 1);
  }
});

test("pollWithRetry: gives up after 5 failures in a row with the last error and jobId", async () => {
  let n = 0;
  await assert.rejects(
    pollWithRetry("job-9", async () => { n++; throw api(500 + n); }, undefined, fast),
    (e) => e.statusCode === 505 && e.jobId === "job-9",
  );
  assert.equal(n, 5);
});

test("pollWithRetry: gives up once failures last maxFailingMs", async () => {
  let n = 0;
  await assert.rejects(
    pollWithRetry("j1", async () => { n++; throw new TypeError("fetch failed"); }, undefined,
      { ...fast, delaysMs: [30], maxFailures: 100, maxFailingMs: 50 }),
    (e) => e instanceof TypeError && e.jobId === "j1",
  );
  assert.ok(n >= 2 && n <= 4, `polled ${n} times`);
});

test("pollWithRetry: a 429's retryAfter replaces the backoff", async () => {
  let n = 0;
  const t0 = Date.now();
  await pollWithRetry("j1", async () => { if (n++ === 0) throw api(429, 0); return 1; }, undefined,
    { ...fast, delaysMs: [5000] });
  assert.ok(Date.now() - t0 < 1000);
});

test("pollWithRetry: an abort stops the retry wait at once", async () => {
  const ac = new AbortController();
  const p = pollWithRetry("j1", async () => { throw api(502); }, ac.signal, { ...fast, delaysMs: [10_000] });
  setTimeout(() => ac.abort(), 20);
  const t0 = Date.now();
  await assert.rejects(p, (e) => e.name === "AbortError");
  assert.ok(Date.now() - t0 < 1000);
});

/** Replays `steps`: each is a JSON body (200), {http, body} or an Error to throw. */
function stepFetch(steps) {
  const calls = [];
  let i = 0;
  const fetch = async (url, init) => {
    calls.push({ url: String(url), method: init?.method ?? "GET" });
    const s = steps[Math.min(i++, steps.length - 1)];
    if (s instanceof Error) throw s;
    const status = s.http ?? 200;
    const body = s.http ? s.body : s;
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  };
  return { fetch, calls };
}

const done = { id: "j1", status: "succeeded", progress: 100, data: [{ url: "https://x/a.png" }], usage: { total_cost: 0.03 } };

test("generateAsync: a 502 and a network error mid-poll don't fail the job", async () => {
  const { fetch, calls } = stepFetch([
    { id: "j1", status: "queued", progress: 0 },
    { http: 502, body: { error: { message: "bad gateway", type: "upstream_error" } } },
    new TypeError("fetch failed"),
    done,
  ]);
  const client = new RunJobs({ apiKey: "gw-test", fetch });
  const r = await client.image.generateAsync("Qwen-Image 2.1", { prompt: "p" }, { pollIntervalMs: 1 });
  assert.equal(r.data.length, 1);
  assert.equal(calls.filter((c) => c.method === "POST").length, 1, "submit is never retried");
});

test("generateAsync: a failing submit is not retried", async () => {
  const { fetch, calls } = stepFetch([{ http: 502, body: { error: { message: "bad gateway" } } }, done]);
  const client = new RunJobs({ apiKey: "gw-test", fetch });
  await assert.rejects(client.image.generateAsync("Qwen-Image 2.1", { prompt: "p" }, { pollIntervalMs: 1 }),
    (e) => e instanceof APIError && e.statusCode === 502 && e.jobId === undefined);
  assert.equal(calls.length, 1);
});

test("video.wait: a 404 throws at once with the task id", async () => {
  const { fetch, calls } = stepFetch([{ http: 404, body: { error: { message: "task not found", type: "not_found" } } }]);
  const client = new RunJobs({ apiKey: "gw-test", fetch });
  await assert.rejects(client.video.wait("task-7", { pollIntervalMs: 1 }),
    (e) => e instanceof APIError && e.statusCode === 404 && e.jobId === "task-7");
  assert.equal(calls.length, 1);
});
