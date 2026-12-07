// estimateCost against what the gateway's quote endpoint answered on
// 2026-12-07 for the same params (price tables: fixtures/price-models-
// 2026-12-07.json, that day's catalogue). Runs against the COMPILED dist/.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { estimateCost, unitCostRange } from "../dist/index.js";

const { models } = JSON.parse(
  readFileSync(new URL("./fixtures/price-models-2026-12-07.json", import.meta.url), "utf8"),
);
const model = (id) => models.find((m) => m.id === id);
const near = (a, b, places) => assert.ok(Math.abs(a - b) < 10 ** -places / 2, `${a} ≉ ${b}`);

// [model, params, quoted USD]
const VIDEO = [
  ["Seedance 2.5", { resolution: "720p", duration: 5 }, 1.1251],
  ["Seedance 2.5", { resolution: "1080p", duration: 5 }, 2.7852],
  ["Seedance 2.0", { resolution: "4k", duration: 5 }, 3.7375],
  ["Veo 3.1", { resolution: "720p", duration: 8, generate_audio: true }, 3.36],
  ["Veo 3.1", { resolution: "720p", duration: 8, generate_audio: false }, 1.68],
  ["Veo 3.1", { resolution: "4k", duration: 8, generate_audio: true }, 5.04],
  ["MiniMax Hailuo 2.3", { resolution: "768P", duration: 6 }, 0.2943],
  ["MiniMax Hailuo 2.3", { resolution: "1080P", duration: 6 }, 0.5148],
  ["MiniMax Hailuo 3 (H3)", { resolution: "2K", duration: 5 }, 0.6825],
  ["Wan 3.0", { resolution: "1080P", duration: 5 }, 1.05],
  ["LTX 2.5 Pro", { resolution: "4k", duration: 6 }, 2.457],
  ["Grok Imagine Video", { resolution: "480p", duration: 8 }, 0.42],
  ["Happyhorse 1.1", { resolution: "480P", duration: 5 }, 0.3675],
];
const IMAGE = [
  ["Seedream 5.0", { resolution: "1K" }, 0.0445],
  ["Seedream 5.0", {}, 0.089],
  ["Nano Banana Pro", { resolution: "4K" }, 0.252],
  ["Nano Banana Pro", { resolution: "1K", n: 2 }, 0.1407], // no `n` input: one picture
  ["GPT Image", { n: 2 }, 0.1134], // priced by quality: the default's
  ["Qwen Image 3.0 Pro", { resolution: "2K", n: 2 }, 0.1575],
  ["Grok Imagine", { resolution: "2k" }, 0.063],
];

test("video: per second at the resolution's row, with sound where it costs more", () => {
  for (const [id, params, quoted] of VIDEO) near(estimateCost(model(id), { prompt: "x", ...params }).total_cost, quoted, 2);
});

test("image: per picture at the quality's or resolution's row, n only where the model takes it", () => {
  for (const [id, params, quoted] of IMAGE) near(estimateCost(model(id), { prompt: "x", ...params }).total_cost, quoted, 3);
});

test("the answer says how it was reached", () => {
  const e = estimateCost(model("Veo 3.1"), { resolution: "720p", duration: 8, generate_audio: true });
  assert.deepEqual(
    { units: e.units, unit: e.unit, rate: e.rate, note: e.note },
    { units: 8, unit: "second", rate: "720p+audio", note: "720p+audio · 8 s" },
  );
  near(e.unit_cost, 0.42, 4);
});

test("left out: the model's default resolution and length; sound off unless asked", () => {
  const veo = estimateCost(model("Veo 3.1"), {});
  assert.equal(veo.rate, "720p");
  assert.equal(veo.units, 8);
  assert.equal(estimateCost(model("Veo 3.1"), { audio: true, duration: 4 }).rate, "720p+audio");
});

test("frames count at 24 a second; a fraction of a second is cut", () => {
  assert.equal(estimateCost(model("Seedance 2.5"), { frames: 121 }).units, 6);
  assert.equal(estimateCost(model("Seedance 2.5"), { duration: 5.9 }).units, 5);
});

test("a resolution the table lacks is its dearest row, as billed", () => {
  const e = estimateCost(model("Seedance 2.5"), { resolution: "8k", duration: 1 });
  near(e.total_cost, 0.5571, 4);
});

test("a table by mode goes by the model's default mode", () => {
  near(estimateCost(model("Wan 2.2 Animate Move"), { duration: 1 }).unit_cost, 0.189, 4);
  near(estimateCost(model("Wan 2.2 Animate Move"), { duration: 1, mode: "wan-std" }).unit_cost, 0.126, 4);
});

test("one price at every setting; null where the price is the result's", () => {
  const topaz = model("Topaz Upscale");
  const range = unitCostRange(topaz);
  assert.equal(range.min, range.max);
  assert.equal(estimateCost({ ...model("Seedream 5.0"), fixed_price: false }, {}), null);
  assert.equal(estimateCost({ ...model("Seedream 5.0"), capability: "text_to_speech" }, {}), null);
});

test("a picker's range is the table's cheapest and dearest", () => {
  assert.deepEqual(unitCostRange(model("Seedance 2.5")), { min: 0.1041, max: 0.5571 });
  assert.deepEqual(unitCostRange(model("Veo 3.1")), { min: 0.21, max: 0.63 });
});

test("a model in the legacy options form", () => {
  const legacy = {
    id: "L",
    capability: "image_generation",
    fixed_price: true,
    fixed_cost: 1200,
    options: { inputs: { n: { type: "integer" } } },
  };
  near(estimateCost(legacy, { n: 2 }).total_cost, 0.24, 4);
  near(estimateCost({ ...legacy, options: {} }, { n: 2 }).total_cost, 0.12, 4);
});
