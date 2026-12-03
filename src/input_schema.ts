// A model's `input_schema`: the JSON Schema (draft 2020-12) of its request
// body, with the `x-` extensions of docs/input-schema.md. Here: its types,
// the check of a body against it, and where media files go (spec §6).
// Mirror of the gateway's options_schema Validate (Go); keep them in step.

import type { Model } from "./models.js";

/** A JSON Schema node, as decoded JSON. */
export type JSONSchema = { [k: string]: any } | boolean; // eslint-disable-line @typescript-eslint/no-explicit-any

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
    show_when?: { field: string; equals?: unknown; in?: unknown[] };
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
  options: Array<{ name: string; title?: string; properties: string[] }>;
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
  "x-items-total"?: Array<{ properties: string[]; min?: number; max?: number }>;
  "x-pixel-bounds"?: Array<{ property: string; min?: number; max?: number }>;
  "x-catalog"?: { voices?: Array<Record<string, unknown>>; emotions?: string[] };
  [k: string]: unknown;
}

/** One problem with a request body. */
/**
 * What a cross-field rule says, by a stable name, for an app to word in
 * its own language (spec §5 shapes):
 *   any_of        give at least one of `fields`
 *   requires_all  `when` needs every one of `fields`
 *   requires_any  `when` needs at least one of `fields`
 *   not_together  at most one of `fields`
 *   one_mode      one `modes` option's inputs at a time (`x-modes`)
 *   total_min     at least `min` items across `fields` together (`x-items-total`)
 *   total_max     at most `max` items across `fields` together
 *   other         any other rule: show its `description`
 */
export type RuleKind =
  | "any_of"
  | "requires_all"
  | "requires_any"
  | "not_together"
  | "one_mode"
  | "total_min"
  | "total_max"
  | "other";

/** One cross-field rule of a model, as `describeRules` lists it. */
export interface InputRule {
  kind: RuleKind;
  /** The fields it is about (see RuleKind); for `other`, every field it names. */
  fields: string[];
  /** requires_all / requires_any: the field that triggers it. */
  when?: string;
  /** one_mode: the options, with their fields. */
  modes?: Array<{ name: string; title?: string; fields: string[] }>;
  /** total_min / total_max. */
  min?: number;
  max?: number;
  /** The rule's message as the schema gives it (English, field names as they are). */
  description: string;
}

export interface InputProblem {
  /** The property (dotted path inside objects); for a rule, its first field; "" for none. */
  field: string;
  /** The keyword that failed (`maximum`, `required`, `dependentRequired`, `x-modes`, …). */
  rule: string;
  /** Readable text: the rule's `description`, else a short sentence. */
  reason: string;
  /** Set on a broken cross-field rule: what it says (see RuleKind). */
  kind?: RuleKind;
  /** With `kind`: the rule's fields; for not_together and one_mode, the ones the body gave. */
  fields?: string[];
  /** With requires_*: the field that triggered it. */
  when?: string;
  /** With one_mode: the options the body used, each with the fields it gave. */
  modes?: Array<{ name: string; title?: string; fields: string[] }>;
  /** With total_*: the bound and the count the body has. */
  min?: number;
  max?: number;
  count?: number;
}

/** What is known of a media file a body links to, for `x-limits`. */
export interface FileFacts {
  seconds?: number;
  bytes?: number;
}

const GENERATED = "generated from x-modes";

/** The model's `input_schema`, or null when it publishes none. */
export const inputSchemaOf = (model: Model | null | undefined): InputSchema | null => {
  const js = model?.input_schema;
  return js && typeof js === "object" ? js : null;
};

const isEmpty = (v: unknown) =>
  v === undefined ||
  v === null ||
  v === "" ||
  (Array.isArray(v) && v.length === 0) ||
  (typeof v === "object" && !Array.isArray(v) && Object.keys(v as object).length === 0);

