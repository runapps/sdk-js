import { appSlugOf } from "./apps.js";
/**
 * The `reasoning_effort` levels a chat model takes and its default
 * (`undefined`: the upstream's own), or null when it can't think — read
 * from `input_schema.properties.reasoning_effort`, for building a selector.
 *
 * ```ts
 * const r = reasoningEffort(model); // { levels: ["none", "low", "high", "max"], default: "low" }
 * ```
 */
export const reasoningEffort = (model) => {
    const prop = model.input_schema?.properties?.reasoning_effort;
    const inputs = model.options?.inputs;
    const field = model.input_schema ? prop || undefined : inputs?.reasoning_effort;
    if (!field)
        return null;
    const levels = (field.enum ?? []).filter((v) => typeof v === "string");
    const def = typeof field.default === "string" ? field.default : undefined;
    return def ? { levels, default: def } : { levels };
};
/** True iff `model.capability_tags` includes a tag with the given stable ID. */
export const hasCapabilityTag = (model, id) => Array.isArray(model.capability_tags) &&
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
export const acceptsModality = (model, modality) => Array.isArray(model.input_modalities) &&
    model.input_modalities.includes(modality);
/** True iff the gateway flag in `options[key]` is set. Accepts bool or numeric 1. */
function optBool(model, key) {
    const v = model.options?.[key];
    if (typeof v === "boolean")
        return v;
    if (typeof v === "number")
        return v !== 0;
    return false;
}
/** Convenience: TTS model accepts a reference audio clip as `voice`? */
export const supportsVoiceClone = (model) => optBool(model, "supports_voice_clone");
/** Convenience: TTS model accepts a free-form `instruct_text` directive? */
export const supportsInstructText = (model) => optBool(model, "supports_instruct_text");
/** Convenience: admin-set default voice for a TTS model, or null. */
export const defaultVoice = (model) => {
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
export const defaultModel = (models, capability) => {
    const pool = capability ? models.filter((m) => m.capability === capability) : models;
    return pool.find((m) => m.is_default) ?? null;
};
/** `"@" + name`: what a call passes as `model` to use a slot's model. */
export const slotModel = (name) => "@" + name;
export class ModelsService {
    transport;
    project;
    constructor(transport, project) {
        this.transport = transport;
        this.project = project;
    }
    /**
     * List models available on the gateway. Pass `{ capability: "..." }` to
     * filter server-side. Needs no sign-in or key; a client already signed in
     * (or given a key) also gets the models an admin opened to that user only.
     */
    async list(opts = {}, init) {
        let path = "/v1/models";
        if (opts.capability) {
            path += `?capability=${encodeURIComponent(opts.capability)}`;
        }
        // The catalogue is public: listing models never fetches a token, so it
        // never sends a signed-out user to sign in. A token already held goes
        // along, for the models open only to some users.
        const resp = await this.transport.getPublicJSON(path, { ...init, withHeldToken: true });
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
    async slots(init) {
        const fromHost = typeof location !== "undefined" ? appSlugOf(location.hostname) : "";
        const app = fromHost || this.project || "";
        const path = "/v1/models/slots" + (app ? `?app=${encodeURIComponent(app)}` : "");
        const resp = await this.transport.getPublicJSON(path, { ...init, withHeldToken: true });
        return resp.slots ?? [];
    }
    /**
     * The platform's default model for a capability (`"text"` unless given):
     * the admin-starred one, else the first. What a request without `model`
     * would use before the user's own preference. Null when the capability
     * has no models.
     */
    async default(capability = "text", init) {
        return defaultModel(await this.list({ capability }, init), capability);
    }
}
//# sourceMappingURL=models.js.map