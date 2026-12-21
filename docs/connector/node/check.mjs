// Checks a bridge the way RunApps uses it: reads its declaration, calls each
// model once with a small request and looks at what comes back. Node 22 or
// later, no packages.
//
//   node check.mjs http://127.0.0.1:8300
//     --model ID    only this model
//     --key KEY     the API key set for it on RunApps
//     --no-calls    read the declaration only
//     --declaration FILE   check a file, without a server

import { readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    model: { type: "string" },
    key: { type: "string" },
    "no-calls": { type: "boolean" },
    declaration: { type: "string" },
  },
});
if (!positionals[0] && !options.declaration) {
  console.error("Which bridge? node check.mjs http://127.0.0.1:8300");
  process.exit(2);
}
const origin = options.declaration ? "" : new URL(positionals[0]).origin;
const headers = options.key ? { Authorization: `Bearer ${options.key}` } : {};

let problems = 0;
const good = (what) => console.log(`  ok    ${what}`);
const bad = (what) => {
  problems++;
  console.log(`  WRONG ${what}`);
};
const note = (what) => console.log(`  note  ${what}`);

class Wrong extends Error {}
const must = (is, what) => {
  if (!is) throw new Wrong(what);
};

// ── The declaration ─────────────────────────────────────────────────────────

async function readDeclaration() {
  if (options.declaration) return JSON.parse(readFileSync(options.declaration, "utf8"));
  const answer = await fetch(`${origin}/.well-known/runapps.json`, { headers });
  if (answer.ok) return answer.json();
  await answer.body?.cancel();
  note(`/.well-known/runapps.json answers ${answer.status}, so RunApps takes the list at /v1/models`);
  const list = await fetch(`${origin}/v1/models`, { headers });
  must(list.ok, `/v1/models answers ${list.status} too: there is nothing to find here`);
  const { data } = await list.json();
  must(Array.isArray(data), "/v1/models has no list in data");
  return { version: 1, models: data.map((m) => ({ capability: "text", ...m })) };
}

const CAPABILITIES = ["text", "image_generation", "text_to_speech", "speech_to_text", "video_generation"];
const ROLES = ["first_frame", "last_frame", "source", "motion", "reference"];

function checkDeclaration(said) {
  const format = JSON.parse(readFileSync(new URL("../runapps.schema.json", import.meta.url), "utf8"));
  const found = problemsWith(said, format);
  found.slice(0, 20).forEach(bad);
  if (found.length) return;
  good(`the declaration: ${said.models.length} models`);
  const seen = new Set();
  for (const m of said.models) {
    const name = m.id.toLowerCase();
    if (seen.has(name)) bad(`${m.id}: two models have this id`);
    seen.add(name);
    if (!CAPABILITIES.includes(m.capability)) note(`${m.id}: RunApps leaves it out, as it knows no ${m.capability}`);
    if (!m.description) note(`${m.id}: a description would help people and AI agents choose it`);
    if (m.input_schema) checkSchema(m);
    else if (m.capability !== "text") note(`${m.id}: without an input_schema it only gets the basic fields`);
  }
}

function checkSchema({ id, capability, input_schema: schema }) {
  const text = JSON.stringify(schema);
  if (text.length > 64 << 10) bad(`${id}: input_schema is over 64 KB`);
  if (/"\$(ref|dynamicRef|defs)":/.test(text)) bad(`${id}: input_schema uses $ref, which RunApps does not read`);
  for (const field of schema.required ?? []) if (!schema.properties[field]) bad(`${id}: ${field} is required but not in properties`);
  for (const [field, p] of Object.entries(schema.properties)) {
    if (p === false) continue;
    const one = p.type === "array" ? (p.items ?? {}) : p;
    const isMedia = ["uri", "binary"].includes(one.format);
    if (isMedia && !p["x-media"]) note(`${id}: ${field} is a link. If it leads to a file, say which kind (x-media)`);
    if (p["x-media"] && !["image", "video", "audio"].includes(p["x-media"])) bad(`${id}: ${field} has x-media ${p["x-media"]}`);
    if (p["x-role"] && !ROLES.includes(p["x-role"])) bad(`${id}: ${field} has x-role ${p["x-role"]}`);
    if (p.default !== undefined) for (const what of problemsWith(p.default, p, `${id}: the default of ${field}`)) bad(what);
  }
  const usual = { image_generation: "prompt", video_generation: "prompt", text_to_speech: "input", speech_to_text: "file", text: "messages" }[capability];
  const takesMedia = Object.values(schema.properties).some((p) => p?.["x-media"]);
  if (usual && !schema.properties[usual] && !takesMedia) bad(`${id}: input_schema has no ${usual}`);
}

