// input_schema (docs/input-schema.md): validateRequest against a model's
// JSON Schema, and where media files go (mediaSlots / inputModes /
// pickMode / placeMedia). fixtures/video-models.json is the input_schema
// of every video model with media inputs, from https://www.runapps.ai/v1/models
// (2026-12-05); fixtures/video-routing.txt is mcanvas's record of what
// each wiring sends (apps/canvas tests/fixtures/video-routing.txt at
// 79a7151), which placement must reproduce.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  validateRequest,
  mediaSlots,
  inputModes,
  pickMode,
  placeMedia,
  placedFields,
  citation,
  describeRules,
  acceptsField,
  requiresField,
  allowedValuesFor,
  reasoningEffort,
} from "../dist/index.js";

const here = dirname(fileURLToPath(import.meta.url));
const MODELS = JSON.parse(readFileSync(join(here, "fixtures/video-models.json"), "utf8"));
const model = (id) => MODELS.find((m) => m.id === id);
const SEEDANCE = model("Seedance 2.0");
const GROK = model("Grok Imagine Video");
const R2V = model("Aliyun Wan R2V");
const U = (name) => `https://f.test/${name}`;
const rules = (errs) => errs.map((e) => `${e.field}:${e.rule}`);

// ─── validateRequest ─────────────────────────────────────────────────

test("a body that keeps every rule passes; empty values count as not given", () => {
  assert.deepEqual(validateRequest(SEEDANCE, { prompt: "p", duration: 5, first_frame_url: U("a.png"), reference_image_urls: [], last_frame_url: "" }), []);
});

test("field keywords: maximum, enum, type, format", () => {
  const errs = validateRequest(SEEDANCE, { duration: 20, resolution: "8k", audio: "yes", first_frame_url: "not a url" });
  assert.deepEqual(rules(errs), ["audio:type", "duration:maximum", "first_frame_url:format", "resolution:enum"]);
  assert.equal(errs.find((e) => e.rule === "maximum").reason, "must be at most 15");
});

test("root rules report their description", () => {
  const last = validateRequest(SEEDANCE, { last_frame_url: U("b.png") });
  assert.deepEqual(last, [{
    field: "last_frame_url", rule: "dependentRequired", reason: "last_frame_url needs first_frame_url",
    kind: "requires_all", when: "last_frame_url", fields: ["first_frame_url"],
  }]);
  const sound = validateRequest(SEEDANCE, { reference_audio_urls: [U("a.mp3")] });
  assert.deepEqual(rules(sound), ["reference_audio_urls:dependentSchemas"]);
  assert.match(sound[0].reason, /needs at least one of reference_image_urls, reference_video_urls/);
  assert.equal(sound[0].kind, "requires_any");
  assert.equal(sound[0].when, "reference_audio_urls");
  assert.deepEqual(sound[0].fields, ["reference_image_urls", "reference_video_urls"]);
});

