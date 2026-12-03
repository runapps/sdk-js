// A model's `input_schema`: the JSON Schema (draft 2020-12) of its request
// body, with the `x-` extensions of docs/input-schema.md. Here: its types,
// the check of a body against it, and where media files go (spec §6).
// Mirror of the gateway's options_schema Validate (Go); keep them in step.
const GENERATED = "generated from x-modes";
/** The model's `input_schema`, or null when it publishes none. */
export const inputSchemaOf = (model) => {
    const js = model?.input_schema;
    return js && typeof js === "object" ? js : null;
};
const isEmpty = (v) => v === undefined ||
    v === null ||
    v === "" ||
    (Array.isArray(v) && v.length === 0) ||
    (typeof v === "object" && !Array.isArray(v) && Object.keys(v).length === 0);
/**
 * Every problem with `body` against the schema, at once: the standard
 * keywords, the root rules, `x-items-total`, `x-pixel-bounds`, and, for
 * the files `files` describes (keyed by URL), `x-limits`. Keys whose value
 * is empty (`""`, `[]`, `{}`, `null`) count as not given.
 */
export function checkInput(js, body, files) {
    if (!js || typeof js !== "object")
        return [];
    const b = {};
    for (const [k, v] of Object.entries(body ?? {}))
        if (!isEmpty(v))
            b[k] = v;
    const out = [];
    const props = js.properties ?? {};
    for (const r of js.required ?? []) {
        if (!(r in b))
            out.push({ field: r, rule: "required", reason: "is required" });
    }
    for (const k of Object.keys(b).sort()) {
        if (k in props)
            out.push(...check(props[k], b[k], k));
    }
    for (const r of rootRules(js)) {
        if (check(r, b, "").length === 0)
            continue;
        const kw = ruleKeyword(r);
        const shape = ruleShape(r, js);
        const given = (fs) => fs.filter((f) => f in b);
        const p = { field: ruleField(r), rule: kw, reason: shape.description || `breaks a rule of this model (${kw})`, kind: shape.kind, fields: shape.fields };
        if (shape.kind === "not_together")
            p.fields = given(shape.fields);
        if (shape.when !== undefined)
            p.when = shape.when;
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
            if (Array.isArray(v))
                n += v.length;
            else if (v !== undefined)
                n++;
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
        if (!m)
            continue;
        const px = Number(m[1]) * Number(m[2]);
        if (typeof pb.max === "number" && px > pb.max)
            out.push({ field: pb.property, rule: "x-pixel-bounds", reason: `must be at most ${pb.max} pixels (width × height)` });
        if (typeof pb.min === "number" && px < pb.min)
            out.push({ field: pb.property, rule: "x-pixel-bounds", reason: `must be at least ${pb.min} pixels (width × height)` });
    }
    if (files)
        out.push(...checkLimits(props, b, files));
    return out;
}
function checkLimits(props, b, files) {
    const out = [];
    for (const [k, p] of Object.entries(props)) {
        const lim = p && p["x-limits"];
        if (!lim || !(k in b))
            continue;
        const add = (reason) => out.push({ field: k, rule: "x-limits", reason });
        let total = 0;
        for (const url of [b[k]].flat()) {
            const f = typeof url === "string" ? files[url] : undefined;
            if (!f)
                continue;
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
function rootRules(js) {
    const rules = [...(Array.isArray(js.allOf) ? js.allOf : [])];
    for (const kw of ["anyOf", "oneOf", "not", "if", "dependentRequired", "dependentSchemas"]) {
        if (kw in js)
            rules.push(kw === "if" ? { if: js.if, then: js.then, else: js.else } : { [kw]: js[kw] });
    }
    return rules.filter((r) => !!r && typeof r === "object"); // eslint-disable-line @typescript-eslint/no-explicit-any
}
/**
 * Every cross-field rule of the model (or of an `input_schema`), with what
 * it says by a stable `kind`: the root rules, then each `x-items-total`
 * bound. For a form to say them in its own words before anything is wrong;
 * `validateRequest` puts the same keys on the problems it finds.
 */
export function describeRules(model) {
    const js = schemaOf(model);
    if (!js)
        return [];
    const out = rootRules(js).map((r) => ruleShape(r, js));
    for (const t of js["x-items-total"] ?? []) {
        const fields = t.properties ?? [];
        const list = fields.join(", ");
        if (typeof t.min === "number")
            out.push({ kind: "total_min", fields, min: t.min, description: `at least ${t.min} items in total across ${list}` });
        if (typeof t.max === "number")
            out.push({ kind: "total_max", fields, max: t.max, description: `at most ${t.max} items in total across ${list}` });
    }
    return out;
}
/* eslint-disable @typescript-eslint/no-explicit-any */
/** `{required: [...]}` and nothing else → its list; else null. */
const requiredOnly = (n) => n && typeof n === "object" && Object.keys(n).length === 1 && Array.isArray(n.required) ? n.required : null;
/** `[{required: [a]}, {required: [b]}]` → [a, b]; else null. */
const oneEach = (list) => {
    if (!Array.isArray(list) || list.length === 0)
        return null;
    const out = list.map((n) => requiredOnly(n)).map((r) => (r?.length === 1 ? r[0] : null));
    return out.every((f) => typeof f === "string") ? out : null;
};
/** Every field a rule names. */
function namedFields(node, out = new Set()) {
    if (Array.isArray(node))
        for (const n of node)
            namedFields(n, out);
    else if (node && typeof node === "object") {
        for (const [k, v] of Object.entries(node)) {
            if (k === "required" && Array.isArray(v))
                v.forEach((f) => out.add(String(f)));
            else if (k === "properties" || k === "dependentRequired" || k === "dependentSchemas") {
                for (const [f, sub] of Object.entries(v ?? {})) {
                    out.add(f);
                    namedFields(k === "dependentRequired" ? { required: sub } : sub, out);
                }
            }
            else if (v && typeof v === "object")
                namedFields(v, out);
        }
    }
    return out;
}
/** What a root rule says: the spec §5 shapes, else `other`. */
function ruleShape(r, js) {
    const description = typeof r.description === "string" ? r.description : "";
    const keys = Object.keys(r).filter((k) => k !== "description" && k !== "$comment");
    const only = (k) => keys.length === 1 && keys[0] === k;
    if (r.$comment === GENERATED) {
        const modes = (js["x-modes"]?.options ?? []).map((o) => ({ name: o.name, ...(o.title && { title: o.title }), fields: o.properties ?? [] }));
        return { kind: "one_mode", fields: modes.flatMap((m) => m.fields), modes, description };
    }
    if (only("anyOf")) {
        const fields = oneEach(r.anyOf);
        if (fields)
            return { kind: "any_of", fields, description };
    }
    if (only("dependentRequired") && r.dependentRequired && Object.keys(r.dependentRequired).length === 1) {
        const [when, need] = Object.entries(r.dependentRequired)[0];
        if (Array.isArray(need))
            return { kind: "requires_all", when, fields: need, description };
    }
    if (only("dependentSchemas") && r.dependentSchemas && Object.keys(r.dependentSchemas).length === 1) {
        const [when, sub] = Object.entries(r.dependentSchemas)[0];
        const need = sub && typeof sub === "object" && Object.keys(sub).length === 1 ? oneEach(sub.anyOf) : null;
        if (need)
            return { kind: "requires_any", when, fields: need, description };
    }
    if (only("not")) {
        const pairs = requiredOnly(r.not) ? [requiredOnly(r.not)] : Object.keys(r.not ?? {}).length === 1 && Array.isArray(r.not?.anyOf) ? r.not.anyOf.map(requiredOnly) : [];
        if (pairs.length > 0 && pairs.every((x) => x && x.length >= 2))
            return { kind: "not_together", fields: [...new Set(pairs.flat())], description };
    }
    return { kind: "other", fields: [...namedFields(r)], description };
}
/* eslint-enable @typescript-eslint/no-explicit-any */
function ruleKeyword(r) {
    if (r.$comment === GENERATED)
        return "x-modes";
    for (const k of ["dependentRequired", "dependentSchemas", "anyOf", "oneOf", "not", "if", "allOf", "required", "properties"]) {
        if (k in r)
            return k;
    }
    return "allOf";
}
/* eslint-disable @typescript-eslint/no-explicit-any */
function ruleField(r) {
    if (r.$comment === GENERATED)
        return "";
    const firstKey = (o) => Object.keys(o ?? {}).sort()[0] ?? "";
    const firstRequired = (o) => {
        if (Array.isArray(o?.required) && o.required.length > 0)
            return o.required[0];
        for (const a of Array.isArray(o?.anyOf) ? o.anyOf : []) {
            if (Array.isArray(a?.required) && a.required.length > 0)
                return a.required[0];
        }
        return "";
    };
    if (r.dependentRequired)
        return firstKey(r.dependentRequired);
    if (r.dependentSchemas)
        return firstKey(r.dependentSchemas);
    if (r.anyOf)
        return firstRequired({ anyOf: r.anyOf });
    if (r.not)
        return firstRequired(r.not);
    if (r.if)
        return firstRequired(r.then) || firstKey(r.if?.properties);
    return firstRequired(r);
}
function typeOK(t, v) {
    if (Array.isArray(t))
        return t.some((x) => typeOK(x, v));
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
const TYPE_NAMES = {
    integer: "a whole number", number: "a number", boolean: "true or false",
    array: "a list", object: "an object", string: "a string",
};
const typeName = (t) => Array.isArray(t) ? t.map(typeName).join(" or ") : TYPE_NAMES[String(t)] ?? String(t);
function equal(a, b) {
    if (a === b)
        return true;
    if (Array.isArray(a) && Array.isArray(b))
        return a.length === b.length && a.every((x, i) => equal(x, b[i]));
    if (a && b && typeof a === "object" && typeof b === "object" && !Array.isArray(a) && !Array.isArray(b)) {
        const ka = Object.keys(a), kb = Object.keys(b);
        return ka.length === kb.length && ka.every((k) => k in b && equal(a[k], b[k]));
    }
    return false;
}
const show = (v) => (typeof v === "string" ? v : JSON.stringify(v));
const patterns = new Map();
function pattern(p) {
    if (!patterns.has(p)) {
        try {
            patterns.set(p, new RegExp(p, "u"));
        }
        catch {
            patterns.set(p, null);
        }
    }
    return patterns.get(p) ?? null;
}
const join = (path, k) => (path ? `${path}.${k}` : k);
/** Problems of v against schema at path; none means valid. */
function check(schema, v, path) {
    if (schema === false)
        return [{ field: path, rule: "false", reason: "is not accepted by this model" }];
    if (!schema || typeof schema !== "object")
        return [];
    const s = schema;
    const out = [];
    const add = (rule, reason) => out.push({ field: path, rule, reason });
    if ("type" in s && !typeOK(s.type, v)) {
        add("type", "must be " + typeName(s.type));
        return out;
    }
    if (Array.isArray(s.enum) && !s.enum.some((e) => equal(e, v))) {
        add("enum", "must be one of " + (s.enum.length > 12 ? "the listed values" : s.enum.map(show).join(", ")));
    }
    if ("const" in s && !equal(s.const, v))
        add("const", "must be " + show(s.const));
    if (typeof v === "number") {
        if (typeof s.minimum === "number" && v < s.minimum)
            add("minimum", `must be at least ${s.minimum}`);
        if (typeof s.maximum === "number" && v > s.maximum)
            add("maximum", `must be at most ${s.maximum}`);
        if (typeof s.exclusiveMinimum === "number" && v <= s.exclusiveMinimum)
            add("exclusiveMinimum", `must be more than ${s.exclusiveMinimum}`);
        if (typeof s.exclusiveMaximum === "number" && v >= s.exclusiveMaximum)
            add("exclusiveMaximum", `must be less than ${s.exclusiveMaximum}`);
    }
    else if (typeof v === "string") {
        const n = [...v].length;
        if (typeof s.minLength === "number" && n < s.minLength)
            add("minLength", `must be at least ${s.minLength} characters`);
        if (typeof s.maxLength === "number" && n > s.maxLength)
            add("maxLength", `must be at most ${s.maxLength} characters (got ${n})`);
        if (typeof s.pattern === "string") {
            const re = pattern(s.pattern);
            if (re && !re.test(v))
                add("pattern", "must match " + s.pattern);
        }
        if (s.format === "uri" && !/^[a-zA-Z][a-zA-Z0-9+.-]*:\S+$/.test(v))
            add("format", "must be a URL (https:// or data:)");
    }
    else if (Array.isArray(v)) {
        if (typeof s.minItems === "number" && v.length < s.minItems)
            add("minItems", `must have at least ${s.minItems} items`);
        if (typeof s.maxItems === "number" && v.length > s.maxItems)
            add("maxItems", `must have at most ${s.maxItems} items (got ${v.length})`);
        if (s.items !== undefined)
            v.forEach((it, i) => out.push(...check(s.items, it, `${path}[${i}]`)));
    }
    else if (v && typeof v === "object") {
        const o = v;
        const props = s.properties ?? {};
        for (const k of Object.keys(o).sort())
            if (k in props)
                out.push(...check(props[k], o[k], join(path, k)));
        for (const r of Array.isArray(s.required) ? s.required : []) {
            if (!(r in o))
                out.push({ field: join(path, r), rule: "required", reason: "is required" });
        }
        for (const [w, then] of Object.entries(s.dependentRequired ?? {})) {
            if (!(w in o))
                continue;
            for (const t of then) {
                if (!(t in o))
                    out.push({ field: join(path, w), rule: "dependentRequired", reason: `${w} needs ${t}` });
            }
        }
        for (const [w, sub] of Object.entries(s.dependentSchemas ?? {})) {
            if (w in o && check(sub, v, path).length > 0)
                out.push({ field: join(path, w), rule: "dependentSchemas", reason: `${w} needs more inputs` });
        }
    }
    for (const sub of Array.isArray(s.allOf) ? s.allOf : [])
        out.push(...check(sub, v, path));
    if (Array.isArray(s.anyOf) && s.anyOf.length > 0 && !s.anyOf.some((sub) => check(sub, v, path).length === 0)) {
        add("anyOf", s.description || "matches none of the allowed forms");
    }
    if (Array.isArray(s.oneOf) && s.oneOf.length > 0 && s.oneOf.filter((sub) => check(sub, v, path).length === 0).length !== 1) {
        add("oneOf", s.description || "must match exactly one of the allowed forms");
    }
    if ("not" in s && check(s.not, v, path).length === 0)
        add("not", s.description || "is not allowed in this combination");
    if ("if" in s) {
        const branch = check(s.if, v, path).length === 0 ? s.then : s.else;
        if (branch !== undefined) {
            const ps = check(branch, v, path);
            if (ps.length > 0) {
                if (s.description)
                    add("if", s.description);
                else
                    out.push(...ps);
            }
        }
    }
    return out;
}
const KINDS = ["image", "video", "audio"];
const RANK = { source: 0, motion: 1, first_frame: 2, last_frame: 3, reference: 4 };
/** True for a Model (as opposed to a schema). */
export const isModel = (m) => !!m && typeof m === "object" && typeof m.id === "string" && "capability" in m;
const schemaOf = (m) => isModel(m) ? inputSchemaOf(m) : m && typeof m === "object" ? m : null;
/** Every media input of the model (or of an `input_schema`), in its order. */
export function mediaSlots(model) {
    const js = schemaOf(model);
    const required = new Set(js?.required ?? []);
    const out = [];
    Object.entries(js?.properties ?? {}).forEach(([property, p], i) => {
        if (!p || typeof p !== "object" || !KINDS.includes(p["x-media"]))
            return;
        const many = p.type === "array";
        out.push({
            property,
            media: p["x-media"],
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
export function inputModes(model) {
    const js = schemaOf(model);
    const slots = mediaSlots(js);
    const totalsFor = (s) => (js?.["x-items-total"] ?? []).filter((t) => t.properties?.some((p) => s.some((x) => x.property === p)));
    const xm = js?.["x-modes"];
    if (!xm || !Array.isArray(xm.options) || xm.options.length === 0) {
        const all = { name: "", slots, totals: totalsFor(slots) };
        return { modes: [all], default: all };
    }
    const grouped = new Set(xm.options.flatMap((o) => o.properties ?? []));
    const modes = xm.options.map((o) => {
        const own = slots.filter((s) => !grouped.has(s.property) || (o.properties ?? []).includes(s.property));
        return { name: o.name, ...(o.title && { title: o.title }), slots: own, totals: totalsFor(own) };
    });
    return {
        name: xm.name,
        ...(xm.title && { title: xm.title }),
        modes,
        default: modes.find((m) => m.name === xm.default) ?? modes[0],
    };
}
const isFrame = (s) => s.role === "first_frame" || s.role === "last_frame";
/** The slots of `mode` that take `media`, in the order they are filled
 *  (spec §6.4): single values by role (source, motion, first frame, last
 *  frame) then the arrays; frames beside a reference array of the same
 *  media are left to the user. */
export function fillOrder(mode, media) {
    const mine = mode.slots.filter((s) => s.media === media);
    const refArray = mine.some((s) => s.many && s.role === "reference");
    return mine
        .filter((s) => !(refArray && isFrame(s)))
        .sort((a, b) => Number(a.many) - Number(b.many) || (RANK[a.role ?? ""] ?? 5) - (RANK[b.role ?? ""] ?? 5) || a.order - b.order);
}
/** Put `counts` images / videos / audio files into the mode's slots. */
export function placeMedia(mode, counts) {
    const placed = [];
    const left = { image: 0, video: 0, audio: 0 };
    const room = mode.totals.map((t) => (typeof t.max === "number" ? t.max : Infinity));
    for (const media of KINDS) {
        const total = counts[media] ?? 0;
        let next = 0;
        for (const slot of fillOrder(mode, media)) {
            const caps = mode.totals.map((t, i) => (t.properties.includes(slot.property) ? i : -1)).filter((i) => i >= 0);
            const take = Math.min(slot.max, total - next, ...caps.map((i) => room[i]));
            if (take <= 0)
                continue;
            placed.push({ slot, items: Array.from({ length: take }, (_, i) => next + i) });
            for (const i of caps)
                room[i] -= take;
            next += take;
        }
        left[media] = total - next;
    }
    return { placed, left };
}
const fits = (mode, counts) => {
    const { left } = placeMedia(mode, counts);
    return left.image + left.video + left.audio === 0;
};
/**
 * The mode for these files: `want` (a mode's name) when the model has it;
 * else the default, or, when the files don't fit it, the first mode they
 * fit (Grok: one picture is its first frame, several are references).
 */
export function pickMode(model, counts = {}, want) {
    const { modes, default: def } = inputModes(model);
    const asked = want !== undefined && modes.find((m) => m.name === want);
    if (asked)
        return asked;
    if (fits(def, counts))
        return def;
    return modes.find((m) => fits(m, counts)) ?? def;
}
/** The request fields of a placement, given the files' URLs by media. */
export function placedFields(placement, urls) {
    const out = {};
    for (const { slot, items } of placement.placed) {
        const list = items.map((i) => urls[slot.media]?.[i]).filter((u) => typeof u === "string");
        if (list.length > 0)
            out[slot.property] = slot.many ? list : list[0];
    }
    return out;
}
/** How the prompt cites item `index` (0-based) of a slot with `x-cite`, or null. */
export const citation = (slot, index) => slot.cite ? slot.cite.template.replace("{n}", String(index + (slot.cite.base ?? 0))) : null;
//# sourceMappingURL=input_schema.js.map