/**
 * Every problem with `body` against the schema, at once: the standard
 * keywords, the root rules, `x-items-total`, `x-pixel-bounds`, and, for
 * the files `files` describes (keyed by URL), `x-limits`. Keys whose value
 * is empty (`""`, `[]`, `{}`, `null`) count as not given.
 */
export function checkInput(
  js: InputSchema | null | undefined,
  body: Record<string, unknown>,
  files?: Record<string, FileFacts>,
): InputProblem[] {
  if (!js || typeof js !== "object") return [];
  const b: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(body ?? {})) if (!isEmpty(v)) b[k] = v;
  const out: InputProblem[] = [];
  const props = js.properties ?? {};
  for (const r of js.required ?? []) {
    if (!(r in b)) out.push({ field: r, rule: "required", reason: "is required" });
  }
  for (const k of Object.keys(b).sort()) {
    if (k in props) out.push(...check(props[k], b[k], k));
  }
  for (const r of rootRules(js)) {
    if (check(r, b, "").length === 0) continue;
    const kw = ruleKeyword(r);
    const shape = ruleShape(r, js);
    const given = (fs: string[]) => fs.filter((f) => f in b);
    const p: InputProblem = { field: ruleField(r), rule: kw, reason: shape.description || `breaks a rule of this model (${kw})`, kind: shape.kind, fields: shape.fields };
    if (shape.kind === "not_together") p.fields = given(shape.fields);
    if (shape.when !== undefined) p.when = shape.when;
    if (shape.modes) {
      p.modes = shape.modes.map((m) => ({ ...m, fields: given(m.fields) })).filter((m) => m.fields.length > 0);
      p.fields = p.modes.flatMap((m) => m.fields);
    }
    out.push(p);
  }
  for (const t of js["x-items-total"] ?? []) {
    const fields = t.properties ?? [];
    let n = 0;
    for (const f of fields) {
      const v = b[f];
      if (Array.isArray(v)) n += v.length;
      else if (v !== undefined) n++;
    }
    const list = fields.join(", ");
    const at = fields[0] ?? "";
    if (typeof t.max === "number" && n > t.max)
      out.push({ field: at, rule: "x-items-total", reason: `at most ${t.max} items in total across ${list} (got ${n})`, kind: "total_max", fields, max: t.max, count: n });
    if (typeof t.min === "number" && n < t.min)
      out.push({ field: at, rule: "x-items-total", reason: `at least ${t.min} items in total across ${list} (got ${n})`, kind: "total_min", fields, min: t.min, count: n });
  }
  for (const pb of js["x-pixel-bounds"] ?? []) {
    const v = b[pb.property];
    const m = typeof v === "string" ? /^\s*(\d+(?:\.\d+)?)\s*[x*×]\s*(\d+(?:\.\d+)?)\s*$/i.exec(v) : null;
    if (!m) continue;
    const px = Number(m[1]) * Number(m[2]);
    if (typeof pb.max === "number" && px > pb.max)
      out.push({ field: pb.property, rule: "x-pixel-bounds", reason: `must be at most ${pb.max} pixels (width × height)` });
    if (typeof pb.min === "number" && px < pb.min)
      out.push({ field: pb.property, rule: "x-pixel-bounds", reason: `must be at least ${pb.min} pixels (width × height)` });
  }
  if (files) out.push(...checkLimits(props, b, files));
  return out;
}

function checkLimits(
  props: Record<string, PropertySchema | false>,
  b: Record<string, unknown>,
  files: Record<string, FileFacts>,
): InputProblem[] {
  const out: InputProblem[] = [];
  for (const [k, p] of Object.entries(props)) {
    const lim = p && p["x-limits"];
    if (!lim || !(k in b)) continue;
    const add = (reason: string) => out.push({ field: k, rule: "x-limits", reason });
    let total = 0;
    for (const url of [b[k]].flat()) {
      const f = typeof url === "string" ? files[url] : undefined;
      if (!f) continue;
      if (typeof f.seconds === "number") {
        total += f.seconds;
        if (typeof lim.min_seconds === "number" && f.seconds < lim.min_seconds)
          add(`each file must be at least ${lim.min_seconds} s long (got ${f.seconds} s)`);
        if (typeof lim.max_seconds === "number" && f.seconds > lim.max_seconds)
          add(`each file must be at most ${lim.max_seconds} s long (got ${f.seconds} s)`);
      }
      if (typeof f.bytes === "number" && typeof lim.max_bytes === "number" && f.bytes > lim.max_bytes)
        add(`each file must be at most ${lim.max_bytes} bytes (got ${f.bytes})`);
    }
    if (typeof lim.total_max_seconds === "number" && total > lim.total_max_seconds)
      add(`at most ${lim.total_max_seconds} s in total (got ${total} s)`);
  }
  return out;
}

