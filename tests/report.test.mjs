// "Report a problem" (client.report): what the page remembers for a
// report — its last uncaught errors and the SDK's last calls, never sent
// by themselves — and what a report the user sends carries.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { RunApps, ProblemRecorder, SDKEvents, SDK_VERSION, fitContext, withoutQueries } from "../dist/index.js";

/** A stand-in for `window`: listeners by type, and a way to fire them. */
function fakeWindow() {
  const listeners = new Map();
  return {
    addEventListener: (type, cb) => listeners.set(type, [...(listeners.get(type) ?? []), cb]),
    removeEventListener: (type, cb) => listeners.set(type, (listeners.get(type) ?? []).filter((l) => l !== cb)),
    fire: (type, ev) => {
      for (const cb of listeners.get(type) ?? []) cb(ev);
    },
    count: (type) => (listeners.get(type) ?? []).length,
  };
}

test("the SDK's version is its package's", () => {
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  assert.equal(SDK_VERSION, pkg.version);
});

test("the page's uncaught errors and rejections are remembered", () => {
  const rec = new ProblemRecorder();
  const win = fakeWindow();
  const stop = rec.watch(win);

  const err = new TypeError("x is not a function");
  win.fire("error", { message: "Uncaught TypeError: x is not a function", error: err, filename: "https://app.test/a.js", lineno: 3, colno: 9 });
  win.fire("unhandledrejection", { reason: new Error("save failed") });
  win.fire("unhandledrejection", { reason: "plain words" });
  win.fire("unhandledrejection", { reason: { code: 7 } });

  const { errors } = rec.snapshot();
  assert.deepEqual(errors.map((e) => [e.kind, e.message]), [
    ["error", "Uncaught TypeError: x is not a function"],
    ["rejection", "save failed"],
    ["rejection", "plain words"],
    ["rejection", '{"code":7}'],
  ]);
  assert.equal(errors[0].source, "https://app.test/a.js:3:9");
  assert.match(errors[0].stack, /TypeError/);

  stop();
  assert.equal(win.count("error"), 0);
  assert.equal(win.count("unhandledrejection"), 0);
});

test("noise is left out: a cancelled fetch, the layout notice, a resource that failed to load", () => {
  const rec = new ProblemRecorder();
  const win = fakeWindow();
  rec.watch(win);
  const aborted = new Error("The user aborted a request.");
  aborted.name = "AbortError";
  win.fire("unhandledrejection", { reason: aborted });
  win.fire("error", { message: "ResizeObserver loop completed with undelivered notifications." });
  win.fire("error", { target: {} }); // an <img> that 404s: an Event with no message
  assert.equal(rec.snapshot().errors.length, 0);
  assert.equal(rec.hasFreshError(), false);
});

test("addresses lose their query and fragment: they can hold what the user typed", () => {
  assert.equal(withoutQueries("at https://app.test/p/1?q=my+secret&t=12:30:19:77"), "at https://app.test/p/1:19:77");
  assert.equal(withoutQueries("at run (https://app.test/a.js?v=3:10:5)"), "at run (https://app.test/a.js:10:5)");
  assert.equal(withoutQueries("at https://app.test/#rrt=abcdef:4:2\n    at https://app.test/b.js:1:1"), "at https://app.test/:4:2\n    at https://app.test/b.js:1:1");
  assert.equal(withoutQueries("Failed to fetch https://api.test/v1/x?token=abc"), "Failed to fetch https://api.test/v1/x");
  assert.equal(withoutQueries("blob:https://app.test/1b2c?x=1 and file:///a/b.js?y#z"), "blob:https://app.test/1b2c and file:///a/b.js");
  // Nothing to take: left as it is.
  assert.equal(withoutQueries("x is not a function? at a.js:3:9"), "x is not a function? at a.js:3:9");
  assert.equal(withoutQueries("https://app.test/a.js:3:9"), "https://app.test/a.js:3:9");

  const rec = new ProblemRecorder();
  const win = fakeWindow();
  rec.watch(win);
  const err = new Error("load https://app.test/data?name=Ann failed");
  err.stack = "Error: load https://app.test/data?name=Ann failed\n    at https://app.test/p?secret=typed#frag:19:77";
  win.fire("error", { message: err.message, error: err, filename: "https://app.test/p?secret=typed", lineno: 19, colno: 77 });
  const events = new SDKEvents();
  rec.attach(events);
  events.emit("request:error", { id: "1", model: "m", capability: "chat", latencyMs: 1, error: new Error("GET https://gw.test/v1/x?key=abc → 500") });
  const sent = JSON.stringify(rec.context());
  assert.ok(!/secret|typed|Ann|frag|key=abc/.test(sent), sent);
  assert.match(sent, /https:\/\/app\.test\/p:19:77/);
});

