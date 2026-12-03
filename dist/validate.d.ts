import type { Schema } from "./model_options.js";
import type { FileFacts, InputSchema, RuleKind } from "./input_schema.js";
import type { Model } from "./models.js";
export interface ValidationError {
    field: string;
    reason: string;
    /** The keyword that failed (`maximum`, `required`, `dependentRequired`, `x-modes`, …).
     *  Set when checked against an `input_schema`. */
    rule?: string;
    /** On a broken cross-field rule (input_schema): what it says, by a stable name,
     *  with `fields` / `when` / `modes` / `min` / `max` / `count`; see RuleKind. */
    kind?: RuleKind;
    fields?: string[];
    when?: string;
    modes?: Array<{
        name: string;
        title?: string;
        fields: string[];
    }>;
    min?: number;
    max?: number;
    count?: number;
}
export interface ValidateOptions {
    /** What is known of the files the body links to (keyed by URL), to check `x-limits`. */
    files?: Record<string, FileFacts>;
}
/**
 * Every problem with a request body, at once, for a form to show; empty
 * when it passes. Pass the model: its `input_schema` is checked (the
 * standard keywords, the cross-field rules with their `description` as
 * the reason, `x-items-total`, `x-pixel-bounds`, and `x-limits` for the
 * files `opts.files` describes). Keys with an empty value (`""`, `[]`,
 * `{}`, `null`) count as not given; keys the schema doesn't list are not
 * checked.
 *
 * An `input_schema` object may be passed instead of the model. The legacy
 * `options` schema (`{inputs, constraints}`, or a model publishing no
 * `input_schema`) is still checked the old way; that form is deprecated.
 *
 * ```ts
 * const problems = validateRequest(model, { prompt, last_frame_url });
 * // [{ field: "last_frame_url", rule: "dependentRequired", reason: "last_frame_url needs first_frame_url" }]
 * ```
 */
export declare function validateRequest(schema: Model | InputSchema | Schema | null | undefined, req?: Record<string, unknown>, opts?: ValidateOptions): ValidationError[];
//# sourceMappingURL=validate.d.ts.map