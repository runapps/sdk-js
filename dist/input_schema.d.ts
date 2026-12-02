import type { Model } from "./models.js";
/** A JSON Schema node, as decoded JSON. */
export type JSONSchema = {
    [k: string]: any;
} | boolean;
export type MediaKind = "image" | "video" | "audio";
export type MediaRole = "first_frame" | "last_frame" | "source" | "motion" | "reference";
/** `x-limits` of a media property. */
export interface MediaLimits {
    min_seconds?: number;
    max_seconds?: number;
    total_max_seconds?: number;
    max_bytes?: number;
}
/** `x-cite` of a media array: item i is cited as `template` with {n} = i + base. */
export interface MediaCite {
    template: string;
    base?: number;
}
/** One property of `input_schema.properties`. */
export interface PropertySchema {
    type?: string | string[];
    title?: string;
    description?: string;
    default?: unknown;
    enum?: unknown[];
    examples?: unknown[];
    const?: unknown;
    minimum?: number;
    maximum?: number;
    exclusiveMinimum?: number;
    exclusiveMaximum?: number;
    minLength?: number;
    maxLength?: number;
    pattern?: string;
    format?: string;
    items?: JSONSchema;
    minItems?: number;
    maxItems?: number;
    properties?: Record<string, PropertySchema | false>;
    required?: string[];
    "x-media"?: MediaKind;
    "x-role"?: MediaRole;
    "x-accept"?: string[];
    "x-limits"?: MediaLimits;
    "x-cite"?: MediaCite;
    "x-ui"?: {
        group?: string;
        order?: number;
        widget?: string;
        show_when?: {
            field: string;
            equals?: unknown;
            in?: unknown[];
        };
        enum_labels?: Record<string, string> | string[];
        card_label?: string;
        max_boxes?: number;
        [k: string]: unknown;
    };
    "x-type"?: string;
    [k: string]: unknown;
}
/** `x-modes`: alternative ways of driving the model; a request uses at most one. */
export interface ModesSpec {
    /** The selector's name in a form. Not a request field. */
    name: string;
    title?: string;
    /** The option to start on; absent = the first. */
    default?: string;
    options: Array<{
        name: string;
        title?: string;
        properties: string[];
    }>;
}
/** A model's `input_schema`. */
export interface InputSchema {
    $schema?: string;
    type?: "object";
    properties?: Record<string, PropertySchema | false>;
    required?: string[];
    /** Cross-field rules, each with a `description` to show when broken. */
    allOf?: JSONSchema[];
    "x-modes"?: ModesSpec;
    "x-items-total"?: Array<{
        properties: string[];
        min?: number;
        max?: number;
    }>;
    "x-pixel-bounds"?: Array<{
        property: string;
        min?: number;
        max?: number;
    }>;
    "x-catalog"?: {
        voices?: Array<Record<string, unknown>>;
        emotions?: string[];
    };
    [k: string]: unknown;
}
/** One problem with a request body. */
export interface InputProblem {
    /** The property (dotted path inside objects); for a rule, its first field; "" for none. */
    field: string;
    /** The keyword that failed (`maximum`, `required`, `dependentRequired`, `x-modes`, …). */
    rule: string;
    /** Readable text: the rule's `description`, else a short sentence. */
    reason: string;
}
/** What is known of a media file a body links to, for `x-limits`. */
export interface FileFacts {
    seconds?: number;
    bytes?: number;
}
/** The model's `input_schema`, or null when it publishes none. */
export declare const inputSchemaOf: (model: Model | null | undefined) => InputSchema | null;
/**
 * Every problem with `body` against the schema, at once: the standard
 * keywords, the root rules, `x-items-total`, `x-pixel-bounds`, and, for
 * the files `files` describes (keyed by URL), `x-limits`. Keys whose value
 * is empty (`""`, `[]`, `{}`, `null`) count as not given.
 */
export declare function checkInput(js: InputSchema | null | undefined, body: Record<string, unknown>, files?: Record<string, FileFacts>): InputProblem[];
/** One media input of a model: a property with `x-media`. */
export interface MediaSlot {
    property: string;
    media: MediaKind;
    /** What the model does with it; absent when the schema doesn't say. */
    role?: MediaRole;
    /** An array property. */
    many: boolean;
    /** Most items it holds: 1 for a single value, `maxItems` (or Infinity) for an array. */
    max: number;
    required: boolean;
    accept?: string[];
    limits?: MediaLimits;
    cite?: MediaCite;
    /** Its place: `x-ui.order`, else after the ordered ones in declaration order. */
    order: number;
}
/** A set of slots one request may use together. */
export interface InputMode {
    /** The `x-modes` option's name ("keyframe", "reference"); "" for a model without modes. */
    name: string;
    title?: string;
    slots: MediaSlot[];
    /** The `x-items-total` caps that concern these slots. */
    totals: Array<{
        properties: string[];
        min?: number;
        max?: number;
    }>;
}
export interface InputModes {
    /** `x-modes.name` / `.title`: the selector's name and label in a form. */
    name?: string;
    title?: string;
    modes: InputMode[];
    /** The mode to start on: `x-modes.default`, else the first. */
    default: InputMode;
}
export type MediaCounts = Record<MediaKind, number>;
export interface MediaPlacement {
    /** Each filled slot and its items: indices into the files of its media, in the order given. */
    placed: Array<{
        slot: MediaSlot;
        items: number[];
    }>;
    /** How many files of each media found no slot. Report them; never drop them. */
    left: MediaCounts;
}
/** True for a Model (as opposed to a schema). */
export declare const isModel: (m: unknown) => m is Model;
/** Every media input of the model (or of an `input_schema`), in its order. */
export declare function mediaSlots(model: Model | InputSchema | null | undefined): MediaSlot[];
/** The model's modes (`x-modes`), or its one mode holding every slot. */
export declare function inputModes(model: Model | InputSchema | null | undefined): InputModes;
/** The slots of `mode` that take `media`, in the order they are filled
 *  (spec §6.4): single values by role (source, motion, first frame, last
 *  frame) then the arrays; frames beside a reference array of the same
 *  media are left to the user. */
export declare function fillOrder(mode: InputMode, media: MediaKind): MediaSlot[];
/** Put `counts` images / videos / audio files into the mode's slots. */
export declare function placeMedia(mode: InputMode, counts: Partial<MediaCounts>): MediaPlacement;
/**
 * The mode for these files: `want` (a mode's name) when the model has it;
 * else the default, or, when the files don't fit it, the first mode they
 * fit (Grok: one picture is its first frame, several are references).
 */
export declare function pickMode(model: Model | InputSchema | null | undefined, counts?: Partial<MediaCounts>, want?: string): InputMode;
/** The request fields of a placement, given the files' URLs by media. */
export declare function placedFields(placement: MediaPlacement, urls: Partial<Record<MediaKind, string[]>>): Record<string, string | string[]>;
/** How the prompt cites item `index` (0-based) of a slot with `x-cite`, or null. */
export declare const citation: (slot: MediaSlot, index: number) => string | null;
//# sourceMappingURL=input_schema.d.ts.map