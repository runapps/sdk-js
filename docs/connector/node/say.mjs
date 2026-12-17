// Any command-line program can be a model. This one is the computer's own
// voice: `say` on a Mac, espeak-ng elsewhere.
//
//   node say.mjs

import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { BadRequest, serve } from "./server.mjs";

const run = promisify(execFile); // no shell: nothing a request says is run as a command
const mac = process.platform === "darwin";

const voices = mac
  ? (await run("say", ["-v", "?"])).stdout.split("\n").flatMap((line) => {
      const [, name, language] = /^(.+?)\s+([a-z]{2,3}_\w+)\s+#/.exec(line) ?? [];
      return name ? [{ id: name, name, language: language.replace("_", "-") }] : [];
    })
  : ["en", "zh", "de", "fr", "es", "ja"].map((id) => ({ id, name: id, language: id }));

async function speak({ input, voice, speed = 1 }, { signal }) {
  // Check what goes to a program: a wrong voice should say so, not fail.
  if (voice && !voices.some((v) => v.id === voice)) throw new BadRequest(`There is no voice ${voice}.`);
  const folder = await mkdtemp(join(tmpdir(), "say-"));
  const file = join(folder, "out.wav");
  const pace = String(Math.round(180 * speed));
  try {
    const going = mac
      ? run("say", ["-f", "-", "-o", file, "--data-format=LEI16@22050", "-r", pace, ...(voice ? ["-v", voice] : [])], { signal })
      : run("espeak-ng", ["--stdin", "-w", file, "-s", pace, ...(voice ? ["-v", voice] : [])], { signal });
    going.child.stdin.end(input); // the text goes in as text, never as an argument
    await going;
    return { data: await readFile(file), type: "audio/wav" };
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

serve({
  name: "This computer's voice",
  port: Number(process.env.PORT ?? 8301),
  models: [
    {
      id: mac ? "macos-say" : "espeak-ng",
      capability: "text_to_speech",
      description: "The voice that comes with this computer. Plain, quick, in many languages.",
      input_schema: {
        $schema: "https://json-schema.org/draft/2020-12/schema",
        type: "object",
        required: ["input"],
        properties: {
          input: { type: "string", maxLength: 5000, title: "Text", "x-ui": { group: "main", order: 1, widget: "textarea" } },
          voice: { type: "string", enum: voices.map((v) => v.id), title: "Voice", "x-ui": { group: "main", order: 2, widget: "voice_picker" } },
          speed: { type: "number", minimum: 0.5, maximum: 2, default: 1, title: "Speed", "x-ui": { group: "output", order: 1, widget: "slider" } },
        },
        "x-catalog": { voices },
      },
      run: speak,
    },
  ],
});