/** The root rules: `allOf` entries, then any combinator at the root itself. */
function rootRules(js: InputSchema): Array<{ [k: string]: any }> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const rules: JSONSchema[] = [...(Array.isArray(js.allOf) ? js.allOf : [])];
  for (const kw of ["anyOf", "oneOf", "not", "if", "dependentRequired", "dependentSchemas"]) {
    if (kw in js) rules.push(kw === "if" ? { if: js.if, then: js.then, else: js.else } : { [kw]: js[kw] });
  }
  return rules.filter((r): r is { [k: string]: any } => !!r && typeof r === "object"); // eslint-disable-line @typescript-eslint/no-explicit-any
}

/**
 * Every cross-field rule of the model (or of an `input_schema`), with what
 * it says by a stable `kind`: the root rules, then each `x-items-total`
 * bound. For a form to say them in its own words before anything is wrong;
 * `validateRequest` puts the same keys on the problems it finds.
 */
export function describeRules(model: Model | InputSchema | null | undefined): InputRule[] {
  const js = schemaOf(model);
  if (!js) return [];
  const out = rootRules(js).map((r) => ruleShape(r, js));
  for (const t of js["x-items-total"] ?? []) {
    const fields = t.properties ?? [];
    const list = fields.join(", ");
    if (typeof t.min === "number") out.push({ kind: "total_min", fields, min: t.min, description: `at least ${t.min} items in total across ${list}` });
    if (typeof t.max === "number") out.push({ kind: "total_max", fields, max: t.max, description: `at most ${t.max} items in total across ${list}` });
  }
  return out;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
/** `{required: [...]}` and nothing else → its list; else null. */
const requiredOnly = (n: any): string[] | null =>
  n && typeof n === "object" && Object.keys(n).length === 1 && Array.isArray(n.required) ? n.required : null;
/** `[{required: [a]}, {required: [b]}]` → [a, b]; else null. */
const oneEach = (list: any): string[] | null => {
  if (!Array.isArray(list) || list.length === 0) return null;
  const out = list.map((n) => requiredOnly(n)).map((r) => (r?.length === 1 ? r[0] : null));
  return out.every((f) => typeof f === "string") ? (out as string[]) : null;
};
/** Every field a rule names. */
function namedFields(node: any, out = new Set<string>()): Set<string> {
  if (Array.isArray(node)) for (const n of node) namedFields(n, out);
  else if (node && typeof node === "object") {
    for (const [k, v] of Object.entries(node)) {
      if (k === "required" && Array.isArray(v)) v.forEach((f) => out.add(String(f)));
      else if (k === "properties" || k === "dependentRequired" || k === "dependentSchemas") {
        for (const [f, sub] of Object.entries(v ?? {})) {
          out.add(f);
          namedFields(k === "dependentRequired" ? { required: sub } : sub, out);
        }
      } else if (v && typeof v === "object") namedFields(v, out);
    }
  }
  return out;
}

/** What a root rule says: the spec §5 shapes, else `other`. */
function ruleShape(r: { [k: string]: any }, js: InputSchema): InputRule {
  const description: string = typeof r.description === "string" ? r.description : "";
  const keys = Object.keys(r).filter((k) => k !== "description" && k !== "$comment");
  const only = (k: string) => keys.length === 1 && keys[0] === k;
  if (r.$comment === GENERATED) {
    const modes = (js["x-modes"]?.options ?? []).map((o) => ({ name: o.name, ...(o.title && { title: o.title }), fields: o.properties ?? [] }));
    return { kind: "one_mode", fields: modes.flatMap((m) => m.fields), modes, description };
  }
  if (only("anyOf")) {
    const fields = oneEach(r.anyOf);
    if (fields) return { kind: "any_of", fields, description };
  }
  if (only("dependentRequired") && r.dependentRequired && Object.keys(r.dependentRequired).length === 1) {
    const [when, need] = Object.entries(r.dependentRequired)[0]!;
    if (Array.isArray(need)) return { kind: "requires_all", when, fields: need as string[], description };
  }
  if (only("dependentSchemas") && r.dependentSchemas && Object.keys(r.dependentSchemas).length === 1) {
    const [when, sub] = Object.entries(r.dependentSchemas)[0]!;
    const need = sub && typeof sub === "object" && Object.keys(sub).length === 1 ? oneEach((sub as any).anyOf) : null;
    if (need) return { kind: "requires_any", when, fields: need, description };
  }
  if (only("not")) {
    const pairs = requiredOnly(r.not) ? [requiredOnly(r.not)] : Object.keys(r.not ?? {}).length === 1 && Array.isArray(r.not?.anyOf) ? r.not.anyOf.map(requiredOnly) : [];
    if (pairs.length > 0 && pairs.every((x: string[] | null) => x && x.length >= 2))
      return { kind: "not_together", fields: [...new Set<string>(pairs.flat())], description };
  }
  return { kind: "other", fields: [...namedFields(r)], description };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

function ruleKeyword(r: { [k: string]: any }): string { // eslint-disable-line @typescript-eslint/no-explicit-any
  if (r.$comment === GENERATED) return "x-modes";
  for (const k of ["dependentRequired", "dependentSchemas", "anyOf", "oneOf", "not", "if", "allOf", "required", "properties"]) {
    if (k in r) return k;
  }
  return "allOf";
}

/* eslint-disable @typescript-eslint/no-explicit-any */
function ruleField(r: { [k: string]: any }): string {
  if (r.$comment === GENERATED) return "";
  const firstKey = (o: any) => Object.keys(o ?? {}).sort()[0] ?? "";
  const firstRequired = (o: any): string => {
    if (Array.isArray(o?.required) && o.required.length > 0) return o.required[0];
    for (const a of Array.isArray(o?.anyOf) ? o.anyOf : []) {
      if (Array.isArray(a?.required) && a.required.length > 0) return a.required[0];
    }
    return "";
  };
  if (r.dependentRequired) return firstKey(r.dependentRequired);
  if (r.dependentSchemas) return firstKey(r.dependentSchemas);
  if (r.anyOf) return firstRequired({ anyOf: r.anyOf });
  if (r.not) return firstRequired(r.not);
  if (r.if) return firstRequired(r.then) || firstKey(r.if?.properties);
  return firstRequired(r);
}

function typeOK(t: unknown, v: unknown): boolean {
  if (Array.isArray(t)) return t.some((x) => typeOK(x, v));
  switch (t) {
    case "string": return typeof v === "string";
    case "number": return typeof v === "number" && Number.isFinite(v);
    case "integer": return typeof v === "number" && Number.isInteger(v);
    case "boolean": return typeof v === "boolean";
    case "array": return Array.isArray(v);
    case "object": return !!v && typeof v === "object" && !Array.isArray(v);
    case "null": return v === null;
  }
  return true;
}

const TYPE_NAMES: Record<string, string> = {
  integer: "a whole number", number: "a number", boolean: "true or false",
  array: "a list", object: "an object", string: "a string",
};
const typeName = (t: unknown): string =>
  Array.isArray(t) ? t.map(typeName).join(" or ") : TYPE_NAMES[String(t)] ?? String(t);

function equal(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => equal(x, b[i]));
  if (a && b && typeof a === "object" && typeof b === "object" && !Array.isArray(a) && !Array.isArray(b)) {
    const ka = Object.keys(a), kb = Object.keys(b);
    return ka.length === kb.length && ka.every((k) => k in (b as object) && equal((a as any)[k], (b as any)[k]));
  }
  return false;
}

const show = (v: unknown) => (typeof v === "string" ? v : JSON.stringify(v));

const patterns = new Map<string, RegExp | null>();
function pattern(p: string): RegExp | null {
  if (!patterns.has(p)) {
    try { patterns.set(p, new RegExp(p, "u")); } catch { patterns.set(p, null); }
  }
  return patterns.get(p) ?? null;
}

const join = (path: string, k: string) => (path ? `${path}.${k}` : k);

/** Problems of v against schema at path; none means valid. */
function check(schema: unknown, v: unknown, path: string): InputProblem[] {
  if (schema === false) return [{ field: path, rule: "false", reason: "is not accepted by this model" }];
  if (!schema || typeof schema !== "object") return [];
  const s = schema as Record<string, any>;
  const out: InputProblem[] = [];
  const add = (rule: string, reason: string) => out.push({ field: path, rule, reason });

  if ("type" in s && !typeOK(s.type, v)) {
    add("type", "must be " + typeName(s.type));
    return out;
  }
  if (Array.isArray(s.enum) && !s.enum.some((e: unknown) => equal(e, v))) {
    add("enum", "must be one of " + (s.enum.length > 12 ? "the listed values" : s.enum.map(show).join(", ")));
  }
  if ("const" in s && !equal(s.const, v)) add("const", "must be " + show(s.const));

  if (typeof v === "number") {
    if (typeof s.minimum === "number" && v < s.minimum) add("minimum", `must be at least ${s.minimum}`);
    if (typeof s.maximum === "number" && v > s.maximum) add("maximum", `must be at most ${s.maximum}`);
    if (typeof s.exclusiveMinimum === "number" && v <= s.exclusiveMinimum) add("exclusiveMinimum", `must be more than ${s.exclusiveMinimum}`);
    if (typeof s.exclusiveMaximum === "number" && v >= s.exclusiveMaximum) add("exclusiveMaximum", `must be less than ${s.exclusiveMaximum}`);
  } else if (typeof v === "string") {
    const n = [...v].length;
    if (typeof s.minLength === "number" && n < s.minLength) add("minLength", `must be at least ${s.minLength} characters`);
    if (typeof s.maxLength === "number" && n > s.maxLength) add("maxLength", `must be at most ${s.maxLength} characters (got ${n})`);
    if (typeof s.pattern === "string") {
      const re = pattern(s.pattern);
      if (re && !re.test(v)) add("pattern", "must match " + s.pattern);
    }
    if (s.format === "uri" && !/^[a-zA-Z][a-zA-Z0-9+.-]*:\S+$/.test(v)) add("format", "must be a URL (https:// or data:)");
  } else if (Array.isArray(v)) {
    if (typeof s.minItems === "number" && v.length < s.minItems) add("minItems", `must have at least ${s.minItems} items`);
    if (typeof s.maxItems === "number" && v.length > s.maxItems) add("maxItems", `must have at most ${s.maxItems} items (got ${v.length})`);
    if (s.items !== undefined) v.forEach((it, i) => out.push(...check(s.items, it, `${path}[${i}]`)));
  } else if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    const props = s.properties ?? {};
    for (const k of Object.keys(o).sort()) if (k in props) out.push(...check(props[k], o[k], join(path, k)));
    for (const r of Array.isArray(s.required) ? s.required : []) {
      if (!(r in o)) out.push({ field: join(path, r), rule: "required", reason: "is required" });
    }
    for (const [w, then] of Object.entries(s.dependentRequired ?? {})) {
      if (!(w in o)) continue;
      for (const t of then as string[]) {
        if (!(t in o)) out.push({ field: join(path, w), rule: "dependentRequired", reason: `${w} needs ${t}` });
      }
    }
    for (const [w, sub] of Object.entries(s.dependentSchemas ?? {})) {
      if (w in o && check(sub, v, path).length > 0)
        out.push({ field: join(path, w), rule: "dependentSchemas", reason: `${w} needs more inputs` });
    }
  }

  for (const sub of Array.isArray(s.allOf) ? s.allOf : []) out.push(...check(sub, v, path));
  if (Array.isArray(s.anyOf) && s.anyOf.length > 0 && !s.anyOf.some((sub: unknown) => check(sub, v, path).length === 0)) {
    add("anyOf", s.description || "matches none of the allowed forms");
  }
  if (Array.isArray(s.oneOf) && s.oneOf.length > 0 && s.oneOf.filter((sub: unknown) => check(sub, v, path).length === 0).length !== 1) {
    add("oneOf", s.description || "must match exactly one of the allowed forms");
  }
  if ("not" in s && check(s.not, v, path).length === 0) add("not", s.description || "is not allowed in this combination");
  if ("if" in s) {
    const branch = check(s.if, v, path).length === 0 ? s.then : s.else;
    if (branch !== undefined) {
      const ps = check(branch, v, path);
      if (ps.length > 0) {
        if (s.description) add("if", s.description);
        else out.push(...ps);
      }
    }
  }
  return out;
}
/* eslint-enable @typescript-eslint/no-explicit-any */

