/**
 * What a call costs by the catalogue alone, without asking the gateway:
 * `estimateCost(model, params)` takes the call's own params — the same
 * ones `generate` and `quote` take — and answers in `Quote`'s shape.
 *
 * It follows the gateway's billing rules for a model with a fixed price:
 *
 * - video is billed per second at the rate of its resolution, the
 *   "<resolution>+audio" row while `generate_audio` (or `audio`) is true;
 *   the seconds are `duration` (whole seconds), else `frames` at 24 fps,
 *   else the model's default length (5 s when it states none);
 * - an image per picture at the rate of its quality where the table prices
 *   quality (GPT Image), else of its resolution; `n` pictures where the
 *   model takes `n`, one where it doesn't;
 * - a field the params leave out is the model's default for it; a
 *   resolution the table doesn't list is billed at the table's dearest row.
 *
 * What the request itself adds — a fee per reference picture, the seconds
 * of a reference clip, a surcharge for a long clip — and any fee the
 * platform or the app's creator adds are in `quote` only: use this for a
 * number shown at once, offline or for many calls, and `quote` for the
 * exact charge before a dear call starts. Null when the price depends on
 * what the call returns (tokens, the length of speech, an upscale's size).
 */

import type { Model } from "./models.js";
import type { Quote } from "./quote.js";

export interface CostEstimate extends Quote {
  /** USD a unit: a second of video, or a picture. */
  unit_cost: number;
  /** How many units: seconds, or pictures. */
  units: number;
  unit: "second" | "image";
  /** The row of `fixed_cost_by_resolution` it is billed at ("1080p+audio",
   *  "high"); absent for a model with one price. */
  rate?: string;
}

/** 1 USD = 10,000 pips. */
const PIPS = 10_000;

type Params = Record<string, unknown>;

/** The model's field `name`: its JSON Schema property, else the legacy
 *  `options.inputs` entry; undefined when the model doesn't take it. */
function field(model: Model, name: string): { default?: unknown } | undefined {
  if (model.input_schema) {
    const p = model.input_schema.properties?.[name];
    return p && typeof p === "object" ? (p as { default?: unknown }) : undefined;
  }
  const inputs = (model.options as { inputs?: Record<string, { default?: unknown; presence?: string }> } | undefined)
    ?.inputs;
  const f = inputs?.[name];
  return f && f.presence !== "forbidden" ? f : undefined;
}

const text = (v: unknown): string | undefined => (typeof v === "string" && v !== "" ? v : undefined);
const positive = (v: unknown): number | undefined => (typeof v === "number" && v > 0 ? v : undefined);

/** The params' `name`, else the model's default for it. */
const choice = (model: Model, params: Params, name: string): string | undefined =>
  text(params[name]) ?? text(field(model, name)?.default);

/** `key`'s row of a price table, whatever its case. */
function row(table: Record<string, number>, key: string | undefined): [string, number] | undefined {
  if (!key) return undefined;
  const k = key.toLowerCase();
  return Object.entries(table).find(([r]) => r.toLowerCase() === k);
}

function dearest(table: Record<string, number>): [string, number] {
  return Object.entries(table).reduce((a, b) => (b[1] > a[1] ? b : a));
}

const usd = (pips: number) => pips / PIPS;

/** USD a unit costs at `params`, and the table row it comes from. */
function rateOf(model: Model, params: Params, video: boolean): { pips: number; rate?: string } {
  const table = model.fixed_cost_by_resolution;
  if (!table || Object.keys(table).length === 0) return { pips: model.fixed_cost };
  const hit = (r: [string, number] | undefined) => (r ? { pips: r[1], rate: r[0] } : undefined);
  if (!video) {
    const quality = hit(row(table, choice(model, params, "quality")));
    if (quality) return quality;
  }
  const resolution = choice(model, params, "resolution");
  if (resolution) {
    const audio = video && (params.generate_audio ?? params.audio) === true;
    return (
      (audio ? hit(row(table, `${resolution}+audio`)) : undefined) ??
      hit(row(table, resolution)) ??
      hit(dearest(table))!
    );
  }
  // A table by something else (Wan Animate's mode), else the default's price.
  return hit(row(table, choice(model, params, "mode"))) ?? { pips: model.fixed_cost };
}

/**
 * What `generate(model.id, params)` would cost at the model's list price,
 * in USD, or null when that isn't known before the call.
 *
 * ```ts
 * const [seedance] = (await client.models.list()).filter((m) => m.id === "Seedance 2.5");
 * estimateCost(seedance, { prompt: "a wave", resolution: "1080p", duration: 5 });
 * // { total_cost: 2.7855, unit_cost: 0.5571, units: 5, unit: "second", rate: "1080p", note: "1080p · 5 s" }
 * ```
 */
export function estimateCost(model: Model, params: Params = {}): CostEstimate | null {
  if (!model.fixed_price || !(model.fixed_cost > 0)) return null;
  const video = model.capability === "video_generation";
  const image = model.capability === "image_generation" || model.capability === "image_edit";
  if (!video && !image) return null;
  const { pips, rate } = rateOf(model, params, video);
  let units: number;
  if (video) {
    const duration = positive(params.duration);
    const frames = positive(params.frames);
    units = duration
      ? Math.max(1, Math.trunc(duration))
      : frames
        ? Math.ceil(frames / 24)
        : (positive(field(model, "duration")?.default) ?? 5);
  } else {
    units = field(model, "n") ? Math.max(1, Math.trunc(positive(params.n) ?? 1)) : 1;
  }
  const unit_cost = usd(pips);
  const each = video ? `${units} s` : `× ${units}`;
  return {
    total_cost: usd(pips * units),
    unit_cost,
    units,
    unit: video ? "second" : "image",
    ...(rate !== undefined && { rate }),
    note: rate ? `${rate} · ${each}` : each,
  };
}

/**
 * The cheapest and dearest a unit of `model` costs, in USD: equal for a
 * model with one price, else across its `fixed_cost_by_resolution` — for a
 * model picker, which shows no call's settings. Null without a fixed price.
 */
export function unitCostRange(model: Model): { min: number; max: number } | null {
  if (!model.fixed_price) return null;
  const rows = Object.values(model.fixed_cost_by_resolution ?? {});
  if (rows.length === 0) return { min: usd(model.fixed_cost), max: usd(model.fixed_cost) };
  return { min: usd(Math.min(...rows)), max: usd(Math.max(...rows)) };
}
