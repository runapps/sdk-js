// The legacy options schema (`options.inputs` / `.constraints` /
// `.catalog`), deprecated: models now publish `input_schema` (JSON Schema
// 2020-12, docs/input-schema.md), and these keys leave /v1/models no
// earlier than 2027-03-01. acceptsField / requiresField / allowedValuesFor
// read `input_schema` when the model has one.

import type { Model } from "./models.js";
import type { PropertySchema } from "./input_schema.js";

/** Wire-format options shape returned by /v1/models.
 *  @deprecated Read `model.input_schema` (docs/input-schema.md). */
export interface Schema {
  /**
   * Per-field constraints, keyed by canonical request field name
   * (matching the JSON keys on Image/Video/Speech/Embed/Transcribe
   * params). A field absent from this map is NOT accepted by the
   * model.
   */
  inputs?: Record<string, FieldSchema>;
  /** Cross-field rules. */
  constraints?: Constraint[];
  /** Rich content (TTS voices, emotions). */
  catalog?: Catalog;
}

/** @deprecated Part of the legacy options schema; read `model.input_schema`. */
export interface FieldSchema {
  type:
    | "string"
    | "int"
    | "float"
    | "bool"
    | "url"
    | "url[]"
    | "string[]"
    | "file";
  /** Default when omitted is "optional". */
  presence?: "required" | "optional" | "forbidden";
  min?: number;
  max?: number;
  default?: unknown;
  enum?: unknown[];
  max_items?: number;
  /** Lower-bound counterpart of max_items. Applies to array types
   *  AND `repeatable` object groups. Nil = no minimum. */
  min_items?: number;
  /**
   * What the model does with a media input:
   *   "first_frame" — the clip opens on this image
   *   "last_frame"  — the clip ends on this image
   *   "source"      — what gets processed (video to edit, portrait to
   *                   animate, driving audio)
   *   "motion"      — a video whose motion alone is used
   *   "reference"   — 1..N guides (subjects, style, voices)
   */
  role?: "first_frame" | "last_frame" | "source" | "motion" | "reference";
  /** Kind of file a media input takes. Set on every media field. */
  media?: "image" | "video" | "audio";
  /** MIME types taken (e.g. ["audio/mpeg"]) when narrower than the
   *  usual formats for `media`; absent = the usual formats. */
  accept?: string[];
  /** When present, this field is a structured sub-object. The wire
   *  value is `{<inner-name>: <value>, ...}` matching this inner
   *  schema; renderers recurse into it. With `repeatable: true` the
   *  wire value becomes an array of such objects (e.g. multi-utterance
   *  TTS "+ add another group"). */
  fields?: Record<string, FieldSchema>;
  /** Pairs with `fields`: array-of-objects rather than a single
   *  nested object. Ignored when `fields` is absent. */
  repeatable?: boolean;

  // ─── Display metadata — drives auto-rendered playground / form UIs.
  // All optional; renderers fall back to type/role-based rendering
  // when absent. See API.md "Options schema" for the full vocabulary.

  /** Human-readable display label. Falls back to the field name. */
  label?: string;
  /** One-sentence tooltip / sub-text explainer. */
  help?: string;
  /**
   * Widget override hint:
   *   "textarea"     — large multi-line string
   *   "slider"       — numeric with min/max
   *   "radio"        — small enum
   *   "voice_picker" — string with values from catalog.voices
   *   "code"         — long string with syntax highlighting
   *   "segmented"    — pill-shaped row of enum values (compact,
   *                    horizontal). Best for short ordered enums
   *                    like the resolution tier (512P / 1K / 2K /
   *                    4K) in image generation. Renders as a single
   *                    line; selected option has solid background.
   *   "tile"         — grid of square cards, each carrying a small
   *                    visual proxy for the value (aspect-ratio
   *                    shape icon, or fit-brackets for the
   *                    "adaptive" sentinel). Used for aspect_ratio
   *                    in image generation. When the enum includes
   *                    "adaptive" or "auto", that entry is
   *                    promoted to a row-spanning anchor block.
   *   "tabs"         — horizontal tab strip. Same data contract as
   *                    "radio" but a different visual. Drives
   *                    `ui.show_when` on sibling fields.
   *   "card_group"   — bordered card containing the field's nested
   *                    `fields`. With `repeatable: true` the card
   *                    becomes a "+ add another"-able stack.
   * Unknown values fall back to the type default (forward-compat).
   */
  widget?: string;
  /**
   * Nested presentational hints:
   *   "group" (string)      — sectional grouping ("main"/"advanced"/"output").
   *   "order" (int)         — display order within the group; lower first.
   *   "card_label" (string) — title above a card_group; "{{i}}" is
   *                           substituted with the card index for
   *                           repeatable groups.
   *   "show_when" ({field, equals} or {field, in: [...]})
   *                         — purely-visual conditional: hide this
   *                           field unless a sibling's value matches.
   *                           Validator ignores it; server still
   *                           accepts conditionally-hidden fields.
   */
  ui?: {
    group?: string;
    order?: number;
    card_label?: string;
    show_when?: { field: string; equals?: unknown; in?: unknown[] };
    [k: string]: unknown;
  };
}

