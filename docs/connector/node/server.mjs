// What every bridge has in common: the declaration and the endpoints of
// ../declaration.md. Node 22 or later, no packages. Write your models, pass them to
// serve(), and change nothing here. demo.mjs has one model of each kind.

import { randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import { Readable } from "node:stream";

const ENDPOINTS = {
  "/v1/chat/completions": "text",
  "/v1/images/generations": "image_generation",
  "/v1/audio/speech": "text_to_speech",
  "/v1/audio/transcriptions": "speech_to_text",
  "/v1/videos/generations": "video_generation",
};
const HOUR = 3600_000;

/** Throw it for a request that cannot be done as asked. Its message is shown to who asked. */
export class BadRequest extends Error {}

/** Reads a picture, sound or video a request names. */
export async function media(url) {
  if (!/^(https:|data:)/.test(url)) throw new BadRequest("A media link must start with https:// or data:");
  const answer = await fetch(url).catch(() => null);
  if (!answer?.ok) throw new BadRequest("A media link of the request could not be read.");
  return { data: Buffer.from(await answer.arrayBuffer()), type: answer.headers.get("content-type") ?? "" };
}

/**
 * serve({ name, port, key, atOnce, models })
 *
 * A model is what the declaration says about it, and run(request, job):
 *   text              async function*: yields the reply's pieces
 *   image_generation  [{ data, type }]
 *   text_to_speech    { data, type }
 *   speech_to_text    { text, language?, duration?, segments?, words? }; request.file is { data, type, name }
 *   video_generation  { data | path, type, duration? }
 * data is a Buffer, path a file. job.signal says that nobody waits any more,
 * job.progress(0…1) how far a video is. atOnce is how many run at a time;
 * the others wait.
 */
export function serve({ name, port, key = "", host = "127.0.0.1", atOnce = 1, models }) {
  const files = new Map(); // results, for an hour
  const jobs = new Map(); // videos
  const waiting = [];
  let running = 0;

  const declaration = { version: 1, name, models: models.map(({ run, ...said }) => said) };

  async function turn(work) {
    if (running >= atOnce) await new Promise((go) => waiting.push(go));
    else running++;
    try {
      return await work();
    } finally {
      if (waiting.length) waiting.shift()();
      else running--;
    }
  }

  function keep(file) {
    const id = randomUUID();
    files.set(id, file);
    setTimeout(() => files.delete(id), HOUR).unref();
    return `/files/${id}`; // on this server: RunApps fetches it
  }

  async function chat(model, request, job, res) {
    const id = `chatcmpl-${randomUUID()}`;
    const about = { id, created: Math.floor(Date.now() / 1000), model: model.id };
    if (!request.stream) {
      let content = "";
      await turn(async () => {
        for await (const piece of model.run(request, job)) content += piece;
      });
      return json(res, 200, { ...about, object: "chat.completion", choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }] });
    }
    const send = (delta, finish_reason = null) =>
      res.write(`data: ${JSON.stringify({ ...about, object: "chat.completion.chunk", choices: [{ index: 0, delta, finish_reason }] })}\n\n`);
    await turn(async () => {
      for await (const piece of model.run(request, job)) {
        if (!res.headersSent) res.writeHead(200, { "Content-Type": "text/event-stream" });
        send({ content: piece });
      }
    });
    send({}, "stop");
    res.end("data: [DONE]\n\n");
  }

  function startVideo(model, request) {
    const job = { id: randomUUID(), status: "queued", progress: 0 };
    jobs.set(job.id, job);
    turn(async () => {
      job.status = "running";
      const { duration, ...file } = await model.run(request, { progress: (part) => (job.progress = Math.min(99, Math.floor(part * 100))) });
      Object.assign(job, { status: "succeeded", progress: 100, video_url: keep(file), duration });
    })
      .catch((e) => Object.assign(job, { status: "failed", error: say(e) }))
      .finally(() => setTimeout(() => jobs.delete(job.id), HOUR).unref());
    return job;
  }

  async function answer(req, res) {
    const { pathname } = new URL(req.url, "http://localhost");
    // Pages open in this computer's browser could reach this server too.
    if (req.headers.origin) return fail(res, 403, "Not for web pages.");
    if (key && req.headers.authorization !== `Bearer ${key}`) return fail(res, 401, "Wrong API key.");

    if (req.method === "GET") {
      if (pathname === "/.well-known/runapps.json") return json(res, 200, declaration);
      const [, kind, id] = /^\/(files|v1\/videos\/generations)\/([\w-]+)$/.exec(pathname) ?? [];
      if (kind === "files" && files.has(id)) return sendFile(res, files.get(id));
      if (kind && kind !== "files" && jobs.has(id)) return json(res, 200, jobs.get(id));
      return fail(res, 404, "There is nothing here.");
    }

    const capability = req.method === "POST" && ENDPOINTS[pathname];
    if (!capability) return fail(res, 404, "There is nothing here.");
    const request = capability === "speech_to_text" ? await readForm(req) : await readJSON(req);
    const model = models.find((m) => m.id === request.model && m.capability === capability);
    if (!model) return fail(res, 404, `There is no model ${request.model} here.`);

    const gone = new AbortController();
    res.on("close", () => gone.abort());
    const job = { signal: gone.signal, progress() {} };
    switch (capability) {
      case "text":
        return chat(model, request, job, res);
      case "image_generation": {
        const pictures = await turn(() => model.run(request, job));
        return json(res, 200, { created: Math.floor(Date.now() / 1000), data: pictures.map((p) => ({ url: keep(p) })) });
      }
      case "text_to_speech": {
        const { data, type } = await turn(() => model.run(request, job));
        res.writeHead(200, { "Content-Type": type, "Content-Length": data.length });
        return res.end(data);
      }
      case "speech_to_text":
        return json(res, 200, await turn(() => model.run(request, job)));
      case "video_generation":
        return json(res, 200, startVideo(model, request));
    }
  }

  const server = createServer((req, res) =>
    answer(req, res).catch((e) => {
      if (res.headersSent) {
        // The stream has begun: what went wrong is its last event.
        res.end(`data: ${JSON.stringify({ error: { message: say(e) } })}\n\ndata: [DONE]\n\n`);
      } else if (!res.destroyed) {
        fail(res, e instanceof BadRequest ? 400 : 500, say(e));
      }
    }),
  );
  server.requestTimeout = 0;
  server.listen(port, host, () => console.log(`${name}: ${models.length} models at http://${host}:${server.address().port}`));
  return server;
}

