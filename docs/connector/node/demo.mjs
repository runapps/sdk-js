// One model of each kind, none of them real: it draws one colour, hums, and
// plays a test picture. Run it, add http://127.0.0.1:8300 on RunApps, and
// replace what is inside run() with your own program.
//
//   node demo.mjs

import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { crc32, deflateSync } from "node:zlib";
import { BadRequest, media, serve } from "./server.mjs";

const schema = (required, properties, more = {}) => ({
  $schema: "https://json-schema.org/draft/2020-12/schema",
  type: "object",
  required,
  properties,
  ...more,
});

serve({
  name: "Demo bridge",
  port: Number(process.env.PORT ?? 8300),
  models: [
    {
      id: "demo-chat",
      capability: "text",
      description: "Repeats what you say, word by word.",
      max_input_tokens: 8192,
      max_tokens: 1024,
      async *run({ messages }, { signal }) {
        const said = messages.at(-1).content;
        const text = typeof said === "string" ? said : said.map((part) => part.text ?? `[${part.type}]`).join(" ");
        for (const word of `You said: ${text}`.split(/(?<= )/)) {
          await sleep(50, null, { signal });
          yield word;
        }
      },
    },
    {
      id: "demo-image",
      capability: "image_generation",
      description: "Draws one colour, chosen by the prompt. Takes up to 2 reference pictures and ignores them.",
      input_schema: schema(["prompt"], {
        prompt: { type: "string", maxLength: 1000, title: "Prompt", examples: ["A quiet blue"] },
        aspect_ratio: { type: "string", enum: ["1:1", "16:9", "9:16"], default: "1:1", title: "Shape" },
        n: { type: "integer", minimum: 1, maximum: 4, default: 1, title: "How many" },
        reference_image_urls: {
          type: "array",
          items: { type: "string", format: "uri" },
          maxItems: 2,
          title: "Reference pictures",
          "x-media": "image",
          "x-role": "reference",
        },
      }),
      async run({ prompt, aspect_ratio = "1:1", n = 1, reference_image_urls = [] }) {
        for (const url of reference_image_urls) {
          const { type } = await media(url);
          if (!type.startsWith("image/")) throw new BadRequest("A reference is not a picture.");
        }
        const [width, height] = { "1:1": [512, 512], "16:9": [768, 432], "9:16": [432, 768] }[aspect_ratio];
        return Array.from({ length: n }, (_, i) => ({ data: png(width, height, colour(prompt + i)), type: "image/png" }));
      },
    },
    {
      id: "demo-speech",
      capability: "text_to_speech",
      description: "Hums for as long as the text would take to read.",
      input_schema: schema(["input"], {
        input: { type: "string", maxLength: 2000, title: "Text" },
        voice: { type: "string", enum: ["low", "high"], default: "low", title: "Voice" },
        speed: { type: "number", minimum: 0.5, maximum: 2, default: 1, title: "Speed" },
      }),
      async run({ input, voice = "low", speed = 1 }) {
        const seconds = Math.min(60, Math.max(1, input.length / 15 / speed));
        return { data: wav(seconds, voice === "low" ? 180 : 360), type: "audio/wav" };
      },
    },
    {
      id: "demo-transcription",
      capability: "speech_to_text",
      description: "Tells how large the recording is instead of writing it down.",
      input_schema: schema(["file"], {
        file: { type: "string", format: "binary", title: "Recording", "x-media": "audio", "x-role": "source" },
        language: { type: "string", title: "Language" },
      }),
      async run({ file, language = "en" }) {
        const text = `A recording of ${file.data.length} bytes.`;
        return { text, language, duration: 1, segments: [{ id: 0, start: 0, end: 1, text }] };
      },
    },
    {
      id: "demo-video",
      capability: "video_generation",
      description: "Takes 6 seconds and answers with a test picture of 2 seconds.",
      input_schema: schema(["prompt"], {
        prompt: { type: "string", title: "Prompt" },
        first_frame_url: { type: "string", format: "uri", title: "First frame", "x-media": "image", "x-role": "first_frame" },
        duration: { type: "integer", minimum: 2, maximum: 8, default: 5, title: "Seconds" },
      }),
      async run({ first_frame_url }, { progress }) {
        if (first_frame_url) await media(first_frame_url);
        for (let i = 0; i < 12; i++) {
          await sleep(500);
          progress(i / 12);
        }
        return { path: fileURLToPath(new URL("sample.mp4", import.meta.url)), type: "video/mp4", duration: 2 };
      },
    },
  ],
});

// ── Something to answer with ────────────────────────────────────────────────

const colour = (text) => {
  const n = crc32(text);
  return [n & 255, (n >> 8) & 255, (n >> 16) & 255];
};

function png(width, height, rgb) {
  const row = Buffer.concat([Buffer.from([0]), ...Array(width).fill(Buffer.from(rgb))]);
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 2], 8); // 8 bits, RGB
  const chunk = (kind, data) => {
    const body = Buffer.concat([Buffer.from(kind), data]);
    const [size, sum] = [Buffer.alloc(4), Buffer.alloc(4)];
    size.writeUInt32BE(data.length);
    sum.writeUInt32BE(crc32(body));
    return Buffer.concat([size, body, sum]);
  };
  const pixels = deflateSync(Buffer.concat(Array(height).fill(row)));
  return Buffer.concat([Buffer.from("\x89PNG\r\n\x1a\n", "latin1"), chunk("IHDR", head), chunk("IDAT", pixels), chunk("IEND", Buffer.alloc(0))]);
}

function wav(seconds, pitch, rate = 16000) {
  const samples = Math.round(seconds * rate);
  const out = Buffer.alloc(44 + samples * 2);
  out.write("RIFF", 0);
  out.writeUInt32LE(36 + samples * 2, 4);
  out.write("WAVEfmt ", 8);
  out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20); // PCM
  out.writeUInt16LE(1, 22); // one channel
  out.writeUInt32LE(rate, 24);
  out.writeUInt32LE(rate * 2, 28);
  out.writeUInt16LE(2, 32);
  out.writeUInt16LE(16, 34);
  out.write("data", 36);
  out.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i++) out.writeInt16LE(Math.round(6000 * Math.sin((2 * Math.PI * pitch * i) / rate)), 44 + i * 2);
  return out;
}
