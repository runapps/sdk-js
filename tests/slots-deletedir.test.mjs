// files.deleteDir / deleteMany's dry run, and models.slots(). Runs against
// the compiled dist/ build.

import { test } from "node:test";
import assert from "node:assert/strict";

import { RunApps, slotModel } from "../dist/index.js";

function capture(answer) {
  const seen = [];
  const fetch = async (url, init) => {
    const u = String(url);
    seen.push({ url: u, method: init?.method ?? "GET", body: init?.body ? JSON.parse(init.body) : null, auth: init?.headers?.Authorization ?? null });
    return new Response(JSON.stringify(answer(u)), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  return { seen, fetch };
}

const client = (fetch, extra = {}) => new RunApps({ apiKey: "rk_test", baseURL: "https://gw.test", filesBase: false, fetch, ...extra });

test("deleteDir deletes one folder: the prefix ends with a slash", async () => {
  const { seen, fetch } = capture(() => ({ deleted: 3 }));
  const c = client(fetch, { project: "demo" });
  for (const [given, prefix] of [["tmp", "tmp/"], ["tmp/", "tmp/"], ["/a//b/", "a/b/"], ["./a/./b", "a/b/"]]) {
    seen.length = 0;
    const out = await c.files.deleteDir(given);
    assert.equal(out.deleted, 3);
    assert.equal(seen.length, 1);
    assert.equal(seen[0].url, "https://gw.test/v1/p/demo/files/delete");
    assert.deepEqual(seen[0].body, { prefix, glob: "" }, given);
  }
});

test("deleteDir refuses the root and .. before any request", async () => {
  const { seen, fetch } = capture(() => ({ deleted: 99 }));
  const c = client(fetch, { project: "demo" });
  for (const bad of ["", "/", "//", ".", "./", "/./", "..", "a/../b", "../x", undefined, null]) {
    await assert.rejects(() => c.files.deleteDir(bad), /deleteDir/, String(bad));
  }
  assert.equal(seen.length, 0);
});

test("a dry run asks with dry_run and answers what would go", async () => {
  const { seen, fetch } = capture(() => ({ deleted: 0, matched: 12, bytes: 3456, dry_run: true }));
  const c = client(fetch, { project: "demo" });
  const out = await c.files.deleteDir("drafts/old", { dryRun: true });
  assert.deepEqual(out, { deleted: 0, matched: 12, bytes: 3456, dry_run: true });
  assert.deepEqual(seen[0].body, { prefix: "drafts/old/", glob: "", dry_run: true });

  await c.files.deleteMany({ prefix: "logs/", glob: "*.bak", dryRun: true });
  assert.deepEqual(seen[1].body, { prefix: "logs/", glob: "*.bak", dry_run: true });
  // Without it the field is not sent at all.
  await c.files.deleteMany({ prefix: "logs/" });
  assert.deepEqual(seen[2].body, { prefix: "logs/", glob: "" });
});

test("models.slots names the app and sends a held key, never asking for a token", async () => {
  const slots = [{ name: "architect", capability: "text", tier: "pro", label: { zh: "架构", en: "Architecture" }, model: "Big" }];
  const { seen, fetch } = capture(() => ({ slots }));
  const got = await client(fetch, { project: "demo" }).models.slots();
  assert.deepEqual(got, slots);
  assert.equal(seen[0].url, "https://gw.test/v1/models/slots?app=demo");
  assert.equal(seen[0].auth, "Bearer rk_test");

  let asked = 0;
  const signedOut = new RunApps({ apiKeyResolver: () => (asked++, "rrt_x"), baseURL: "https://gw.test", fetch });
  seen.length = 0;
  await signedOut.models.slots();
  assert.equal(asked, 0);
  assert.equal(seen[0].url, "https://gw.test/v1/models/slots");
  assert.equal(seen[0].auth, null);
});

test("models.slots is empty when the gateway answers none", async () => {
  const { fetch } = capture(() => ({}));
  assert.deepEqual(await client(fetch).models.slots(), []);
});

test("slotModel is the name a call passes", () => {
  assert.equal(slotModel("architect"), "@architect");
});