/** @deprecated Part of the legacy options schema; read `model.input_schema`. */
export type ConstraintKind =
  | "any_of_required"
  | "mutually_exclusive"
  | "group_mutex"
  | "requires_all"
  | "requires_any"
  | "items_total"
  | "pixel_bounds";

/** @deprecated Part of the legacy options schema; read `model.input_schema`. */
export interface Group {
  /** Stable id; also the value the discriminator field
   *  (`Constraint.name`) takes when this group is active. */
  name?: string;
  /** Tab strip display label. Falls back to `name`. */
  label?: string;
  fields: string[];
}

/** @deprecated Part of the legacy options schema; read `model.input_schema`. */
export interface Constraint {
  kind: ConstraintKind;
  fields?: string[];
  /**
   * On a `group_mutex` constraint, names the discriminator field
   * selecting which group is active. The renderer auto-injects a
   * `tabs` input with this name (enum = group names) and gives
   * every group member an implicit `show_when` pointing at it.
   * When omitted, the constraint behaves as legacy anonymous-group
   * mutex — all members render flat, mutex enforced at submit.
   */
  name?: string;
  /**
   * Human-readable title for the synthesized tab widget (e.g.
   * "Animation mode"). Falls back to `name` when omitted.
   */
  label?: string;
  /**
   * Used by `group_mutex`. Wire shape is either the legacy
   * `string[][]` (each `[a,b,...]` reads as an anonymous
   * `{fields:[a,b,...]}` Group) or the new `Group[]`. Consumers
   * should normalize via `normalizeGroups()` before reading.
   */
  groups?: Group[] | string[][];
  /** On a named `group_mutex`: the group a client starts on when the
   *  user hasn't picked one. Absent = the first group. */
  default?: string;
  /**
   * Used by `requires_all` and `requires_any`: when this field is set,
   * every `then` field (`requires_all`) or at least one of them
   * (`requires_any`) must be set too.
   */
  when?: string;
  then?: string[];
  /** `items_total`: the item count across `fields` (each array entry
   *  and each set single-value field counts 1) must be within
   *  [min, max]. `pixel_bounds`: the pixel range. */
  min?: number;
  max?: number;
}

/**
 * Normalize either legacy `string[][]` or new `Group[]` into a
 * uniform `Group[]`. Mirror of sdk-go's `Group.UnmarshalJSON`.
 * @deprecated Legacy options schema; `input_schema` has `x-modes`.
 */
export function normalizeGroups(g: Constraint["groups"]): Group[] {
  if (!g) return [];
  return g.map(item =>
    Array.isArray(item) ? { fields: item as string[] } : (item as Group),
  );
}

/** @deprecated Part of the legacy options schema; read `model.input_schema`. */
export interface Catalog {
  voices?: Array<Record<string, unknown>>;
  emotions?: string[];
}

/**
 * Parse the model's wire-format `options` blob into the typed Schema.
 * Returns null when the model has no options or the blob can't be
 * structurally decoded — callers fall back to whatever default
 * behaviour they had pre-schema.
 * @deprecated Read `model.input_schema` (docs/input-schema.md); voices
 * and emotions are in its `x-catalog`.
 */
export function getOptionsSchema(model: Model): Schema | null {
  const opts = model.options;
  if (!opts || typeof opts !== "object") return null;
  // The Model interface types options as Record<string, unknown>;
  // Schema has the same JSON layout, so a structural cast is safe
  // as long as the gateway emits the wire shape we expect. SDK
  // consumers should call validateRequest() to surface errors —
  // this getter is a thin typed view over the same data.
  return opts as unknown as Schema;
}

const prop = (model: Model, name: string): PropertySchema | false | undefined =>
  model.input_schema?.properties?.[name];

/**
 * True iff the model takes the request field `name` (listed and not
 * forbidden). Use for "should I show this UI chip" decisions.
 */
export function acceptsField(model: Model, name: string): boolean {
  if (model.input_schema) return !!prop(model, name);
  const f = getOptionsSchema(model)?.inputs?.[name];
  if (!f) return false;
  return f.presence !== "forbidden";
}

/**
 * True iff the model requires `name`. Use for red-star UI marks and
 * submit-button gating.
 */
export function requiresField(model: Model, name: string): boolean {
  if (model.input_schema) return (model.input_schema.required ?? []).includes(name);
  return getOptionsSchema(model)?.inputs?.[name]?.presence === "required";
}

/**
 * The values `name` may take (its `enum`), or null if it has none.
 * Use to populate dropdown options on the client.
 */
export function allowedValuesFor(model: Model, name: string): unknown[] | null {
  if (model.input_schema) {
    const p = prop(model, name);
    return (p && p.enum) || null;
  }
  return getOptionsSchema(model)?.inputs?.[name]?.enum ?? null;
}