// ─── Placing media files (spec §6) ───────────────────────────────────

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
  totals: Array<{ properties: string[]; min?: number; max?: number }>;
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
  placed: Array<{ slot: MediaSlot; items: number[] }>;
  /** How many files of each media found no slot. Report them; never drop them. */
  left: MediaCounts;
}

const KINDS: readonly MediaKind[] = ["image", "video", "audio"];
const RANK: Record<string, number> = { source: 0, motion: 1, first_frame: 2, last_frame: 3, reference: 4 };

/** True for a Model (as opposed to a schema). */
export const isModel = (m: unknown): m is Model =>
  !!m && typeof m === "object" && typeof (m as Model).id === "string" && "capability" in m;

const schemaOf = (m: Model | InputSchema | null | undefined): InputSchema | null =>
  isModel(m) ? inputSchemaOf(m) : m && typeof m === "object" ? m : null;

/** Every media input of the model (or of an `input_schema`), in its order. */
export function mediaSlots(model: Model | InputSchema | null | undefined): MediaSlot[] {
  const js = schemaOf(model);
  const required = new Set(js?.required ?? []);
  const out: MediaSlot[] = [];
  Object.entries(js?.properties ?? {}).forEach(([property, p], i) => {
    if (!p || typeof p !== "object" || !KINDS.includes(p["x-media"] as MediaKind)) return;
    const many = p.type === "array";
    out.push({
      property,
      media: p["x-media"]!,
      ...(p["x-role"] && { role: p["x-role"] }),
      many,
      max: many ? (typeof p.maxItems === "number" ? p.maxItems : Infinity) : 1,
      required: required.has(property),
      ...(Array.isArray(p["x-accept"]) && { accept: p["x-accept"] }),
      ...(p["x-limits"] && { limits: p["x-limits"] }),
      ...(p["x-cite"] && { cite: p["x-cite"] }),
      order: typeof p["x-ui"]?.order === "number" ? p["x-ui"].order : 1e6 + i,
    });
  });
  return out.sort((a, b) => a.order - b.order);
}

