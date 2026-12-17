// Regression tests for the two properties that keep one bundle from
// reading another bundle's files.
//
// Background: the file API authenticates from the Authorization header
// but the URL used to carry no identity at all — every bundle built
// from the same template requested the very same
// `/v1/files/projects/index.json`.  The browser's HTTP cache does not
// key on request headers and is partitioned by registrable domain, so
// all `*.runapps.dev` bundles share one partition.  One cacheable
// response was enough for app A to read app B's index and then persist
// it as its own.
//
// The gateway marks every such answer no-store. What the client adds: a
// client with `project` set puts the project in the URL, and with a
// per-user base the user too.

import { test } from "node:test";
import assert from "node:assert/strict";

import { RunJobs } from "../dist/index.js";

/** Records (url, init) for each call and answers with an empty JSON body.
 *  The files-base probe is answered like an older gateway (404) and not
 *  recorded, so these tests exercise the classic paths. */
function recordingFetch(calls) {
  return async (url, init) => {
    if (String(url).endsWith("/v1/files-base")) return new Response("{}", { status: 404 });
    calls.push({ url, init });
    return new Response("{}", {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };
}

test("file calls move to the per-user base the gateway names", async () => {
  const calls = [];
  let probes = 0;
  const client = new RunJobs({
    apiKey: "gw-test",
    baseURL: "https://example.test",
    project: "videomaker",
    fetch: async (url, init) => {
      if (String(url).endsWith("/v1/files-base")) {
        probes++;
        return new Response(JSON.stringify({ base: "https://files.example.test/u/abc123def456" }), {
          status: 200, headers: { "content-type": "application/json" },
        });
      }
      calls.push({ url, init });
      return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
    },
  });
  await client.files.list();
  await client.files.putString("projects/index.json", "{}");
  assert.equal(probes, 1, "the base is asked for once per user");
  assert.equal(calls[0].url, "https://files.example.test/u/abc123def456/p/videomaker/files");
  assert.equal(calls[1].url, "https://files.example.test/u/abc123def456/p/videomaker/files/projects/index.json");
});

test("filesBase: false keeps the classic paths", async () => {
  const calls = [];
  const client = new RunJobs({
    apiKey: "gw-test",
    baseURL: "https://example.test",
    project: "videomaker",
    filesBase: false,
    fetch: async (url, init) => {
      calls.push({ url, init });
      return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
    },
  });
  await client.files.list();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://example.test/v1/p/videomaker/files");
});

// With `cache: "no-store"` Chrome never reuses a CORS preflight, so every
// request of an app on its own address cost two round trips (until 0.35).
test("requests leave the browser's preflight cache in use", async () => {
  const calls = [];
  const client = new RunJobs({
    apiKey: "gw-test",
    baseURL: "https://example.test",
    fetch: recordingFetch(calls),
  });

  await client.files.list();
  await client.files.putString("projects/index.json", "{}");
  await client.files.del("projects/index.json");

  assert.equal(calls.length, 3);
  for (const { url, init } of calls) {
    assert.equal(init.cache, undefined, `cache set for ${url}`);
  }
});

test("project-scoped client puts the project in the file URL", async () => {
  const calls = [];
  const client = new RunJobs({
    apiKey: "gw-test",
    baseURL: "https://example.test",
    project: "videomaker",
    fetch: recordingFetch(calls),
  });

  await client.files.list();
  await client.files.putString("projects/index.json", "{}");
  await client.files.move("a.txt", "b.txt");

  assert.deepEqual(
    calls.map((c) => c.url),
    [
      "https://example.test/v1/p/videomaker/files",
      "https://example.test/v1/p/videomaker/files/projects/index.json",
      "https://example.test/v1/p/videomaker/files/move",
    ],
  );
});

test("unscoped client keeps the legacy /v1/files URLs", async () => {
  // Bundles already published without `project` must keep working
  // against the same routes they shipped with.
  const calls = [];
  const client = new RunJobs({
    apiKey: "gw-test",
    baseURL: "https://example.test",
    fetch: recordingFetch(calls),
  });

  await client.files.list();
  await client.files.putString("projects/index.json", "{}");

  assert.deepEqual(
    calls.map((c) => c.url),
    [
      "https://example.test/v1/files",
      "https://example.test/v1/files/projects/index.json",
    ],
  );
});

test("two projects never produce the same file URL", async () => {
  // The property that actually prevents the cross-app read: identical
  // relative paths must not collapse to one cache key.
  const a = [];
  const b = [];
  const mk = (project, calls) =>
    new RunJobs({
      apiKey: "gw-test",
      baseURL: "https://example.test",
      project,
      fetch: recordingFetch(calls),
    });

  await mk("videomaker", a).files.list({ prefix: "projects/" });
  await mk("infinite-canvas", b).files.list({ prefix: "projects/" });

  assert.notEqual(a[0].url, b[0].url);
});

test("files.url asks …/files/sign and returns the link", async () => {
  const calls = [];
  const client = new RunJobs({
    apiKey: "gw-test",
    baseURL: "https://example.test",
    project: "videomaker",
    fetch: async (url, init) => {
      if (String(url).endsWith("/v1/files-base")) return new Response("{}", { status: 404 });
      calls.push({ url, init });
      return new Response(JSON.stringify({ urls: { "a/b.png": "https://files.example.test/f/TOKEN/b.png" }, expires_at: "2030-01-01T00:00:00Z" }), {
        status: 200, headers: { "content-type": "application/json" },
      });
    },
  });
  const u = await client.files.url("a/b.png", { expiresIn: 600, download: true });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://example.test/v1/p/videomaker/files/sign");
  assert.equal(calls[0].init.method, "POST");
  assert.deepEqual(JSON.parse(calls[0].init.body), { paths: ["a/b.png"], expires_in: 600 });
  assert.equal(u, "https://files.example.test/f/TOKEN/b.png?download=1");
});
