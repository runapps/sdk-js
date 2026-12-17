// Large files straight to the storage near the user: when, what is sent,
// and every way it can go wrong ending in a stored file or a clear error.

import { test } from "node:test";
import assert from "node:assert/strict";

import { RunApps, APIError } from "../dist/index.js";

const MIN = 1 << 20;
const big = () => new Blob([new Uint8Array(MIN + 5)], { type: "video/mp4" });
const json = (v, status = 200) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json" } });
const down = () => { throw new TypeError("Failed to fetch"); };

/** A gateway and a store; `on` overrides an answer by name: a function, or
 *  a list of them used up one by one. */
function world(on = {}, { direct = true } = {}) {
  const log = [];
  const answers = {
    base: () => json({ base: "https://f.test/u/abc", ...(direct ? { direct: { min_size: MIN } } : {}) }),
    start: () => json({ upload: { url: "https://store.test/home/x?sig=1", headers: { "Content-Type": "video/mp4", "x-oss-forbid-overwrite": "true" }, ticket: "T" } }),
    store: () => new Response(null, { status: 200 }),
    commit: () => json({ path: "a.mp4", via: "direct" }),
    put: () => json({ path: "a.mp4", via: "server" }),
  };
  const fetch = async (url, init) => {
    const name = url.endsWith("/v1/files-base") ? "base" : url.endsWith("/upload") ? "start"
      : url.endsWith("/upload/commit") ? "commit" : url.startsWith("https://store.test") ? "store" : "put";
    if (name !== "base") log.push({ name, url, init });
    const o = on[name];
    const f = Array.isArray(o) ? o.shift() ?? answers[name] : o ?? answers[name];
    return f(init);
  };
  const client = new RunApps({ apiKey: "k", baseURL: "https://g.test", project: "p", fetch });
  return { files: client.files, log, names: () => log.map((l) => l.name).join(" ") };
}

test("a large file goes to the store and is committed", async () => {
  const w = world();
  const seen = [];
  const obj = await w.files.put("/v/a.mp4", big(), { ifMatch: 'W/"E1"', onProgress: (p) => seen.push(p) });
  assert.equal(obj.via, "direct");
  assert.equal(w.names(), "start store commit");
  const [start, store, commit] = w.log;
  assert.equal(start.url, "https://f.test/u/abc/p/p/files/upload");
  assert.deepEqual(JSON.parse(start.init.body), { path: "v/a.mp4", size: MIN + 5, content_type: "video/mp4", if_match: "E1" });
  assert.equal(store.init.headers.Authorization, undefined, "our token never goes to the store");
  assert.equal(store.init.headers["x-oss-forbid-overwrite"], "true");
  assert.equal(store.init.body.size, MIN + 5);
  assert.deepEqual(JSON.parse(commit.init.body), { ticket: "T" });
  assert.deepEqual(seen.at(-1), { loaded: MIN + 5, total: MIN + 5 });
});

test("everything else goes through the server", async () => {
  const small = world();
  await small.files.put("a.txt", "hi");
  assert.equal(small.names(), "put");
  const none = world({}, { direct: false });
  await none.files.put("a.mp4", big());
  assert.equal(none.names(), "put");
  const no = world({ start: () => json({ upload: null }) });
  assert.equal((await no.files.put("a.mp4", big())).via, "server");
  assert.equal(no.names(), "start put");
  const leaving = world();
  await leaving.files.put("a.mp4", big(), { keepalive: true });
  assert.equal(leaving.names(), "put");
});

test("bytes of any kind are sent as they are", async () => {
  for (const body of ["é".repeat(MIN), new Uint8Array(MIN), new Uint8Array(MIN).buffer]) {
    const w = world();
    await w.files.put("a.bin", body);
    assert.equal(w.names(), "start store commit");
    assert.equal(w.log[1].init.body.size, JSON.parse(w.log[0].init.body).size);
  }
});

test("a store that cannot be reached is left alone for a while", async () => {
  const w = world({ store: down });
  assert.equal((await w.files.put("a.mp4", big())).via, "server");
  assert.equal(w.names(), "start store store put");
  w.log.length = 0;
  await w.files.put("b.mp4", big());
  assert.equal(w.names(), "put");
});