/** The part of JSON Schema that RunApps reads. */
function problemsWith(value, schema, at = "") {
  if (schema === true) return [];
  const here = at || "the declaration";
  if (schema === false) return [`${here} is not allowed`];
  const kind = value === null ? "null" : Array.isArray(value) ? "array" : typeof value;
  const isType = (t) => t === kind || (t === "integer" && Number.isInteger(value));
  if (schema.type && ![schema.type].flat().some(isType)) return [`${here} must be ${[schema.type].flat().join(" or ")}`];
  const out = [];
  if ("const" in schema && schema.const !== value) out.push(`${here} must be ${JSON.stringify(schema.const)}`);
  if (schema.enum && !schema.enum.includes(value)) out.push(`${here} must be one of ${schema.enum.join(", ")}`);
  if (kind === "number") {
    if (value < (schema.minimum ?? value)) out.push(`${here} must be at least ${schema.minimum}`);
    if (value > (schema.maximum ?? value)) out.push(`${here} must be at most ${schema.maximum}`);
  }
  if (kind === "string") {
    if (value.length < (schema.minLength ?? 0)) out.push(`${here} is too short`);
    if (value.length > (schema.maxLength ?? Infinity)) out.push(`${here} is longer than ${schema.maxLength}`);
    if (schema.pattern && !new RegExp(schema.pattern, "u").test(value)) out.push(`${here} does not match ${schema.pattern}`);
  }
  if (kind === "array") {
    if (value.length < (schema.minItems ?? 0)) out.push(`${here} needs at least ${schema.minItems}`);
    if (value.length > (schema.maxItems ?? Infinity)) out.push(`${here} takes at most ${schema.maxItems}`);
    if (schema.items) value.forEach((v, i) => out.push(...problemsWith(v, schema.items, `${at}[${i}]`)));
  }
  if (kind === "object") {
    for (const name of schema.required ?? []) if (value[name] === undefined) out.push(`${at ? `${at}.` : ""}${name} is missing`);
    for (const [name, s] of Object.entries(schema.properties ?? {}))
      if (value[name] !== undefined) out.push(...problemsWith(value[name], s, at ? `${at}.${name}` : name));
  }
  return out;
}

// ── The calls ───────────────────────────────────────────────────────────────

/** A small request of what the schema requires. */
function sample({ id, capability, input_schema: schema }) {
  const body = { model: id };
  const properties = schema?.properties ?? {};
  const required = new Set(schema?.required ?? []);
  if (properties.prompt || !schema) required.add("prompt");
  for (const field of required) {
    const p = properties[field] ?? {};
    const one = p.type === "array" ? (p.items ?? {}) : p;
    let value = one.default ?? p.examples?.[0] ?? one.enum?.[0];
    if (p["x-media"]) value = `data:${MEDIA[p["x-media"]].type};base64,${MEDIA[p["x-media"]].data().toString("base64")}`;
    if (value === undefined) value = { integer: one.minimum ?? 1, number: one.minimum ?? 1, boolean: false }[one.type] ?? "A quiet sea at dawn";
    body[field] = p.type === "array" && !Array.isArray(value) ? Array(p.minItems ?? 1).fill(value) : value;
  }
  if (capability === "text") Object.assign(body, { messages: [{ role: "user", content: "Say hi." }], max_tokens: 50 });
  if (capability === "text_to_speech" && (properties.input || !schema)) body.input = "Good morning.";
  return body;
}

const post = (path, body) =>
  fetch(origin + path, { method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify(body) });

async function parsed(answer, where) {
  const text = await answer.text();
  must(answer.ok, `${where} answers ${answer.status}: ${text.slice(0, 300)}`);
  try {
    return JSON.parse(text);
  } catch {
    throw new Wrong(`${where} answers no JSON: ${text.slice(0, 100)}`);
  }
}