test("the same error in a row is one entry with a count; twenty are kept", () => {
  const rec = new ProblemRecorder();
  for (let i = 0; i < 5; i++) rec.addError({ kind: "error", message: "boom" });
  assert.deepEqual(rec.snapshot().errors.map((e) => [e.message, e.count]), [["boom", 5]]);

  for (let i = 0; i < 30; i++) rec.addError({ kind: "error", message: `e${i}` });
  const { errors } = rec.snapshot();
  assert.equal(errors.length, 20);
  assert.equal(errors[0].message, "e10");
  assert.equal(errors[19].message, "e29");
});

test("long messages and stacks are cut", () => {
  const rec = new ProblemRecorder();
  rec.addError({ kind: "error", message: "m".repeat(2000), stack: "s".repeat(9000) });
  const [e] = rec.snapshot().errors;
  assert.ok(e.message.length <= 501);
  assert.ok(e.stack.length <= 1501);
});

test("an error is fresh until the report window opens, or five minutes pass", () => {
  const rec = new ProblemRecorder();
  let changes = 0;
  rec.onChange(() => changes++);
  assert.equal(rec.hasFreshError(), false);
  rec.addError({ kind: "error", message: "boom" });
  assert.equal(rec.hasFreshError(), true);
  assert.equal(rec.hasFreshError(Date.now() + 6 * 60_000), false);
  rec.markHandled();
  assert.equal(rec.hasFreshError(), false);
  assert.equal(changes, 2);
  // What was recorded stays for the report.
  assert.equal(rec.snapshot().errors.length, 1);
});

test("the SDK's calls are remembered with how they ended; file traffic mostly not", () => {
  const rec = new ProblemRecorder();
  const events = new SDKEvents();
  rec.attach(events);
  events.emit("request:end", { id: "1", model: "gpt-x", capability: "chat", latencyMs: 812.4 });
  events.emit("request:error", { id: "2", model: "seedance", capability: "video", latencyMs: 90, statusCode: 402, error: new Error("insufficient balance") });
  events.emit("request:end", { id: "3", model: "", capability: "files", latencyMs: 5 });
  events.emit("request:error", { id: "4", model: "", capability: "files", latencyMs: 5, statusCode: 404, error: new Error("not found") });
  events.emit("request:error", { id: "5", model: "", capability: "files", latencyMs: 5, statusCode: 500, error: new Error("upstream") });

  const { calls } = rec.snapshot();
  assert.deepEqual(calls.map((c) => [c.capability, c.ok, c.status, c.ms, c.error]), [
    ["chat", true, undefined, 812, undefined],
    ["video", false, 402, 90, "insufficient balance"],
    ["files", false, 500, 5, "upstream"],
  ]);
  // A failed call is not an uncaught error of the page: no offer to report.
  assert.equal(rec.hasFreshError(), false);
});

