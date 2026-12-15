// video.frames: a few pictures in one request, more as a job, against a
// fake gateway.
import { test } from "node:test";
import assert from "node:assert/strict";

import { RunApps, APIError } from "../dist/index.js";

const json = (v, status = 200) =>
  new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json" } });

const video = { duration: 5, width: 1280, height: 720, fps: 24, codec: "h264", frames: 120 };
const shot = (at) => ({ at, url: `https://files.test/g/t/${at}.jpg`, width: 1280, height: 720, content_type: "image/jpeg" });

function gateway(answer) {
  const calls = [];
  const fetch = async (url, init = {}) => {
    const u = new URL(url);
    const body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({ method: init.method || "GET", path: u.pathname, body });
    return answer(u.pathname, init.method || "GET", body, calls.length);
  };
  return { fetch, calls };
}

const client = (fetch) => new RunApps({ apiKey: "rk_test", baseURL: "https://gw.test", fetch });

test("a few pictures are one request, options in the gateway's names", async () => {
  const g = gateway(() => json({ video, data: [shot(4.958)], expires_at: 1, usage: { frames: 1, total_cost: 0.0005 } }));
  const r = await client(g.fetch).video.frames("https://v.test/a.mp4", { at: ["last"], format: "webp", maxWidth: 640 });
  assert.equal(g.calls.length, 1);
  assert.deepEqual(g.calls[0], {
    method: "POST",
    path: "/v1/video/frames",
    body: { url: "https://v.test/a.mp4", at: ["last"], format: "webp", max_width: 640 },
  });
  assert.equal(r.data[0].at, 4.958);
  assert.equal(r.video.codec, "h264");
});

test("more than four pictures run as a job, polled with progress", async () => {
  const progress = [];
  const g = gateway((path, method) => {
    if (method === "POST") return json({ id: "rjframe_1", status: "queued" }, 202);
    const n = g.calls.filter((c) => c.method === "GET").length;
    if (n === 1) return json({ id: "rjframe_1", status: "running", progress: { done: 2, total: 6 } });
    if (n === 2) return json({ id: "rjframe_1", status: "running", progress: { done: 2, total: 6 } });
    return json({ id: "rjframe_1", status: "succeeded", video, data: [0, 1, 2, 3, 4, 5].map(shot), expires_at: 9, usage: { frames: 6, total_cost: 0.003 } });
  });
  const r = await client(g.fetch).video.frames("https://v.test/a.mp4", { count: 6, pollIntervalMs: 1, onProgress: (p) => progress.push(p) });
  assert.equal(g.calls[0].path, "/v1/async/video/frames");
  assert.equal(g.calls[1].path, "/v1/async/video/frames/rjframe_1");
  assert.equal(r.data.length, 6);
  assert.equal(r.usage.total_cost, 0.003);
  assert.deepEqual(progress, [{ done: 2, total: 6 }], "a repeated progress is told once");
});

test("a failed job throws an APIError with its code and job id", async () => {
  const g = gateway((path, method) =>
    method === "POST"
      ? json({ id: "rjframe_2", status: "queued" }, 202)
      : json({ id: "rjframe_2", status: "failed", code: "unsupported_video", error: "the video is H.265" }),
  );
  await assert.rejects(
    client(g.fetch).video.frames("https://v.test/a.mp4", { at: [1], async: true, pollIntervalMs: 1 }),
    (e) => e instanceof APIError && e.code === "unsupported_video" && e.statusCode === 422 && e.jobId === "rjframe_2",
  );
});

test("a job can be submitted and waited on later", async () => {
  const g = gateway((path, method) =>
    method === "POST"
      ? json({ id: "rjframe_3", status: "queued" }, 202)
      : json({ id: "rjframe_3", status: "succeeded", video, data: [shot(1)], expires_at: 9, usage: { frames: 1, total_cost: 0 } }),
  );
  const c = client(g.fetch);
  const job = await c.video.submitFrames("https://v.test/a.mp4", { at: ["50%"] });
  assert.equal(job.id, "rjframe_3");
  const r = await c.video.waitFrames("rjframe_3", { pollIntervalMs: 1 });
  assert.equal(r.data[0].at, 1);
});
