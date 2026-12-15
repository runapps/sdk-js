import { appSlugOf } from "./apps.js";
import type { ReasoningEffort } from "./chat.js";
import type { InputSchema } from "./input_schema.js";
import type { Transport } from "./transport.js";

/**
 * One model available on the gateway. Pricing is in **pips** (1 USD =
 * 1,000,000 pips), per million tokens — multiply by tokens / 10⁶ for the
 * billed pip cost, or by tokens / 10¹² for USD.
 */
export interface Model {
  id: string;
  object: string;
  capability: string;
  provider?: string;
  /**
   * The model the platform uses for this capability when a request names
   * none: the one the admin starred in the gateway settings, else the
   * first of the capability. Exactly one model per capability carries it.
   * Use `defaultModel` to pick it out of a list.
   */
  is_default?: boolean;
  /** One or two sentences about the model, set on the gateway. */
  description?: string;
  /**
   * Server-derived "what this model can actually do" tags
   * (e.g. {id:"t2v", label:"Text-to-Video"}, {id:"i2v", label:"Image-to-Video"}).
   * Use `hasCapabilityTag` for stable filter checks; iterate for display.
   * Labels are in English — frontends localise on their side.
   */
  capability_tags?: Tag[];
  /**
   * Accepted input modalities for chat models. Omitted on capabilities
   * where it doesn't apply (image generation, TTS, etc.). Mirrors
   * Anthropic / Gemini's own `inputModalities` field — operator-set on
   * the gateway, surfaced verbatim here.
   *
   * Canonical values: `"text"`, `"image"`, `"video"`, `"audio"`. The
   * list is open — future modalities ride through without an SDK
   * update. Use `acceptsModality` for the stable filter check.
   *
   * @example
   *   const videoCapable = models.filter(m => acceptsModality(m, "video"));
   */
  input_modalities?: string[];
  /**
   * A chat model's Artificial Analysis Intelligence Index (0–100, higher is
   * stronger), copied from artificialanalysis.ai on the gateway. Omitted for
   * models the index doesn't cover and for every other capability.
   */
  score?: number;
  /**
   * The request fields the model takes, as a JSON Schema (draft 2020-12)
   * with `x-` extensions (media roles, modes, …): see docs/input-schema.md.
   * Check a body with `validateRequest(model, body)`; place media files
   * with `mediaSlots` / `inputModes` / `pickMode` / `placeMedia`.
   */
  input_schema?: InputSchema;
  /**
   * Gateway options. Its `inputs` / `constraints` / `catalog` are the
   * legacy form of `input_schema`, generated from it until they are
   * retired (no earlier than 2027-03-01); read `input_schema` instead.
   */
  options?: Record<string, unknown>;
  input_price_per_mtok: number;
  output_price_per_mtok: number;
  fixed_price: boolean;
  /** Pips per unit (an image, a second of video or speech). */
  fixed_cost: number;
  /**
   * A second's price per resolution, in pips (16:9, no input video), for a
   * video model priced by resolution — Seedance bills tokens, so 1080p
   * costs about 2.5× 720p. `fixed_cost` is then the default resolution's.
   */
  fixed_cost_by_resolution?: Record<string, number>;
  max_tokens: number;
  max_input_tokens: number;
  icon_url?: string;
  available_voices?: string[];
}

/**
 * One capability tag. Mirrors options_schema.Tag on the gateway. IDs
 * are stable across releases; Labels are subject to translation.
 */
export interface Tag {
  id: string;
  label: string;
}

/**
 * The `reasoning_effort` levels a chat model takes and its default
 * (`undefined`: the upstream's own), or null when it can't think — read
 * from `input_schema.properties.reasoning_effort`, for building a selector.
 *
 * ```ts
 * const r = reasoningEffort(model); // { levels: ["none", "low", "high", "max"], default: "low" }
 * ```
 */
export const reasoningEffort = (
  model: Model,
): { levels: ReasoningEffort[]; default?: ReasoningEffort } | null => {
  const prop = model.input_schema?.properties?.reasoning_effort;
  const inputs = (model.options as { inputs?: Record<string, { enum?: unknown[]; default?: unknown }> } | undefined)?.inputs;
  const field = model.input_schema ? prop || undefined : inputs?.reasoning_effort;
  if (!field) return null;
  const levels = (field.enum ?? []).filter((v): v is ReasoningEffort => typeof v === "string");
  const def = typeof field.default === "string" ? (field.default as ReasoningEffort) : undefined;
  return def ? { levels, default: def } : { levels };
};

/** True iff `model.capability_tags` includes a tag with the given stable ID. */
export const hasCapabilityTag = (model: Model, id: string): boolean =>
  Array.isArray(model.capability_tags) &&
  model.capability_tags.some((t) => t.id === id);