test("a context too big for the server loses its oldest errors, then stacks, then calls", () => {
  const big = {
    sdk: "x",
    open_s: 1,
    errors: Array.from({ length: 20 }, (_, i) => ({ at: "t", kind: "error", message: `e${i}`, stack: "s".repeat(1500) })),
    calls: Array.from({ length: 20 }, (_, i) => ({ at: "t", capability: "chat", model: `m${i}`, ok: true, ms: 1 })),
  };
  const size = (c) => Buffer.byteLength(JSON.stringify(c));

  const untouched = fitContext(big, 1_000_000);
  assert.equal(untouched.errors.length, 20);

  const some = fitContext(big, 12_000);
  assert.ok(size(some) <= 12_000);
  assert.equal(some.errors.at(-1).message, "e19"); // the newest stay
  assert.equal(some.calls.length, 20);

  const tiny = fitContext(big, 600);
  assert.ok(size(tiny) <= 600);
  assert.ok(tiny.errors.every((e) => e.stack === undefined));

  // The input is never changed.
  assert.equal(big.errors.length, 20);
  assert.equal(big.errors[0].stack.length, 1500);
});

function clientAnswering(status, body, options = {}) {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url: String(url), method: init.method, body: init.body, headers: init.headers });
    return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  };
  return { client: new RunApps({ apiKey: "rrt_test", baseURL: "https://gw.test", fetch, ...options }), calls };
}

test("send() posts the words, the build, the path, the record and the picture", async () => {
  const { client, calls } = clientAnswering(201, { id: "rep-1" }, { appVersion: "v949-4b043f1" });
  client.report.recorder.addError({ kind: "error", message: "boom", stack: "at a.js:1" });
  assert.equal(client.report.recorder.hasFreshError(), true);

  const shot = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: "image/png" });
  const res = await client.report.send({ message: "  the export hangs at 80%  ", screenshot: shot, page: "/project/abc" });
  assert.deepEqual(res, { id: "rep-1" });

  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, "POST");
  assert.equal(calls[0].url, "https://gw.test/v1/reports");
  const form = calls[0].body;
  assert.ok(form instanceof FormData);
  assert.equal(form.get("message"), "the export hangs at 80%");
  assert.equal(form.get("app_version"), "v949-4b043f1");
  assert.equal(form.get("page"), "/project/abc");
  const ctx = JSON.parse(form.get("context"));
  assert.equal(ctx.sdk, SDK_VERSION);
  assert.equal(ctx.errors[0].message, "boom");
  assert.ok(Array.isArray(ctx.calls));
  const file = form.get("screenshot");
  assert.equal(file.name, "screenshot.png");
  assert.equal(file.type, "image/png");
  assert.equal(file.size, 4);
  // multipart: the boundary is fetch's to set.
  const headers = new Headers(calls[0].headers);
  assert.equal(headers.get("content-type"), null);
  assert.equal(headers.get("authorization"), "Bearer rrt_test");

  // Sent: the badge stops offering.
  assert.equal(client.report.recorder.hasFreshError(), false);
});

test("send() without a picture sends none; without words it sends nothing", async () => {
  const { client, calls } = clientAnswering(201, { id: "rep-2" });
  await assert.rejects(client.report.send({ message: "   " }), /needs a message/);
  assert.equal(calls.length, 0);

  await client.report.send({ message: "it broke" });
  const form = calls[0].body;
  assert.equal(form.get("screenshot"), null);
  assert.equal(form.get("app_version"), "");
  assert.equal(form.get("page"), ""); // no location outside a browser
});

test("a refused report keeps the offer; the page's errors never send one by themselves", async () => {
  const { client, calls } = clientAnswering(429, { error: "too many reports", code: "rate_limited" });
  client.report.recorder.addError({ kind: "error", message: "boom" });
  // Recording alone calls nothing.
  assert.equal(calls.length, 0);
  await assert.rejects(client.report.send({ message: "again" }), (e) => e.statusCode === 429 && e.code === "rate_limited");
  assert.equal(client.report.recorder.hasFreshError(), true);
});

test("open() does nothing where there is no page", () => {
  const { client, calls } = clientAnswering(201, { id: "x" });
  client.report.open();
  assert.equal(calls.length, 0);
});