test("a lost answer is not a lost upload", async () => {
  const put = world({ store: [down, () => new Response(null, { status: 409 })] });
  assert.equal((await put.files.put("a.mp4", big(), { ifNoneMatch: true })).via, "direct");
  assert.equal(put.names(), "start store store commit");
  const commit = world({ commit: [down, () => json({ error: "busy" }, 503)] });
  assert.equal((await commit.files.put("a.mp4", big(), { ifNoneMatch: true })).via, "direct");
  assert.equal(commit.names(), "start store commit commit commit");
});

test("a write that is refused is refused", async () => {
  for (const status of [402, 409, 412, 413]) {
    const w = world({ start: () => json({ error: "no" }, status) });
    await assert.rejects(w.files.put("a.mp4", big()), (e) => e instanceof APIError && e.statusCode === status);
    assert.equal(w.names(), "start");
  }
  const late = world({ commit: () => json({ error: "changed" }, 412) });
  await assert.rejects(late.files.put("a.mp4", big(), { ifMatch: "E" }), (e) => e.statusCode === 412);
  assert.equal(late.names(), "start store commit");
});

test("an upload the store does not have after all goes through the server", async () => {
  const w = world({ commit: () => json({ error: "gone", code: "upload_expired" }, 410) });
  assert.equal((await w.files.put("a.mp4", big())).via, "server");
});

test("an aborted upload stops there", async () => {
  const stop = new AbortController();
  const w = world({ store: () => { stop.abort(); throw new DOMException("x", "AbortError"); } });
  await assert.rejects(w.files.put("a.mp4", big(), { signal: stop.signal }), { name: "AbortError" });
  assert.equal(w.names(), "start store");
});

test("through the server a write is sent once", async () => {
  const w = world({ put: [down] }, { direct: false });
  await assert.rejects(w.files.put("a.txt", "x"), TypeError);
  assert.equal(w.names(), "put");
});

test("a write is not sent again once a later one of the same file has begun", async () => {
  // Each way a direct upload is sent again, with a save in the middle.
  for (const [broken, want] of [["store", "start store put"], ["commit", "start store commit put"], ["start", "start put"]]) {
    for (const later of ["put", "del", "deleteMany", "batch"]) {
      let w;
      const interrupt = () => {
        if (later === "put") w.saved = w.files.put("/v/a.mp4", "new");
        if (later === "del") w.saved = w.files.del("v/a.mp4");
        if (later === "deleteMany") w.saved = w.files.deleteMany({ prefix: "v/" });
        if (later === "batch") w.saved = w.files.batch([{ op: "move", from: "v/a.mp4", to: "b.mp4" }]);
        return down();
      };
      w = world({ [broken]: [interrupt] });
      await assert.rejects(w.files.put("v/a.mp4", big()), TypeError, `${broken} ${later}`);
      await w.saved;
      assert.equal(w.names(), want, `${broken} ${later}`);
    }
  }
  // Another file does not matter.
  const w = world({ store: [() => { w.files.put("v/b.mp4", "new"); return down(); }] });
  assert.equal((await w.files.put("v/a.mp4", big())).via, "direct");
});

test("a server that cannot reach the store takes the file itself", async () => {
  const busy = () => json({ error: "storage busy", code: "store_unavailable" }, 503);
  const now = Date.now;
  try {
    let t = now();
    Date.now = () => (t += 9000); // each answer took a while
    const w = world({ commit: busy });
    assert.equal((await w.files.put("a.mp4", big(), { ifMatch: "E" })).via, "server");
    assert.ok(w.log.filter((l) => l.name === "commit").length <= 4);
    w.log.length = 0;
    await w.files.put("b.mp4", big());
    assert.equal(w.names(), "put", "left alone for a while");
    // No answer at all: it may have been done, so a condition is not risked.
    const lost = world({ commit: down });
    await assert.rejects(lost.files.put("a.mp4", big(), { ifMatch: "E" }), TypeError);
    assert.equal(lost.log.at(-1).name, "commit");
    const plain = world({ commit: down });
    assert.equal((await plain.files.put("a.mp4", big())).via, "server");
  } finally {
    Date.now = now;
  }
});
