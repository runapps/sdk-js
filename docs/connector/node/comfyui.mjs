// A ComfyUI workflow as a RunApps model.
//
//   1. In ComfyUI, export the workflow in API format (a JSON file).
//   2. In that file, put these in place of the values a request should set:
//        "{{prompt}}" "{{negative_prompt}}" "{{seed}}" "{{width}}" "{{height}}"
//        "{{image}}"   the input of a Load Image node
//        "{{seconds}}" "{{frames}}"
//   3. node comfyui.mjs workflow.json --id my-flux
//      node comfyui.mjs wan.json --id my-wan --video --fps 16
//
// The declaration is made from the placeholders it finds.

import { readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";
import { BadRequest, media, serve } from "./server.mjs";

const { values: options, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    id: { type: "string" },
    about: { type: "string" },
    video: { type: "boolean", default: false },
    fps: { type: "string", default: "16" },
    size: { type: "string", default: "1024" }, // the side of a square picture
    comfy: { type: "string", default: "http://127.0.0.1:8188" },
    port: { type: "string", default: "8302" },
  },
});
if (!positionals[0] || !options.id) {
  console.error("node comfyui.mjs workflow.json --id my-model [--video] [--fps 16] [--size 1024] [--comfy http://127.0.0.1:8188]");
  process.exit(2);
}
const workflow = readFileSync(positionals[0], "utf8");
JSON.parse(workflow); // better now than at the first request
const has = (name) => workflow.includes(`"{{${name}}}"`);

// ── What a request may say ──────────────────────────────────────────────────

const SHAPES = { "1:1": 1, "16:9": 16 / 9, "9:16": 9 / 16, "4:3": 4 / 3, "3:4": 3 / 4 };
const properties = {};
if (has("prompt")) properties.prompt = { type: "string", maxLength: 4000, title: "Prompt", "x-ui": { group: "main", order: 1, widget: "textarea" } };
if (has("image")) {
  const field = options.video ? "first_frame_url" : "source_image_url";
  properties[field] = {
    type: "string",
    format: "uri",
    title: options.video ? "First frame" : "Picture",
    "x-media": "image",
    "x-role": options.video ? "first_frame" : "source",
    "x-ui": { group: "main", order: 2 },
  };
}
if (has("negative_prompt")) properties.negative_prompt = { type: "string", title: "What to avoid", "x-ui": { group: "advanced", order: 1 } };
if (has("width") && has("height")) properties.aspect_ratio = { type: "string", enum: Object.keys(SHAPES), default: "1:1", title: "Shape", "x-ui": { group: "output", order: 1, widget: "tile" } };
if (has("seconds") || has("frames")) properties.duration = { type: "integer", minimum: 1, maximum: 10, default: 5, title: "Seconds", "x-ui": { group: "output", order: 2, widget: "slider" } };
if (has("seed")) properties.seed = { type: "integer", minimum: 0, title: "Seed", "x-ui": { group: "advanced", order: 2 } };

// ── A request ───────────────────────────────────────────────────────────────

const comfy = async (path, init) => {
  const answer = await fetch(options.comfy + path, init);
  if (!answer.ok) throw new Error(`ComfyUI ${path}: ${answer.status} ${(await answer.text()).slice(0, 500)}`);
  return answer;
};

async function upload(url) {
  const { data, type } = await media(url);
  if (!type.startsWith("image/")) throw new BadRequest("That is not a picture.");
  const form = new FormData();
  form.set("image", new Blob([data], { type }), `runapps-${Date.now()}.${type.split("/")[1]}`);
  const kept = await (await comfy("/upload/image", { method: "POST", body: form })).json();
  return kept.subfolder ? `${kept.subfolder}/${kept.name}` : kept.name;
}

async function run(request, { signal, progress }) {
  const side = Number(options.size);
  const shape = Math.sqrt(SHAPES[request.aspect_ratio ?? "1:1"]);
  const even = (n) => Math.round(n / 16) * 16;
  const seconds = request.duration ?? 5;
  const values = {
    prompt: request.prompt ?? "",
    negative_prompt: request.negative_prompt ?? "",
    seed: request.seed ?? Math.floor(Math.random() * 2 ** 48),
    width: even(side * shape),
    height: even(side / shape),
    seconds,
    frames: Math.round(seconds * Number(options.fps)) + 1,
  };
  const picture = request.first_frame_url ?? request.source_image_url;
  if (picture) values.image = await upload(picture);
  const graph = JSON.parse(workflow, (_, value) => {
    const name = typeof value === "string" && /^\{\{(\w+)\}\}$/.exec(value)?.[1];
    return name && name in values ? values[name] : value;
  });

  const clientId = crypto.randomUUID();
  const steps = new WebSocket(`${options.comfy.replace(/^http/, "ws")}/ws?clientId=${clientId}`);
  steps.onerror = () => {}; // only how far it is
  steps.onmessage = ({ data }) => {
    if (typeof data !== "string") return;
    const said = JSON.parse(data);
    if (said.type === "progress") progress(said.data.value / said.data.max);
  };
  const { prompt_id: id } = await (await comfy("/prompt", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prompt: graph, client_id: clientId }) })).json();
  try {
    for (;;) {
      await sleep(1000, null, { signal });
      const done = (await (await comfy(`/history/${id}`)).json())[id];
      if (!done) continue;
      if (done.status?.status_str === "error") throw new Error(`ComfyUI: ${JSON.stringify(done.status.messages)}`);
      return results(done.outputs);
    }
  } catch (e) {
    if (signal?.aborted) {
      const body = JSON.stringify({ delete: [id] });
      await comfy("/queue", { method: "POST", headers: { "Content-Type": "application/json" }, body }).catch(() => {});
    }
    throw e;
  } finally {
    steps.close();
  }
}

const TYPES = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", mp4: "video/mp4", webm: "video/webm" };

/** The files the workflow saved. Nodes put them under images, gifs or videos. */
async function results(outputs) {
  const wanted = options.video ? "video/" : "image/";
  const found = Object.values(outputs)
    .flatMap((node) => Object.values(node).flat())
    .filter((file) => file?.filename && TYPES[file.filename.split(".").pop().toLowerCase()]?.startsWith(wanted));
  const saved = found.filter((file) => file.type === "output");
  const files = await Promise.all(
    (saved.length ? saved : found).map(async ({ filename, subfolder = "", type = "output" }) => ({
      data: Buffer.from(await (await comfy(`/view?${new URLSearchParams({ filename, subfolder, type })}`)).arrayBuffer()),
      type: TYPES[filename.split(".").pop().toLowerCase()],
    })),
  );
  if (!files.length) throw new Error("The workflow saved no file: it needs a Save Image or Save Video node.");
  return options.video ? files[0] : files;
}

serve({
  name: "ComfyUI",
  port: Number(options.port),
  models: [
    {
      id: options.id,
      capability: options.video ? "video_generation" : "image_generation",
      description: options.about ?? `A ComfyUI workflow that makes ${options.video ? "videos" : "pictures"}.`,
      input_schema: {
        $schema: "https://json-schema.org/draft/2020-12/schema",
        type: "object",
        required: Object.keys(properties).filter((name) => ["prompt", "source_image_url", "first_frame_url"].includes(name)),
        properties,
      },
      run,
    },
  ],
});
