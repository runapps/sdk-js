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
type Params = Record<string, unknown>;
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
export declare function estimateCost(model: Model, params?: Params): CostEstimate | null;
/**
 * The cheapest and dearest a unit of `model` costs, in USD: equal for a
 * model with one price, else across its `fixed_cost_by_resolution` — for a
 * model picker, which shows no call's settings. Null without a fixed price.
 */
export declare function unitCostRange(model: Model): {
    min: number;
    max: number;
} | null;
export {};
//# sourceMappingURL=cost.d.ts.map