test("the generated x-modes rule: one option's inputs at a time", () => {
  const errs = validateRequest(SEEDANCE, { first_frame_url: U("a.png"), reference_image_urls: [U("b.png")] });
  assert.deepEqual(rules(errs), [":x-modes"]);
  assert.match(errs[0].reason, /^Use one option's inputs at a time/);
  assert.equal(errs[0].kind, "one_mode");
  assert.deepEqual(errs[0].modes.map((m) => `${m.name}:${m.fields}`), ["keyframe:first_frame_url", "reference:reference_image_urls"]);
  assert.deepEqual(errs[0].fields, ["first_frame_url", "reference_image_urls"]);
});

test("required, and x-items-total", () => {
  // R2V's "at least one" is its anyOf rule alone since 2026-12-03 (its x-items-total kept only the max).
  assert.deepEqual(rules(validateRequest(R2V, {})), ["prompt:required", "reference_image_urls:anyOf"]);
  const six = validateRequest(R2V, { prompt: "p", reference_image_urls: [1, 2, 3].map((i) => U(`${i}.png`)), reference_video_urls: [1, 2, 3].map((i) => U(`${i}.mp4`)) });
  assert.deepEqual(rules(six), ["reference_image_urls:x-items-total"]);
  assert.match(six[0].reason, /at most 5 items in total .* \(got 6\)/);
  assert.deepEqual([six[0].kind, six[0].max, six[0].count, six[0].fields], ["total_max", 5, 6, ["reference_image_urls", "reference_video_urls"]]);
  assert.equal(validateRequest(R2V, {})[1].kind, "any_of");
});

test("x-limits checks the files described by opts.files", () => {
  const body = { reference_image_urls: [U("i.png")], reference_video_urls: [U("v0.mp4"), U("v1.mp4")] };
  assert.deepEqual(validateRequest(SEEDANCE, body), []);
  const files = { [U("v0.mp4")]: { seconds: 9 }, [U("v1.mp4")]: { seconds: 8 } };
  const errs = validateRequest(SEEDANCE, body, { files });
  assert.deepEqual(errs, [{ field: "reference_video_urls", rule: "x-limits", reason: "at most 15 s in total (got 17 s)" }]);
  const r2v = validateRequest(R2V, { prompt: "p", reference_video_urls: [U("v.mp4")] }, { files: { [U("v.mp4")]: { seconds: 31 } } });
  assert.deepEqual(rules(r2v), ["reference_video_urls:x-limits"]);
});

test("a bare input_schema works too: false, union types, if/then, nested objects", () => {
  const js = {
    $schema: "https://json-schema.org/draft/2020-12/schema",
    type: "object",
    properties: {
      seed: false,
      input: { type: ["string", "array"], items: { type: "string" } },
      task: { type: "string", enum: ["generate", "extend"] },
      continue_at: { type: "number" },
      groups: { type: "array", items: { type: "object", properties: { text: { type: "string", maxLength: 3 } }, required: ["text"] } },
      size: { type: "string" },
    },
    allOf: [
      { if: { properties: { task: { const: "extend" } }, required: ["task"] }, then: { required: ["continue_at"] }, description: "extend needs continue_at" },
    ],
    "x-pixel-bounds": [{ property: "size", max: 1000000 }],
  };
  assert.deepEqual(validateRequest(js, { input: "a" }), []);
  assert.deepEqual(validateRequest(js, { input: ["a", "b"] }), []);
  assert.deepEqual(rules(validateRequest(js, { input: 3 })), ["input:type"]);
  assert.deepEqual(rules(validateRequest(js, { seed: 1 })), ["seed:false"]);
  assert.deepEqual(validateRequest(js, { task: "extend" }), [{ field: "continue_at", rule: "if", reason: "extend needs continue_at", kind: "other", fields: ["task", "continue_at"] }]);
  assert.deepEqual(rules(validateRequest(js, { groups: [{ text: "abcd" }, {}] })), ["groups[0].text:maxLength", "groups[1].text:required"]);
  assert.deepEqual(rules(validateRequest(js, { size: "2000x1000" })), ["size:x-pixel-bounds"]);
});

test("a model without input_schema is still checked by its legacy options", () => {
  const legacy = { id: "L", object: "model", capability: "image", options: { inputs: { prompt: { type: "string", presence: "required" } } } };
  assert.deepEqual(validateRequest(legacy, {}), [{ field: "prompt", reason: "required" }]);
});

test("describeRules: every cross-field rule by kind, before anything is wrong", () => {
  const s = describeRules(SEEDANCE);
  assert.deepEqual(s.map((r) => `${r.kind}:${r.when ?? ""}:${r.fields}`), [
    "one_mode::first_frame_url,last_frame_url,reference_image_urls,reference_video_urls,reference_audio_urls",
    "requires_all:last_frame_url:first_frame_url",
    "requires_any:reference_audio_urls:reference_image_urls,reference_video_urls",
  ]);
  assert.deepEqual(s[0].modes.map((m) => m.name), ["keyframe", "reference"]);
  assert.equal(s[1].description, "last_frame_url needs first_frame_url");
  assert.deepEqual(describeRules(R2V).map((r) => `${r.kind}:${r.min ?? ""}:${r.max ?? ""}`), ["any_of::", "total_max::5"]);
  // A minimum over several arrays, which no live model declares any more.
  const totals = {
    type: "object",
    properties: {
      imgs: { type: "array", "x-media": "image", "x-role": "reference" },
      vids: { type: "array", "x-media": "video", "x-role": "reference" },
    },
    "x-items-total": [{ properties: ["imgs", "vids"], min: 1, max: 5 }],
  };
  assert.deepEqual(describeRules(totals).map((r) => `${r.kind}:${r.min ?? ""}:${r.max ?? ""}`), ["total_min:1:", "total_max::5"]);
  assert.deepEqual(validateRequest(totals, {}).map((e) => `${e.field}:${e.rule}:${e.kind}`), ["imgs:x-items-total:total_min"]);
  assert.deepEqual(describeRules(SEEDANCE.input_schema), s);
  const js = {
    type: "object",
    properties: {},
    allOf: [
      { not: { required: ["voice", "reference_audio_url"] }, description: "Use at most one of voice, reference_audio_url" },
      { not: { anyOf: [{ required: ["a", "b"] }, { required: ["a", "c"] }, { required: ["b", "c"] }] }, description: "at most one of a, b, c" },
      { anyOf: [{ required: ["a"] }, { required: ["b"] }], if: { required: ["c"] }, description: "hand-written" },
    ],
  };
  assert.deepEqual(describeRules(js).map((r) => `${r.kind}:${r.fields}`), ["not_together:voice,reference_audio_url", "not_together:a,b,c", "other:a,b,c"]);
  const both = validateRequest(js, { a: 1, b: 2, voice: "v" });
  assert.deepEqual(both.map((p) => `${p.kind}:${p.fields}`), ["not_together:a,b"]);
});

// ─── field helpers read input_schema ─────────────────────────────────

test("acceptsField / requiresField / allowedValuesFor / reasoningEffort read input_schema", () => {
  assert.equal(acceptsField(SEEDANCE, "first_frame_url"), true);
  assert.equal(acceptsField(SEEDANCE, "seed"), false);
  assert.equal(requiresField(R2V, "prompt"), true);
  assert.equal(requiresField(SEEDANCE, "prompt"), false);
  assert.deepEqual(allowedValuesFor(SEEDANCE, "resolution"), ["480p", "720p", "1080p", "4k"]);
  const chat = {
    id: "C", object: "model", capability: "text",
    input_schema: { type: "object", properties: { reasoning_effort: { type: "string", enum: ["low", "high"], default: "low" }, seed: false } },
  };
  assert.deepEqual(reasoningEffort(chat), { levels: ["low", "high"], default: "low" });
  assert.equal(acceptsField(chat, "seed"), false);
  assert.equal(reasoningEffort({ ...chat, input_schema: { type: "object", properties: {} } }), null);
});

// ─── media placement ─────────────────────────────────────────────────

test("mediaSlots: every x-media property, by x-ui.order", () => {
  const slots = mediaSlots(SEEDANCE);
  assert.deepEqual(slots.map((s) => `${s.property}:${s.media}:${s.role}:${s.max}`), [
    "first_frame_url:image:first_frame:1",
    "last_frame_url:image:last_frame:1",
    "reference_image_urls:image:reference:9",
    "reference_video_urls:video:reference:3",
    "reference_audio_urls:audio:reference:3",
  ]);
  assert.deepEqual(slots[3].limits, { total_max_seconds: 15 });
  assert.deepEqual(mediaSlots(SEEDANCE.input_schema), slots);
});

test("inputModes: x-modes options plus the slots in none; default, else the first", () => {
  const m = inputModes(SEEDANCE);
  assert.equal(m.name, "mode");
  assert.deepEqual(m.modes.map((x) => `${x.name}:${x.slots.map((s) => s.property).join(",")}`), [
    "keyframe:first_frame_url,last_frame_url",
    "reference:reference_image_urls,reference_video_urls,reference_audio_urls",
  ]);
  assert.equal(m.default.name, "reference");
  assert.equal(inputModes(GROK).default.name, "keyframe");
  const one = inputModes(model("LTX 2.5 Fast"));
  assert.equal(one.modes.length, 1);
  assert.equal(one.modes[0].name, "");
});

test("pickMode: the default when the files fit it, else the first mode they fit", () => {
  assert.equal(pickMode(GROK, { image: 1 }).name, "keyframe");
  assert.equal(pickMode(GROK, { image: 2 }).name, "reference");
  assert.equal(pickMode(GROK, { image: 1 }, "reference").name, "reference");
  assert.equal(pickMode(SEEDANCE, { image: 2 }, "keyframe").name, "keyframe");
  assert.equal(pickMode(SEEDANCE, { image: 2 }, "nope").name, "reference");
});

test("placeMedia: frames beside a same-media reference array are left alone; leftovers are counted", () => {
  const r2v = pickMode(R2V, { image: 2 });
  assert.deepEqual(placeMedia(r2v, { image: 2 }).placed.map((p) => `${p.slot.property}=${p.items}`), ["reference_image_urls=0,1"]);
  const frames = pickMode(SEEDANCE, {}, "keyframe");
  const p = placeMedia(frames, { image: 3, video: 1 });
  assert.deepEqual(placedFields(p, { image: ["a", "b", "c"], video: ["v"] }), { first_frame_url: "a", last_frame_url: "b" });
  assert.deepEqual(p.left, { image: 1, video: 1, audio: 0 });
});

test("placeMedia: x-items-total caps the arrays together", () => {
  const js = {
    type: "object",
    properties: {
      imgs: { type: "array", "x-media": "image", "x-role": "reference", maxItems: 4 },
      vids: { type: "array", "x-media": "video", "x-role": "reference", maxItems: 4 },
    },
    "x-items-total": [{ properties: ["imgs", "vids"], max: 5 }],
  };
  const p = placeMedia(inputModes(js).default, { image: 4, video: 3 });
  assert.deepEqual(p.placed.map((x) => `${x.slot.property}=${x.items.length}`), ["imgs=4", "vids=1"]);
  assert.deepEqual(p.left, { image: 0, video: 2, audio: 0 });
});

test("citation: x-cite template and base", () => {
  const ref = (m, property = "reference_image_urls") => mediaSlots(m).find((s) => s.property === property);
  assert.equal(citation(ref(GROK), 0), "<IMAGE_0>");
  assert.equal(citation(ref(R2V), 1), "Image 2");
  assert.equal(citation(ref(model("Wan 3.0"), "reference_audio_urls"), 0), "Audio 1");
  assert.equal(citation(ref(model("Happyhorse 1.1 R2V")), 2), "character3");
  // Seedance declares none: "@图片N", the one way to cite on every model
  // (docs/input-schema.md section 6), is its own writing.
  for (const s of mediaSlots(SEEDANCE)) assert.equal(citation(s, 0), null);
  assert.equal(citation(mediaSlots(GROK).find((s) => s.property === "source_image_url"), 0), null);
});

test("every wiring of every video model routes as mcanvas records it (1050)", () => {
  const lines = readFileSync(join(here, "fixtures/video-routing.txt"), "utf8").split("\n").filter(Boolean);
  const pre = { image: "i", video: "v", audio: "a" };
  const ext = { image: "png", video: "mp4", audio: "mp3" };
  let m;
  let n = 0;
  const wrong = [];
  for (const line of lines) {
    if (line.startsWith("## ")) {
      m = model(line.slice(3));
      assert.ok(m, line);
      continue;
    }
    const [, mode, i, v, a, verdict, rest] = /^(\S+)\s+i(\d) v(\d) a(\d)  (OK|NO)  (.*)$/.exec(line);
    const counts = { image: +i, video: +v, audio: +a };
    const want = { "-": undefined, keyframes: "keyframe", references: "reference" }[mode];
    const placement = placeMedia(pickMode(m, counts, want), counts);
    const urls = Object.fromEntries(Object.entries(counts).map(([k, c]) => [k, Array.from({ length: c }, (_, j) => U(`${pre[k]}${j}.${ext[k]}`))]));
    const fields = placedFields(placement, urls);
    // The canvas fills the other required fields from the model's defaults.
    const js = m.input_schema;
    const params = Object.fromEntries((js.required ?? []).filter((k) => !js.properties[k]["x-media"]).map((k) => [k, js.properties[k].default ?? js.properties[k].minimum]));
    const left = placement.left.image + placement.left.video + placement.left.audio;
    const refused = left > 0 || validateRequest(m, { ...params, prompt: "p", ...fields }).length > 0;
    const sent = Object.keys(fields).sort().map((k) => `${k}=${[fields[k]].flat().map((u) => u.slice(U("").length)).join(",")}`).join(" ") || "(no media)";
    const ok = verdict === "NO" ? refused : !refused && sent === rest;
    if (!ok) wrong.push(`${m.id} | ${line}\n   got ${refused ? "NO" : `OK  ${sent}`}`);
    n++;
  }
  assert.equal(n, 1050);
  assert.deepEqual(wrong, []);
});
