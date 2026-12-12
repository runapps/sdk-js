// client.server.create / get / list and the run object: the routes they
// ask, a subscription that waits for events and ends with the run, and
// what is asked again while the platform is away.

import { test } from "node:test";
import assert from "node:assert/strict";

import { RunApps, ServerRun, APIError } from "../dist/index.js";

function client(script, calls = []) {
  return new RunApps({
    apiKey: "rrt_test",
    baseURL: "https://www.runapps.ai",
    filesBase: false,
    fetch: async (url, init) => {
      calls.push({ url: String(url), method: init?.method ?? "GET", body: init?.body ? JSON.parse(init.body) : undefined });
      const next = script.shift();
      if (!next) throw new Error("unexpected request " + url);
      if (next instanceof Error) throw next;
      return new Response(JSON.stringify(next.body), { status: next.status ?? 200 });
    },
  });
}

const state = (over = {}) => ({ id: "render:p1", run: "wr_1", name: "render", status: "running", created: "2026-12-12T10:00:00Z", cost: 0, maxCost: 5, retryable: false, ...over });

test("create sends the function, id, params and limit, and returns the run", async () => {
  const calls = [];
  const c = client([{ status: 201, body: state() }, { body: state({ status: "waiting", waiting: [{ step: "approve", type: "approve" }] }) }], calls);
  const run = await c.server.create("render", { id: "render:p1", params: { chapter: 3 }, maxCost: 2 });
  assert.ok(run instanceof ServerRun);
  assert.equal(run.id, "render:p1");
  assert.equal(calls[0].url, "https://www.runapps.ai/v1/fn/runs");
  assert.equal(calls[0].method, "POST");
  assert.deepEqual(calls[0].body, { fn: "render", id: "render:p1", params: { chapter: 3 }, maxCost: 2 });
  const s = await run.status();
  assert.equal(s.status, "waiting");
  assert.equal(calls[1].url, "https://www.runapps.ai/v1/fn/runs/render%3Ap1");
});

test("a run without an id gets the platform's", async () => {
  const c = client([{ status: 201, body: state({ id: "fc_9" }) }]);
  assert.equal((await c.server.create("render")).id, "fc_9");
});

test("an ended run of the same id is an error with its code", async () => {
  const c = client([{ status: 409, body: { error: "a run of this id has ended", code: "exists" } }]);
  await assert.rejects(c.server.create("render", { id: "x" }), (e) => e instanceof APIError && e.code === "exists" && e.statusCode === 409);
});

test("get finds a run or says there is none", async () => {
  const calls = [];
  const c = client([{ body: state() }, { status: 404, body: { error: "no such run", code: "no_run" } }], calls);
  assert.equal((await c.server.get("render:p1")).id, "render:p1");
  await assert.rejects(c.server.get("nope"), (e) => e.code === "no_run");
});

test("list answers the runs", async () => {
  const c = client([{ body: { runs: [state(), state({ id: "b", status: "complete" })] } }]);
  assert.deepEqual((await c.server.list()).map((r) => r.status), ["running", "complete"]);
});

test("subscribe hands out events in order, waits for more, and ends with the run", async () => {
  const calls = [];
  const c = client([
    { body: { events: [{ eventId: "0.1", type: "workflow_started", timestamp: 1 }, { eventId: "0.2", type: "step_started", stepName: "plan", timestamp: 2 }], cursor: "0.2", done: false } },
    { body: { events: [], cursor: "0.2", done: false } },
    { body: { events: [{ eventId: "0.3", type: "wait_started", stepName: "approve", eventType: "approve", timestamp: 3 }], cursor: "0.3", done: false } },
    { body: { events: [{ eventId: "0.4", type: "workflow_completed", timestamp: 4 }], cursor: "0.4", done: true } },
  ], calls);
  const run = new ServerRun(c["transport"], "/v1/fn", "render:p1");
  const seen = [];
  const sub = run.subscribe();
  for await (const ev of sub) seen.push(ev.type + "@" + ev.eventId + ":" + ev.instanceId);
  assert.deepEqual(seen, ["workflow_started@0.1:render:p1", "step_started@0.2:render:p1", "wait_started@0.3:render:p1", "workflow_completed@0.4:render:p1"]);
  assert.equal(sub.cursor, "0.4");
  assert.equal(calls[0].url, "https://www.runapps.ai/v1/fn/runs/render%3Ap1/events?cursor=&wait=50");
  assert.equal(calls[2].url, "https://www.runapps.ai/v1/fn/runs/render%3Ap1/events?cursor=0.2&wait=50");
});