/** The model's modes (`x-modes`), or its one mode holding every slot. */
export function inputModes(model: Model | InputSchema | null | undefined): InputModes {
  const js = schemaOf(model);
  const slots = mediaSlots(js);
  const totalsFor = (s: MediaSlot[]) =>
    (js?.["x-items-total"] ?? []).filter((t) => t.properties?.some((p) => s.some((x) => x.property === p)));
  const xm = js?.["x-modes"];
  if (!xm || !Array.isArray(xm.options) || xm.options.length === 0) {
    const all: InputMode = { name: "", slots, totals: totalsFor(slots) };
    return { modes: [all], default: all };
  }
  const grouped = new Set(xm.options.flatMap((o) => o.properties ?? []));
  const modes = xm.options.map((o): InputMode => {
    const own = slots.filter((s) => !grouped.has(s.property) || (o.properties ?? []).includes(s.property));
    return { name: o.name, ...(o.title && { title: o.title }), slots: own, totals: totalsFor(own) };
  });
  return {
    name: xm.name,
    ...(xm.title && { title: xm.title }),
    modes,
    default: modes.find((m) => m.name === xm.default) ?? modes[0]!,
  };
}

const isFrame = (s: MediaSlot) => s.role === "first_frame" || s.role === "last_frame";

/** The slots of `mode` that take `media`, in the order they are filled
 *  (spec §6.4): single values by role (source, motion, first frame, last
 *  frame) then the arrays; frames beside a reference array of the same
 *  media are left to the user. */
