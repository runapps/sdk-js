// The legacy options schema (`options.inputs` / `.constraints` /
// `.catalog`), deprecated: models now publish `input_schema` (JSON Schema
// 2020-12, docs/input-schema.md), and these keys leave /v1/models no
// earlier than 2027-03-01. acceptsField / requiresField / allowedValuesFor
// read `input_schema` when the model has one.
/**
 * Normalize either legacy `string[][]` or new `Group[]` into a
 * uniform `Group[]`. Mirror of sdk-go's `Group.UnmarshalJSON`.
 * @deprecated Legacy options schema; `input_schema` has `x-modes`.
 */
export function normalizeGroups(g) {
    if (!g)
        return [];
    return g.map(item => Array.isArray(item) ? { fields: item } : item);
}
/**
 * Parse the model's wire-format `options` blob into the typed Schema.
 * Returns null when the model has no options or the blob can't be
 * structurally decoded — callers fall back to whatever default
 * behaviour they had pre-schema.
 * @deprecated Read `model.input_schema` (docs/input-schema.md); voices
 * and emotions are in its `x-catalog`.
 */
export function getOptionsSchema(model) {
    const opts = model.options;
    if (!opts || typeof opts !== "object")
        return null;
    // The Model interface types options as Record<string, unknown>;
    // Schema has the same JSON layout, so a structural cast is safe
    // as long as the gateway emits the wire shape we expect. SDK
    // consumers should call validateRequest() to surface errors —
    // this getter is a thin typed view over the same data.
    return opts;
}
const prop = (model, name) => model.input_schema?.properties?.[name];
/**
 * True iff the model takes the request field `name` (listed and not
 * forbidden). Use for "should I show this UI chip" decisions.
 */
export function acceptsField(model, name) {
    if (model.input_schema)
        return !!prop(model, name);
    const f = getOptionsSchema(model)?.inputs?.[name];
    if (!f)
        return false;
    return f.presence !== "forbidden";
}
/**
 * True iff the model requires `name`. Use for red-star UI marks and
 * submit-button gating.
 */
export function requiresField(model, name) {
    if (model.input_schema)
        return (model.input_schema.required ?? []).includes(name);
    return getOptionsSchema(model)?.inputs?.[name]?.presence === "required";
}
/**
 * The values `name` may take (its `enum`), or null if it has none.
 * Use to populate dropdown options on the client.
 */
export function allowedValuesFor(model, name) {
    if (model.input_schema) {
        const p = prop(model, name);
        return (p && p.enum) || null;
    }
    return getOptionsSchema(model)?.inputs?.[name]?.enum ?? null;
}
//# sourceMappingURL=model_options.js.map