test("a subscription goes on from a cursor, with a filter", async () => {
  const calls = [];
  const c = client([
    { body: { events: [{ eventId: "1.4", type: "progress", data: { n: 1 }, timestamp: 1 }, { eventId: "1.5", type: "wait_started", timestamp: 2 }], cursor: "1.5", done: true } },
  ], calls);
  const run = new ServerRun(c["transport"], "/v1/fn", "r");
  const sub = run.subscribe({ cursor: "1.3", filter: ["wait_started"] });
  assert.equal((await sub.next()).value.type, "wait_started");
  assert.equal((await sub.next()).done, true);
  assert.match(calls[0].url, /cursor=1\.3/);
});

test("the runner restarting is waited through; a closed subscription ends", async () => {
  const c = client([
    { status: 503, body: { error: "the function runner is restarting; ask again shortly" } },
    { body: { events: [{ eventId: "0.1", type: "workflow_started", timestamp: 1 }], cursor: "0.1", done: false } },
  ]);
  const sub = new ServerRun(c["transport"], "/v1/fn", "r").subscribe();
  assert.equal((await sub.next()).value.type, "workflow_started");
  sub.close();
  assert.equal((await sub.next()).done, true);
});

test("actions: sendEvent, pause, resume, retry, terminate, delete", async () => {
  const calls = [];
  const c = client([
    { body: state() }, { body: state({ status: "waitingForPause" }) }, { body: state() }, { body: state() }, { body: state({ status: "terminated" }) }, { body: { deleted: true } },
  ], calls);
  const run = new ServerRun(c["transport"], "/v1/fn", "r1");
  await run.sendEvent({ type: "approve", payload: { yes: true } });
  assert.equal((await run.pause()).status, "waitingForPause");
  await run.resume({ maxCost: 3 });
  await run.retry();
  assert.equal((await run.terminate()).status, "terminated");
  await run.delete();
  assert.deepEqual(calls.map((x) => x.method + " " + x.url.replace("https://www.runapps.ai", "") + " " + JSON.stringify(x.body ?? null)), [
    'POST /v1/fn/runs/r1/events {"type":"approve","payload":{"yes":true}}',
    "POST /v1/fn/runs/r1/pause {}",
    'POST /v1/fn/runs/r1/resume {"maxCost":3}',
    "POST /v1/fn/runs/r1/retry {}",
    "POST /v1/fn/runs/r1/terminate {}",
    "DELETE /v1/fn/runs/r1 null",
  ]);
});

test("an event is not sent twice after a lost connection", async () => {
  const calls = [];
  const c = client([new TypeError("network")], calls);
  await assert.rejects(new ServerRun(c["transport"], "/v1/fn", "r1").sendEvent({ type: "approve" }), /network/);
  assert.equal(calls.length, 1);
});

test("a personal key names the app", async () => {
  const calls = [];
  const c = new RunApps({ apiKey: "rk_x", baseURL: "https://www.runapps.ai", project: "demo", filesBase: false,
    fetch: async (url, init) => { calls.push(String(url)); return new Response(JSON.stringify({ runs: [] })); } });
  await c.server.list();
  assert.equal(calls[0], "https://www.runapps.ai/v1/p/demo/fn/runs");
});
