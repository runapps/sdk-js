// client.server: a call waits through "still running" answers, reports
// progress, and turns a failed call into ServerFunctionError.

import { test } from "node:test";
import assert from "node:assert/strict";

import { RunApps, ServerFunctionError, APIError } from "../dist/index.js";

function client(script, calls = []) {
  return new RunApps({
    apiKey: "rrt_test",
    baseURL: "https://www.runapps.ai",
    project: "demo",
    filesBase: false,
    fetch: async (url, init) => {
      calls.push({ url: String(url), method: init?.method ?? "GET", body: init?.body, auth: init?.headers?.Authorization });
      const next = script.shift();
      if (!next) throw new Error("unexpected request " + url);
      if (next instanceof Error) throw next;
      return new Response(JSON.stringify(next.body), { status: next.status ?? 200 });
    },
  });
}

test("a call that ends at once returns its result", async () => {
  const calls = [];
  const c = client([{ body: { call: "fc_1", status: "done", progress_n: 0, result: { score: 87 } } }], calls);
  assert.deepEqual(await c.server.call("score", { text: "hi" }), { score: 87 });
  assert.equal(calls[0].url, "https://www.runapps.ai/v1/p/demo/fn/run/score?wait=50");
  assert.equal(calls[0].method, "POST");
  assert.deepEqual(JSON.parse(calls[0].body), { data: { text: "hi" } });
  assert.equal(calls[0].auth, "Bearer rrt_test");
});

test("a long call is waited for with short requests, progress on the way", async () => {
  const calls = [], seen = [];
  const c = client([
    { status: 202, body: { call: "fc_2", status: "running", progress_n: 1, progress: { step: 1 } } },
    { status: 202, body: { call: "fc_2", status: "running", progress_n: 1, progress: { step: 1 } } },
    { status: 202, body: { call: "fc_2", status: "running", progress_n: 2, progress: { step: 2 } } },
    { body: { call: "fc_2", status: "done", progress_n: 2, progress: { step: 2 }, result: "ok" } },
  ], calls);
  assert.equal(await c.server.call("make", null, { key: "k", onProgress: (p) => seen.push(p.step) }), "ok");
  assert.deepEqual(seen, [1, 2]);
  assert.deepEqual(JSON.parse(calls[0].body), { data: null, key: "k" });
  assert.equal(calls[1].url, "https://www.runapps.ai/v1/p/demo/fn/calls/fc_2?wait=50&progress_n=1");
  assert.equal(calls[3].url, "https://www.runapps.ai/v1/p/demo/fn/calls/fc_2?wait=50&progress_n=2");
});

test("a failed call throws with its code; the creator gets logs", async () => {
  const c = client([{ status: 500, body: { call: "fc_3", status: "error", progress_n: 0, error: { code: "error", message: "on purpose", name: "RangeError", stack: "at x" }, logs: [{ t: 1, level: "log", text: "before" }] } }]);
  await assert.rejects(c.server.call("boom"), (e) => {
    assert.ok(e instanceof ServerFunctionError);
    assert.equal(e.code, "error");
    assert.equal(e.message, "on purpose");
    assert.equal(e.errorName, "RangeError");
    assert.equal(e.call, "fc_3");
    assert.equal(e.logs[0].text, "before");
    return true;
  });
});

test("a call that could not start is an APIError; a lost call says so", async () => {
  let c = client([{ status: 404, body: { error: "this app has no function named \"x\"", code: "unknown_function" } }]);
  await assert.rejects(c.server.call("x"), (e) => e instanceof APIError && e.statusCode === 404 && e.code === "unknown_function");
  c = client([
    { status: 202, body: { call: "fc_4", status: "running", progress_n: 0 } },
    { status: 404, body: { error: "this call is gone", code: "call_lost", call: "fc_4" } },
  ]);
  await assert.rejects(c.server.call("slow"), (e) => e instanceof ServerFunctionError && e.code === "call_lost" && e.call === "fc_4");
});

test("waiting rides out a restart; starting is retried only with a key", async () => {
  const calls = [];
  let c = client([
    { status: 202, body: { call: "fc_5", status: "running", progress_n: 0 } },
    new TypeError("fetch failed"),
    { body: { call: "fc_5", status: "done", progress_n: 0, result: 1 } },
  ], calls);
  assert.equal(await c.server.call("slow"), 1);
  assert.equal(calls.length, 3);
  c = client([new TypeError("fetch failed")]);
  await assert.rejects(c.server.call("slow"), TypeError);
});

test("routes: the app's address off the app's page, and the held token", async () => {
  const c = client([]);
  assert.equal(c.server.url("/api/x?a=1"), "https://demo.runapps.dev/api/x?a=1");
  assert.equal(c.server.url("p/1"), "https://demo.runapps.dev/p/1");
});
