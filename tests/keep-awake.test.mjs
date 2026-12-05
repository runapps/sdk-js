// client.keepAwake: when the screen wake lock is held and when it is let go.
// The browser is a fake here (a clock, timers, a wake lock that counts).

import { test } from "node:test";
import assert from "node:assert/strict";

import { KeepAwake, SDKEvents, RunApps } from "../dist/index.js";

function fakeEnv({ refuse = false, noAPI = false } = {}) {
  const env = {
    t: 1_000_000,
    shown: true,
    timers: new Map(),
    seq: 0,
    requests: 0,
    held: 0, // sentinels not released
    refuse,
    onVis: [],
    onTouch: [],
    sentinels: [],
    visible: () => env.shown,
    onVisibility: (cb) => env.onVis.push(cb),
    onInteraction: (cb) => env.onTouch.push(cb),
    now: () => env.t,
    setTimeout: (cb, ms) => {
      const id = ++env.seq;
      env.timers.set(id, { at: env.t + ms, cb });
      return id;
    },
    clearTimeout: (id) => env.timers.delete(id),
  };
  if (!noAPI) {
    env.wakeLock = {
      request: async () => {
        env.requests++;
        if (env.refuse) throw new DOMException("no", "NotAllowedError");
        const s = {
          released: false,
          listeners: [],
          addEventListener: (_t, cb) => s.listeners.push(cb),
          release: async () => {
            if (s.released) return;
            s.released = true;
            env.held--;
            s.listeners.forEach((cb) => cb());
          },
        };
        env.held++;
        env.sentinels.push(s);
        return s;
      },
    };
  }
  // Move the clock, running the timers that fall due, in order.
  env.advance = async (ms) => {
    const end = env.t + ms;
    for (;;) {
      let next = null;
      for (const [id, tm] of env.timers) if (tm.at <= end && (!next || tm.at < next.at)) next = { id, ...tm };
      if (!next) break;
      env.timers.delete(next.id);
      env.t = Math.max(env.t, next.at);
      next.cb();
      await settle();
    }
    env.t = end;
    await settle();
  };
  env.show = async (v) => {
    env.shown = v;
    if (!v) for (const s of env.sentinels) await s.release(); // the browser takes it back
    env.onVis.forEach((cb) => cb());
    await settle();
  };
  env.touch = async () => {
    env.onTouch.forEach((cb) => cb());
    await settle();
  };
  return env;
}

const settle = () => new Promise((r) => setImmediate(r));

function start(bus, id, capability = "text", streaming = true) {
  bus.emit("request:start", { id, model: "m", capability, startedAt: 0, streaming });
}
function end(bus, id, capability = "text") {
  bus.emit("request:end", { id, model: "m", capability, latencyMs: 1, totalTokens: 0 });
}

test("a stream holds the screen on, and a minute after it ends the lock goes", async () => {
  const env = fakeEnv();
  const bus = new SDKEvents();
  const ka = new KeepAwake(bus, {}, env);
  assert.equal(ka.supported, true);
  assert.equal(ka.active, false);

  start(bus, "a");
  await settle();
  assert.equal(ka.active, true);
  await env.advance(20 * 60_000); // a stream has no limit
  assert.equal(env.held, 1);

  end(bus, "a");
  await env.advance(59_000);
  assert.equal(env.held, 1, "still on during the grace");
  await env.advance(2_000);
  assert.equal(env.held, 0);
  assert.equal(ka.active, false);
  assert.equal(env.requests, 1);
});

test("the next round of an agent inside the grace keeps the same lock", async () => {
  const env = fakeEnv();
  const bus = new SDKEvents();
  new KeepAwake(bus, {}, env);
  start(bus, "a");
  await settle();
  end(bus, "a");
  await env.advance(30_000);
  start(bus, "b");
  await env.advance(90_000);
  assert.equal(env.held, 1);
  assert.equal(env.requests, 1, "not released and asked for again in between");
  bus.emit("request:error", { id: "b", model: "m", capability: "text", latencyMs: 1, error: new Error("x") });
  await env.advance(61_000);
  assert.equal(env.held, 0);
});

test("a call that does not stream is held five minutes at most, and a touch renews it", async () => {
  const env = fakeEnv();
  const bus = new SDKEvents();
  new KeepAwake(bus, {}, env);
  start(bus, "job", "image_generation", false);
  await env.advance(299_000);
  assert.equal(env.held, 1);
  await env.advance(2_000);
  assert.equal(env.held, 0, "let go at the limit though the job still runs");

  await env.touch();
  assert.equal(env.held, 1, "the user is there: on again");
  await env.advance(301_000);
  assert.equal(env.held, 0);

  end(bus, "job", "image_generation");
  await settle();
  assert.equal(env.held, 1, "the result arrived: a minute to see it");
  await env.advance(61_000);
  assert.equal(env.held, 0);
});