const TYPES = {
  image: ["image/png", "image/jpeg", "image/webp", "image/gif", "image/avif"],
  video: ["video/mp4", "video/webm", "video/quicktime"],
  audio: ["audio/mpeg", "audio/wav", "audio/x-wav", "audio/ogg", "audio/opus", "audio/aac", "audio/flac", "audio/mp4"],
};

function checkFile(kind, type, data) {
  type = type.split(";")[0].trim().toLowerCase();
  must(TYPES[kind].includes(type), `the ${kind} has the type ${type || "(none)"}; RunApps takes ${TYPES[kind].join(", ")}`);
  must(data.byteLength > 0, `the ${kind} is empty`);
  good(`${kind}, ${type}, ${data.byteLength} bytes`);
}

async function checkLink(kind, link) {
  must(typeof link === "string" && link, `there is no link to the ${kind}`);
  const url = new URL(link, origin);
  must(url.protocol === "data:" || url.protocol === "https:" || url.origin === origin, `${link.slice(0, 80)} is on another server: RunApps reads this one, https links and data: only`);
  const answer = await fetch(url, { headers: url.origin === origin ? headers : {} });
  must(answer.ok, `${link.slice(0, 80)} answers ${answer.status}`);
  const size = answer.headers.get("content-length");
  const data = await answer.arrayBuffer();
  checkFile(kind, answer.headers.get("content-type") ?? "", data);
  if (kind === "video" && url.protocol !== "data:" && !size) note("without a Content-Length a large video takes a detour on its way");
}

const ATTACHED = /^[^/\\:*?"<>|.][^/\\:*?"<>|]{0,99}\.(glb|blend|fbx|usdz|obj|ply|stl|bvh|json|csv|txt|srt|vtt|npz|zip|png|jpg|webp|gif|exr|mp4|webm|mov|mp3|wav|flac|ogg|m4a)$/i;

async function checkAttachment({ name, url }) {
  must(ATTACHED.test(name ?? ""), `an attachment is named ${JSON.stringify(name)}: RunApps leaves it out`);
  must(typeof url === "string" && url, `the attachment ${name} has no url`);
  const at = new URL(url, origin);
  const answer = await fetch(at, { headers: at.origin === origin ? headers : {} });
  must(answer.ok, `the attachment ${name} answers ${answer.status}`);
  good(`an attachment: ${name}, ${(await answer.arrayBuffer()).byteLength} bytes`);
}

const CALLS = {
  async text(model) {
    const body = sample(model);
    const whole = await parsed(await post("/v1/chat/completions", body), "a chat");
    must(typeof whole.choices?.[0]?.message?.content === "string", "the reply is not in choices[0].message.content");
    good(`a reply: ${JSON.stringify(whole.choices[0].message.content.slice(0, 60))}`);

    const answer = await post("/v1/chat/completions", { ...body, stream: true });
    must(answer.ok, `a streamed chat answers ${answer.status}`);
    if (!answer.headers.get("content-type")?.startsWith("text/event-stream")) return note("it does not stream; RunApps sends its reply in one piece");
    const events = (await answer.text()).split("\n").filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trim());
    must(events.at(-1) === "[DONE]", "the stream does not end with data: [DONE]");
    const pieces = events.slice(0, -1).map((e) => JSON.parse(e)).filter((e) => e.choices?.[0]?.delta?.content);
    must(pieces.length > 0, "no event has choices[0].delta.content");
    good(`streamed in ${pieces.length} pieces`);
  },

  async image_generation(model) {
    const { data } = await parsed(await post("/v1/images/generations", sample(model)), "a picture");
    must(Array.isArray(data) && data.length, "there is nothing in data");
    for (const picture of data) {
      if (picture.b64_json) checkFile("image", typeOf(Buffer.from(picture.b64_json, "base64")), Buffer.from(picture.b64_json, "base64"));
      else await checkLink("image", picture.url);
    }
  },

  async text_to_speech(model) {
    const answer = await post("/v1/audio/speech", sample(model));
    if (answer.headers.get("content-type")?.startsWith("application/json")) {
      return checkLink("audio", (await parsed(answer, "speech")).audio_url);
    }
    must(answer.ok, `speech answers ${answer.status}`);
    checkFile("audio", answer.headers.get("content-type") ?? "", await answer.arrayBuffer());
  },

  async speech_to_text(model) {
    const form = new FormData();
    for (const [field, value] of Object.entries(sample(model))) if (field !== "file") form.set(field, String(value));
    form.set("file", new Blob([MEDIA.audio.data()], { type: "audio/wav" }), "check.wav");
    const said = await parsed(await fetch(`${origin}/v1/audio/transcriptions`, { method: "POST", headers, body: form }), "a transcription");
    must(typeof said.text === "string", "there is no text in the answer");
    good(`text: ${JSON.stringify(said.text.slice(0, 60))}`);
  },

  async video_generation(model) {
    let job = await parsed(await post("/v1/videos/generations", sample(model)), "a video");
    must(/^[\w.:-]{1,200}$/.test(job.id ?? ""), "the answer has no id of letters, digits and _ . : -");
    const { id } = job;
    for (let seen = ""; !["succeeded", "failed"].includes(job.status); ) {
      must(["queued", "running"].includes(job.status), `the status is ${job.status}; it must be queued, running, succeeded or failed`);
      const now = `${job.status} ${job.progress ?? 0}%`;
      if (now !== seen) console.log(`        ${(seen = now)}`);
      await sleep(2000);
      job = await parsed(await fetch(`${origin}/v1/videos/generations/${id}`, { headers }), "a look at the job");
    }
    must(job.status === "succeeded", `it failed: ${job.error}`);
    await checkLink("video", job.video_url);
    for (const file of job.attachments ?? []) await checkAttachment(file);
  },
};