export function fillOrder(mode: InputMode, media: MediaKind): MediaSlot[] {
  const mine = mode.slots.filter((s) => s.media === media);
  const refArray = mine.some((s) => s.many && s.role === "reference");
  return mine
    .filter((s) => !(refArray && isFrame(s)))
    .sort(
      (a, b) =>
        Number(a.many) - Number(b.many) || (RANK[a.role ?? ""] ?? 5) - (RANK[b.role ?? ""] ?? 5) || a.order - b.order,
    );
}

/** Put `counts` images / videos / audio files into the mode's slots. */
export function placeMedia(mode: InputMode, counts: Partial<MediaCounts>): MediaPlacement {
  const placed: MediaPlacement["placed"] = [];
  const left: MediaCounts = { image: 0, video: 0, audio: 0 };
  const room = mode.totals.map((t) => (typeof t.max === "number" ? t.max : Infinity));
  for (const media of KINDS) {
    const total = counts[media] ?? 0;
    let next = 0;
    for (const slot of fillOrder(mode, media)) {
      const caps = mode.totals.map((t, i) => (t.properties.includes(slot.property) ? i : -1)).filter((i) => i >= 0);
      const take = Math.min(slot.max, total - next, ...caps.map((i) => room[i]!));
      if (take <= 0) continue;
      placed.push({ slot, items: Array.from({ length: take }, (_, i) => next + i) });
      for (const i of caps) room[i]! -= take;
      next += take;
    }
    left[media] = total - next;
  }
  return { placed, left };
}

