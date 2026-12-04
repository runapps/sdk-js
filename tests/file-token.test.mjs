// files.sign with rules: the body the gateway gets, and server.fetch's token.

import { test } from "node:test";
import assert from "node:assert/strict";

import { RunApps } from "../dist/index.js";

function client(calls, answer = {}) {
  return new RunApps({
    apiKey: "rk_test",
    baseURL: "https://example.test",
    project: "survey",
    filesBase: false,
    fetch: async (url, init) => {
      calls.push({ url: String(url), init });
      return new Response(JSON.stringify(answer), { status: 200, headers: { "content-type": "application/json" } });
    },
  });
}

test("files.sign sends rules, server, label, expiry and limits", async () => {
  const calls = [];
  const c = client(calls, { token: "t2.abc", id: "0011223344556677", expires_at: null, server: true, url: "https://files.example.test/f/t2.abc" });
  const t = await c.files.sign({
    rules: [{ read: "svw/s/a.json" }, { create: "svw/in/l1/" }],
    server: true,
    label: "l1",
    expiresIn: 0,
    limits: { perMinute: 600, concurrent: 20 },
  });
  assert.equal(t.token, "t2.abc");
  assert.equal(calls[0].url, "https://example.test/v1/p/survey/files/sign");
  assert.deepEqual(JSON.parse(calls[0].init.body), {
    rules: [{ read: "svw/s/a.json" }, { create: "svw/in/l1/" }],
    server: true,
    label: "l1",
    limits: { per_minute: 600, concurrent: 20 },
  });
});

test("files.tokenStats names the app", async () => {
  const calls = [];
  await client(calls, { calls: 1, refused: 0, since: null }).files.tokenStats("0011223344556677");
  assert.equal(calls[0].url, "https://example.test/v1/p/survey/file-tokens/0011223344556677/stats");
});

test("server.fetch with a token sends it, and no user token", async () => {
  const calls = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    return new Response("{}", { status: 200 });
  };
  try {
    await client([]).server.fetch("/api/c/l1", { token: "t2.abc" });
  } finally {
    globalThis.fetch = real;
  }
  assert.equal(calls[0].url, "https://survey.runapps.dev/api/c/l1");
  const h = new Headers(calls[0].init.headers);
  assert.equal(h.get("X-RunApps-Token"), "t2.abc");
  assert.equal(h.get("Authorization"), null);
});