async function checkRefusal(model) {
  const paths = { text: "chat/completions", image_generation: "images/generations", text_to_speech: "audio/speech", video_generation: "videos/generations" };
  if (!paths[model.capability]) return;
  const answer = await post(`/v1/${paths[model.capability]}`, { ...sample(model), model: "no such model" });
  const body = await answer.json().catch(() => ({}));
  if (answer.status < 400 || answer.status >= 500) bad(`a model it does not have is answered with ${answer.status}, not 404`);
  else if (typeof body.error?.message !== "string") bad("an error has no error.message");
  else good("an error says what is wrong");
}

const typeOf = (data) =>
  data.readUInt32BE(0) === 0x89504e47 ? "image/png" : data[0] === 0xff ? "image/jpeg" : data.toString("latin1", 8, 12) === "WEBP" ? "image/webp" : "";

const MEDIA = {
  image: {
    type: "image/png",
    data: () => Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAT0lEQVR42u3PQQkAAAgEsEtnJiMaywi+hcEKLNXzWgQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQELguGemFpMRsrUQAAAABJRU5ErkJggg==", "base64"),
  },
  video: { type: "video/mp4", data: () => readFileSync(new URL("sample.mp4", import.meta.url)) },
  audio: {
    type: "audio/wav",
    data() {
      const out = Buffer.alloc(44 + 8000); // a quarter of a second, silent
      out.write("RIFF", 0);
      out.writeUInt32LE(36 + 8000, 4);
      out.write("WAVEfmt ", 8);
      out.set([16, 0, 0, 0, 1, 0, 1, 0, 0x80, 0x3e, 0, 0, 0, 0x7d, 0, 0, 2, 0, 16, 0], 16);
      out.write("data", 36);
      out.writeUInt32LE(8000, 40);
      return out;
    },
  },
};

// ── Go ──────────────────────────────────────────────────────────────────────

try {
  const said = await readDeclaration();
  console.log(options.declaration ?? origin);
  checkDeclaration(said);
  if (!problems && !options["no-calls"] && !options.declaration) {
    for (const model of said.models) {
      if ((options.model && model.id !== options.model) || !CALLS[model.capability]) continue;
      console.log(`${model.id} (${model.capability})`);
      const from = Date.now();
      try {
        await CALLS[model.capability](model);
        await checkRefusal(model);
        console.log(`        ${((Date.now() - from) / 1000).toFixed(1)} s`);
      } catch (e) {
        bad(e instanceof Wrong ? e.message : `${e.message}${e.cause ? ` (${e.cause.message})` : ""}`);
      }
    }
  }
} catch (e) {
  bad(e instanceof Wrong ? e.message : `${e.message}${e.cause ? ` (${e.cause.message || e.cause.code})` : ""}`);
}
console.log(problems ? `\n${problems} to mend` : "\nAll good");
process.exitCode = problems ? 1 : 0;