const fits = (mode: InputMode, counts: Partial<MediaCounts>) => {
  const { left } = placeMedia(mode, counts);
  return left.image + left.video + left.audio === 0;
};

/**
 * The mode for these files: `want` (a mode's name) when the model has it;
 * else the default, or, when the files don't fit it, the first mode they
 * fit (Grok: one picture is its first frame, several are references).
 */
export function pickMode(
  model: Model | InputSchema | null | undefined,
  counts: Partial<MediaCounts> = {},
  want?: string,
): InputMode {
  const { modes, default: def } = inputModes(model);
  const asked = want !== undefined && modes.find((m) => m.name === want);
  if (asked) return asked;
  if (fits(def, counts)) return def;
  return modes.find((m) => fits(m, counts)) ?? def;
}

/** The request fields of a placement, given the files' URLs by media. */
export function placedFields(
  placement: MediaPlacement,
  urls: Partial<Record<MediaKind, string[]>>,
): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {};
  for (const { slot, items } of placement.placed) {
    const list = items.map((i) => urls[slot.media]?.[i]).filter((u): u is string => typeof u === "string");
    if (list.length > 0) out[slot.property] = slot.many ? list : list[0]!;
  }
  return out;
}

/** How the prompt cites item `index` (0-based) of a slot with `x-cite`, or null. */
export const citation = (slot: MediaSlot, index: number): string | null =>
  slot.cite ? slot.cite.template.replace("{n}", String(index + (slot.cite.base ?? 0))) : null;