test("status polls hold 30 s each, five minutes in all for one job", async () => {
  const env = fakeEnv();
  const bus = new SDKEvents();
  new KeepAwake(bus, {}, env);
  const poll = () => bus.emit("job:poll", { id: "task1", capability: "video_generation" });
  poll();
  await settle();
  assert.equal(env.held, 1);
  await env.advance(31_000);
  assert.equal(env.held, 0, "no further poll: the app stopped waiting");

  // Polled every 5 s for ten minutes.
  for (let i = 0; i < 120; i++) {
    poll();
    await env.advance(5_000);
    if (i === 50) assert.equal(env.held, 1); // 4 min 15 s in
  }
  assert.equal(env.held, 0, "past five minutes the screen may sleep");
});

test("a short file call does not count; an upload still running after 2 s does, with no grace", async () => {
  const env = fakeEnv();
  const bus = new SDKEvents();
  new KeepAwake(bus, {}, env);
  start(bus, "f1", "files", false);
  await env.advance(500);
  end(bus, "f1", "files");
  await env.advance(5_000);
  assert.equal(env.requests, 0);

  start(bus, "f2", "files", false);
  await env.advance(2_100);
  assert.equal(env.held, 1);
  end(bus, "f2", "files");
  await settle();
  assert.equal(env.held, 0, "released at once: autosaves must not keep the screen on");
});

test("a hidden page loses the lock and gets it back when shown, if work is still going on", async () => {
  const env = fakeEnv();
  const bus = new SDKEvents();
  const ka = new KeepAwake(bus, {}, env);
  start(bus, "a");
  await settle();
  await env.show(false);
  assert.equal(ka.active, false);
  assert.equal(env.requests, 1, "not asked for while hidden");
  await env.show(true);
  assert.equal(ka.active, true);
  assert.equal(env.requests, 2);

  end(bus, "a");
  await env.show(false);
  await env.advance(120_000);
  await env.show(true);
  assert.equal(env.requests, 2, "nothing going on any more: not asked for again");
});

test("hold() is the app's own; releasing twice is harmless; maxMs limits it", async () => {
  const env = fakeEnv();
  const ka = new KeepAwake(new SDKEvents(), { graceMs: 0 }, env);
  const release = ka.hold();
  const release2 = ka.hold({ maxMs: 10_000 });
  await env.advance(3_600_000);
  assert.equal(env.held, 1);
  release();
  release();
  await settle();
  assert.equal(env.held, 0, "the second hold ran out long ago");
  release2();
  await settle();
  assert.equal(env.held, 0);
});

test("auto: false leaves only hold()", async () => {
  const env = fakeEnv();
  const bus = new SDKEvents();
  const ka = new KeepAwake(bus, { auto: false }, env);
  start(bus, "a");
  await settle();
  assert.equal(env.requests, 0);
  const release = ka.hold();
  await settle();
  assert.equal(env.held, 1);
  release();
});

test("a refusal is swallowed and not repeated at once; the next activity asks again", async () => {
  const env = fakeEnv({ refuse: true });
  const bus = new SDKEvents();
  const ka = new KeepAwake(bus, {}, env);
  start(bus, "a");
  await settle();
  start(bus, "b");
  await settle();
  assert.equal(env.requests, 1);
  assert.equal(ka.active, false);
  env.refuse = false;
  await env.advance(6_000);
  start(bus, "c");
  await settle();
  assert.equal(ka.active, true);
});

test("work that ends while the lock is being asked for leaves no lock behind", async () => {
  const env = fakeEnv();
  const bus = new SDKEvents();
  new KeepAwake(bus, { graceMs: 0 }, env);
  start(bus, "a");
  end(bus, "a"); // before the request resolved
  await settle();
  await settle();
  assert.equal(env.held, 0);
});

test("without the API nothing is asked for and hold() does nothing", async () => {
  const env = fakeEnv({ noAPI: true });
  const bus = new SDKEvents();
  const ka = new KeepAwake(bus, {}, env);
  assert.equal(ka.supported, false);
  start(bus, "a");
  ka.hold()();
  await settle();
  assert.equal(env.timers.size, 0);
  assert.equal(env.onVis.length, 0, "no listeners installed");
});

test("the client has keepAwake everywhere, inert outside a browser and with keepAwake: false", () => {
  const opts = { apiKey: "rk_test", fetch: async () => new Response("{}") };
  const a = new RunApps(opts);
  assert.equal(a.keepAwake.supported, false);
  a.keepAwake.hold()();
  const b = new RunApps({ ...opts, keepAwake: false });
  assert.equal(b.keepAwake.active, false);
  b.keepAwake.hold()();
});

test("getStatus and getAsyncStatus tell the bus a job is being waited for", async () => {
  const c = new RunApps({
    apiKey: "rk_test",
    baseURL: "https://example.test",
    fetch: async () => new Response(JSON.stringify({ id: "x", status: "running" }), { status: 200, headers: { "content-type": "application/json" } }),
  });
  const seen = [];
  c.events.on("job:poll", (e) => seen.push(e));
  await c.video.getStatus("vid_1");
  await c.image.getAsyncStatus("img_1");
  assert.deepEqual(seen, [
    { id: "vid_1", capability: "video_generation" },
    { id: "img_1", capability: "image_generation" },
  ]);
});