/**
 * True iff the chat model accepts the given input modality. Lets you
 * filter by `"image"` / `"video"` / `"audio"` (or `"text"`, always
 * true for chat models that set the field at all) without remembering
 * whether the gateway uses canonical or aliased names.
 *
 * Returns `false` when `input_modalities` is unset — text-only is the
 * conservative default.
 *
 * @example
 *   const videoModels = (await client.models.list())
 *     .filter(m => acceptsModality(m, "video"));
 */
export const acceptsModality = (model: Model, modality: string): boolean =>
  Array.isArray(model.input_modalities) &&
  model.input_modalities.includes(modality);

export interface ModelListOptions {
  /** Filter to one capability (e.g. "text", "vision", "image", "tts"). */
  capability?: string;
}

/** True iff the gateway flag in `options[key]` is set. Accepts bool or numeric 1. */
function optBool(model: Model, key: string): boolean {
  const v = model.options?.[key];
  if (typeof v === "boolean") return v;
  if (typeof v === "number") return v !== 0;
  return false;
}

/** Convenience: TTS model accepts a reference audio clip as `voice`? */
export const supportsVoiceClone = (model: Model): boolean =>
  optBool(model, "supports_voice_clone");

/** Convenience: TTS model accepts a free-form `instruct_text` directive? */
export const supportsInstructText = (model: Model): boolean =>
  optBool(model, "supports_instruct_text");

/** Convenience: admin-set default voice for a TTS model, or null. */
export const defaultVoice = (model: Model): string | null => {
  const v = model.options?.["default_voice"];
  return typeof v === "string" ? v : null;
};

/**
 * The platform's default model among `models` — the admin-starred one for
 * the capability, else the first of the capability. With `capability`
 * given, only that capability is considered; without it, the first
 * default in list order (so pass a list from
 * `client.models.list({ capability })`). Null when the list has none.
 */
export const defaultModel = (models: Model[], capability?: string): Model | null => {
  const pool = capability ? models.filter((m) => m.capability === capability) : models;
  return pool.find((m) => m.is_default) ?? null;
};

/**
 * A place an app uses a model, declared under `"models"` in its
 * bundle.json, with the model a call naming it runs on now. A call names
 * the slot where a model's name goes: `model: "@architect"`.
 */
export interface ModelSlot {
  /** The slot's name; `"@" + name` is what a call passes as `model`. */
  name: string;
  /** What kind of model fills it: "text", "image_generation", … */
  capability: string;
  /** The tier the app asked for: "pro", "fast"; absent for the platform default. */
  tier?: string;
  /** What the place is called: one text, or by language (`{ zh, en }`). */
  label?: string | Record<string, string>;
  description?: string;
  /** The catalogue name of the model the slot uses now, for this caller. */
  model: string;
}

/** `"@" + name`: what a call passes as `model` to use a slot's model. */
export const slotModel = (name: string): string => "@" + name;

export class ModelsService {
  constructor(
    private readonly transport: Transport,
    private readonly project?: string,
  ) {}

  /**
   * List models available on the gateway. Pass `{ capability: "..." }` to
   * filter server-side. Needs no sign-in or key; a client already signed in
   * (or given a key) also gets the models an admin opened to that user only.
   */
  async list(
    opts: ModelListOptions = {},
    init?: { signal?: AbortSignal },
  ): Promise<Model[]> {
    let path = "/v1/models";
    if (opts.capability) {
      path += `?capability=${encodeURIComponent(opts.capability)}`;
    }
    // The catalogue is public: listing models never fetches a token, so it
    // never sends a signed-out user to sign in. A token already held goes
    // along, for the models open only to some users.
    const resp = await this.transport.getPublicJSON<{ data: Model[] }>(path, { ...init, withHeldToken: true });
    return resp.data;
  }

  /**
   * The app's model slots (bundle.json `"models"`), each with the model it
   * uses now: the platform's choice for that place of this app, else the
   * app's own default, else its tier's model, else the platform default.
   * To use one, pass `model: "@<name>"` (any call that takes a model); to
   * let the user override it, show `model` preselected in a picker and
   * send what they picked instead. Like `list()` it needs no sign-in and
   * never starts one. Empty for an app that declares none.
   */
  async slots(init?: { signal?: AbortSignal }): Promise<ModelSlot[]> {
    const fromHost = typeof location !== "undefined" ? appSlugOf(location.hostname) : "";
    const app = fromHost || this.project || "";
    const path = "/v1/models/slots" + (app ? `?app=${encodeURIComponent(app)}` : "");
    const resp = await this.transport.getPublicJSON<{ slots: ModelSlot[] }>(path, { ...init, withHeldToken: true });
    return resp.slots ?? [];
  }

  /**
   * The platform's default model for a capability (`"text"` unless given):
   * the admin-starred one, else the first. What a request without `model`
   * would use before the user's own preference. Null when the capability
   * has no models.
   */
  async default(capability = "text", init?: { signal?: AbortSignal }): Promise<Model | null> {
    return defaultModel(await this.list({ capability }, init), capability);
  }
}