/** What may be told of an error: the rest is for the owner's eyes. */
function say(error) {
  if (error instanceof BadRequest) return error.message;
  if (error?.name !== "AbortError") console.error(error);
  return "The model failed. Its program has written down why.";
}

function json(res, status, body) {
  const text = JSON.stringify(body);
  res.writeHead(status, { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(text) });
  res.end(text);
}

const fail = (res, status, message) => json(res, status, { error: { message } });

async function sendFile(res, { data, path, type }) {
  res.writeHead(200, { "Content-Type": type, "Content-Length": path ? (await stat(path)).size : data.length });
  path ? createReadStream(path).pipe(res) : res.end(data);
}

async function readJSON(req) {
  let text = "";
  for await (const part of req.setEncoding("utf8")) text += part;
  try {
    const body = JSON.parse(text);
    if (body && typeof body === "object" && !Array.isArray(body)) return body;
  } catch {}
  throw new BadRequest("The request is not a JSON object.");
}

/** A form as an object: "name[]" and names that come more than once are lists, the recording is file. */
async function readForm(req) {
  let form;
  try {
    form = await new Response(Readable.toWeb(req), { headers: { "Content-Type": req.headers["content-type"] } }).formData();
  } catch {
    throw new BadRequest("The request is not a form.");
  }
  const body = {};
  for (const field of new Set(form.keys())) {
    const values = form.getAll(field);
    const list = field.endsWith("[]");
    body[list ? field.slice(0, -2) : field] = list || values.length > 1 ? values : values[0];
  }
  if (!(body.file instanceof Blob)) throw new BadRequest("The recording is missing.");
  body.file = { data: Buffer.from(await body.file.arrayBuffer()), type: body.file.type, name: body.file.name };
  return body;
}
