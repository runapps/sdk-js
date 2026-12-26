# RunApps — SDK and platform docs

[RunApps](https://www.runapps.ai) is a platform for AI web apps. A creator publishes a static frontend; it runs on its own address, `<slug>.runapps.dev`; users sign in with one RunApps account and pay only for the AI they use. This package is the client for building on it: call any model (Claude, GPT, Gemini, DeepSeek, Qwen, MiniMax, GLM, Grok), generate images, audio and video, keep per-user files, and let the platform handle sign-in and billing.

There are two ways to use it:

- **In an app you publish on RunApps.** Users sign in with their RunApps account and pay for their own usage. You never hold a key: create the client without one, `new RunApps()`, and it signs the user in.
- **From your own code.** A server, script or CLI uses a personal API key (`rk_…`), billed to you.

Both use the base URL `https://www.runapps.ai` and the same OpenAI-compatible API under `/v1`.

**Contents:** [Install](#install) · [Build an app](#build-an-app) · [Publish it](#publish-it) · [From your own code](#from-your-own-code) · [Chat](#chat) · [Agents](#agents) · [Files](#files) · [Server functions](#server-functions) · [Models](#models) · [Image, audio, video, embeddings](#image-audio-video-embeddings) · [HTTP API](#http-api) · [Errors](#errors) · [Reference](#reference)

---

## Install

Load the SDK with a script tag in the page's `<head>`, before your own scripts. It defines the global `RunApps`:

```html
<script src="https://www.runapps.ai/sdk/latest.js"></script>
<script>
  const client = new RunApps();   // no key: users sign in with RunApps
</script>
```

That is the only way to run it: every app uses the same, newest SDK, and a fix reaches your app without a rebuild. New releases keep working with code written for older ones. A bundle that carries its own copy of the SDK, or names a fixed version, is refused when you upload it.

**With TypeScript, or a bundler.** Install the types from this repository:

```bash
npm i -D github:runapps/sdk-js
```

and import as usual. The package holds the types and the names, no code: what you import is the script tag's `RunApps`, so nothing of the SDK ends up in your build.

```ts
import { RunApps, APIError, type FileObject } from "@runappsai/sdk";
```

- The script tag is still needed. Without it the first use throws an error that says so.
- Run the same install command again for the newest types.
- No access to GitHub? `npm i -D https://www.runapps.ai/sdk/types-0.43.1.tgz` is the same package.
- Not importing anything? `/// <reference types="@runappsai/sdk/global" />` types the global `RunApps`.
- In Next.js, load the script with `<Script src="…/sdk/latest.js" strategy="beforeInteractive" />`. Importing the package on the server is fine; use it in the browser.

**In Node 18+, Deno or Bun** there is no page, so load the script first; see [From your own code](#from-your-own-code).

The package on npm is no longer updated.

## Build an app

### 1. Create the app, then develop against it

Create the app on the dashboard, under **Creator → Publish**. It gets its slug at once, as a draft visible only to you, before you upload anything. Pass the slug as `project` and run your dev server as usual:

```ts
import { RunApps } from "@runappsai/sdk";

const client = new RunApps({
  project: "my-tool",   // the draft's slug; it stays the same after you upload
});

const resp = await client.chat.create({
  model: "Claude Sonnet 4.6",
  messages: [{ role: "user", content: "Hello!" }],
});
console.log(resp.choices[0].message.content);
```

- Sign-in works from `http://localhost` on any port. The first call sends you to RunApps to sign in and back.
- Calls are charged to the signed-in user, which is you while developing.
- Files and private prompts already use the app's real space, so nothing moves when you upload.

When the app is ready, build it, zip the output and upload it to the same app. See [Publish it](#publish-it).

### 2. Sign-in

```ts
await client.chat.create({ ... });   // sends the user to sign in on first use

client.signIn();                     // send them now
client.signOut();                    // forget the token, also across reloads
client.user;                         // { id, name } or null
client.auth?.onTokenChange(t => {}); // react to sign-in
client.auth?.hasFreshToken();        // avoid showing a "sign in" button needlessly
```

By default the first call that needs a token navigates the page to the sign-in
flow and back, which discards unsaved state in the page. An editor-style app
should ask for a popup instead:

```ts
const client = new RunApps({ signInMode: "popup" });
await client.signIn();               // resolves once the user has signed in; rejects if they close the popup
```

The popup lands back on your origin with the token and closes itself; the
page keeps everything it had and the pending call goes through. After
`signOut()` the next call that needs a token opens the popup again instead of
throwing. Call it from a click handler so the browser allows the popup; a
popup blocked for lack of a user gesture opens on the user's next click or
key press, and one blocked on a real gesture falls back to the redirect.

The SDK holds one token per user per app. While someone is signed in, the page has the **app bar**: a slim bar with three dots at one edge that opens a small window with their favourite apps, apps that go with yours, and their account (who is signed in, *Report a problem*, sign out). It is the same in every app and cannot be turned off.

The three dots are lights, and an app does nothing for them: the first is for calls to models, the second for files read and saved through `client.files`, `client.drive` and `client.spaces`, the third for the sync and the network. Dark is nothing going on, blue blinking is work in hand, green for a moment is done, amber is waiting (offline), red is failed. The bar's edge turns amber when something waits for the user: a call refused for want of balance, a background run of this app that waits for them, files another app sent that were not taken. The window names each light with what it says now, and a click on one shows the calls and their cost, the last files, or the sync.

**Typing with an input method.** While someone writes Chinese, Japanese or Korean, the Enter that picks the words and the Escape that drops them never reach your page from an `<input>` or `<textarea>`: a field that sends on Enter needs no check. In a `contenteditable` of your own, skip a key whose `isComposing` is true or whose `keyCode` is 229.

The bar sits at the middle of the top edge until the user moves it to another side, which then holds in all their apps. If your app keeps something at that spot, start it elsewhere: `new RunApps({ project, dockPosition: "bottom" })` (`"top"`, `"bottom"`, `"left"` or `"right"`). It is 46 px long and 9 px deep, takes the pointer on a strip of 58 by 13 px, and is only a thin line while the user types or draws, until 2.5 s after they stop, and while the page is full screen. Someone who has never opened it, in any app, sees a one-line note beside it. `showIdentityBadge`, `hideIdentityBadge` and `badgePosition`, from the corner badge it replaced, no longer do anything.

`project` is optional on `*.runapps.dev`, where the address already says which app it is. It is required on localhost and when the client runs on a personal key. Sign-in only works on the app's own `*.runapps.dev` address and on `http://localhost`. With no key, a browser client signs the user in on its own; outside a browser there is no one to sign in, so pass `apiKey`.

### 3. Private prompts

Everything in a frontend can be read in the browser. To keep a prompt private, ship it in the bundle where the platform reads it but never serves it. Put a `bundle.json` at the root of the zip that names your prompt files:

```json
{
  "prompts": {
    "outline": "prompts/outline.md",
    "critic": "prompts/critic.md",
    "greeting": { "text": "You are the concierge of {{app}}. Be brief." }
  }
}
```

A short prompt can be written straight into `bundle.json` as `{ "text": "…" }` instead of a file. Neither `bundle.json` nor the files it names can be downloaded from your app's address. Files under `.private/prompts/<id>.md` also work without an entry, because dot folders are never served; `"prompts_dir": "ai/prompts"` in `bundle.json` names another folder for that, which is then withheld whole. Call a prompt by id and fill its `{{variables}}`:

```ts
await client.chat.create({
  model: "Claude Sonnet 4.6",
  messages: [{ role: "user", content: "A detective in a lighthouse." }],
  prompt: { id: "outline", vars: { genre: "mystery" } },   // {{genre}} in outline.md
});
```

The platform adds the prompt as the system message and tells the model to keep it confidential.

Image, video and speech calls take the same reference in place of their text: the filled-in prompt becomes the `prompt` (or the spoken `input`), and only the id and the variables leave the browser. A prompt field can also be a list of references and plain texts, joined in order by a blank line, so a private style guide can precede the user's own words, or a persona and a rules prompt can stay two files:

```ts
await client.image.generate("MiniMax Image-01", {
  prompt: [{ id: "house-style" }, userText, { id: "no-text-in-image" }],
});
await client.chat.create({ model, prompt: [{ id: "persona" }, { id: "rules", vars }], messages });
```

```ts
await client.image.generate("MiniMax Image-01", {
  prompt: { id: "poster", vars: { subject: "a lighthouse at dusk" } },   // poster.md: "A {{subject}}, in the studio's house style: …"
});
await client.video.generate("MiniMax Hailuo 2.3", { prompt: { id: "trailer", vars: { scene } }, duration: 5 });
await client.audio.speech("MiniMax Speech 2.6 HD", { input: { id: "narration", vars: { name } }, voice: "English_radiant_girl" });
```

While developing locally, before a bundle exists, send the text inline as `prompt: { template: "…", vars }`. Only the app's creator may do this. Keep it out of production builds, for example behind `import.meta.env.DEV`.

## Publish it

Upload your build as a **zip** on the app's publish page:

- **Size.** Up to 100 MB.
- **Entry page.** The zip needs at least one HTML file. `index.html` is the default page, and you can pick another.
- **Asset paths.** Your app runs at the root of its own address, so absolute paths such as `/assets/app.js` work.
- **Client-side routing.** A request for a path without a file extension that doesn't exist, such as `/settings`, gets your entry page.
- **Hidden files.** Files and folders whose name starts with a dot, such as `.env` or `.git`, are never served.
- **Large files loaded on demand** (a runtime such as Pyodide, wasm engines, models, language data, sample scenes) belong in your [public folder](#large-files-loaded-on-demand), not in the zip. The zip is what every visit starts from; the public folder is fetched only when the app asks for a file.

You can upload a new zip at any time; it replaces the old one immediately.

| Visibility | Who can open it | Listed in the library |
|---|---|---|
| Draft | Only you | No |
| Private | Anyone with the link | No |
| Public | Everyone | Yes, after review |

Submitting an app as public sends it to review. If it is rejected, fix it and submit again.

### Earnings

Set a **creator fee** of 0% to 50% on the publish page. On every AI call a user makes in your app, they pay the fee on top of the model charge. The whole fee goes to your **earnings balance**, and your own use of your app carries no fee. You can transfer earnings to your main balance or withdraw them to PayPal, with a $10 minimum and 3 to 5 business days for payouts.

### What your users see

Users find public apps in the library and open them at `<slug>.runapps.dev`. They top up a US-dollar balance by card or PayPal, or Alipay and WeChat Pay in the Chinese interface, and each call is charged at the model's price plus your fee. Your app's page shows the fee before they open it. Users can set a daily budget, and the files your app saves for them appear on their Storage page. Removing your app from their account deletes those files.

## From your own code

Create a key on the dashboard's **API Keys** page.

```ts
import "@runappsai/sdk/node";              // loads https://www.runapps.ai/sdk/latest.js
import { RunApps } from "@runappsai/sdk";

const client = new RunApps({ apiKey: "rk_…" });

const resp = await client.chat.create({
  model: "Gemini 3 Flash",
  messages: [{ role: "user", content: "Hello!" }],
});
console.log(resp.usage.total_cost);   // USD
```

Any OpenAI-compatible client works too:

```python
from openai import OpenAI

client = OpenAI(api_key="rk_...", base_url="https://www.runapps.ai/v1")
client.chat.completions.create(model="Claude Sonnet 4.6", messages=[{"role": "user", "content": "Hello!"}])
```

```bash
curl https://www.runapps.ai/v1/chat/completions \
  -H "Authorization: Bearer $RUNAPPS_API_KEY" \
  -H "Content-Type: application/json" \
  -d '{"model": "Claude Sonnet 4.6", "messages": [{"role": "user", "content": "Hello!"}]}'
```

Never put an `rk_…` key in a frontend; an app on RunApps creates its client without a key. `baseURL` overrides the base URL in either mode.

## Chat

`POST /v1/chat/completions` follows the OpenAI format, streaming or not. If you leave out `model`, the user's default model is used, then the platform's; the response's `model` (every chunk's, when streaming) names the one that ran, and the app bar's activity list shows that name once the call ends. `usage.total_cost` is the charge in USD; when streaming, the last chunk carries `usage`.

```ts
for await (const chunk of client.chat.stream({ model: "Gemini 3 Flash", messages })) {
  for (const c of chunk.choices) process.stdout.write(c.delta.content ?? "");
  if (chunk.usage) console.log("\ncost", chunk.usage.total_cost);
}
```

**Images, video and audio in messages.** Check that the model accepts them with `acceptsModality(model, "video")`; unsupported parts are rejected with a 400 before anything is charged.

```ts
import { userMessageParts, textPart, videoPart } from "@runappsai/sdk";

await client.chat.create({
  model: "Gemini 3 Vision",
  messages: [userMessageParts(textPart("Summarise this clip"), videoPart("https://example.com/clip.mp4"))],
});
```

**Your own tools.** Pass `tools: [{ type: "function", function: { name, description, parameters } }]`, read `choices[0].message.tool_calls`, and answer with `toolResultMessage(toolCallId, output)` on the next turn.

**Thinking.** One field for every model that can think: `reasoning_effort` — `"none"` answers without thinking, `"minimal"`, `"low"`, `"medium"`, `"high"`, `"xhigh"` or `"max"` thinks that hard, and leaving it out takes the model's default. A level a model doesn't offer becomes its nearest one (`"none"` on a model that always thinks becomes its lightest level). Each model lists its levels and default in `options.inputs.reasoning_effort`, and models that think carry the `reasoning` capability tag. The reasoning arrives as `reasoning_content`, on the message or on each streamed delta, before the answer (OpenAI and Gemini models report only `usage.completion_tokens_details.reasoning_tokens`); it is billed as output and counts toward `max_tokens`. In a conversation with tool calls, keep `reasoning_content` on the assistant turns you send back.

```ts
for await (const chunk of client.chat.stream({ model: "DeepSeek", messages, reasoning_effort: "high", max_tokens: 8192 })) {
  const d = chunk.choices[0]?.delta;
  if (d?.reasoning_content) showThinking(d.reasoning_content);
  if (d?.content) showAnswer(d.content);
}
```

**Structured outputs.** `response_format` makes the reply JSON that matches a schema; it works on Claude (sent as `output_config.format`) as well as OpenAI-style models. Add `strict: true` to a tool to guarantee its arguments match `parameters`.

```ts
const res = await client.chat.create({
  model: "Claude Sonnet 4.6",
  messages: [userMessage("Extract the contact: Ann Lee, ann@example.com")],
  response_format: {
    type: "json_schema",
    json_schema: {
      name: "contact",
      schema: {
        type: "object",
        properties: { name: { type: "string" }, email: { type: "string" } },
        required: ["name", "email"],
        additionalProperties: false,
      },
    },
  },
});
const contact = JSON.parse(res.choices[0].message.content ?? "{}");
```

### Web search and reading pages

The platform runs a few tools of its own: `web_search` (Brave), `web_fetch` (reads a page: its title and main content as text, links kept; JSON and plain text as they are) and `twitter_search`. Call them from code:

```ts
const results = await client.web.search("Go 1.27 release notes", { count: 5, freshness: "month" });
const page = await client.web.fetch(results[0].url);        // { url, title, text, published, truncated, … }
const r = await client.tools.call("web_search", { query: "…" }); // { content, data, usage }
```

Or let the model use them: `platformTools` adds their descriptions to the request (fetched from the platform and cached, so new tools need no SDK update) and runs whatever the model calls, in your page, round after round, until it answers:

```ts
const resp = await client.chat.create({
  messages: [{ role: "user", content: "What is the newest Go release?" }],
  tools: myTools,                                   // your own tools still work
  platformTools: ["web_search", "web_fetch"],       // or true for all
  onToolCall: (e) => setStatus(`${e.name}: ${e.status}`),   // running / done / error, with cost
});
history.push(...resp.transcript);                   // every round: replies and tool results
```

`chat.stream` takes the same options: each round's text streams as it comes, the platform's tool calls stay out of the chunks, and the last chunk carries `usage` and `transcript`. When the model calls one of your own tools the loop stops and returns it as usual (any platform calls beside it are already answered in `transcript`). `maxToolRounds` (default 8) bounds the rounds; on the last one the model must answer. `usage.total_cost` includes the tools, `usage.tool_costs` lists them.

| Tool | Does | Price |
|---|---|---|
| `web_search` | Searches the web: title, URL, age and snippet per result | $0.005 per call |
| `web_fetch` | Reads a page as text | $0.0005 per call |
| `twitter_search` | Searches posts on X | $0.003 per call |

A call that fails is not charged; the app's creator fee applies as on model calls. `client.tools.list()` has the current list and prices. In an agent built with [`@runappsai/agent`](https://github.com/runapps/agent) they are the `webTools` option and a globe in its chat's toolbar.

The older `server_tools: ["web_search", …]` field still works: the gateway then runs the loop itself and you get only the final answer.

## Agents

The agent harness — the model ↔ tool loop with a workspace, skills, sessions, compaction, memory and a sandbox — is a separate package while it is in its test phase: [`@runappsai/agent`](https://github.com/runapps/agent) (`https://www.runapps.ai/sdk/agent-latest.js` in a bundle, after the SDK). Nothing in the SDK depends on it.

**Structured answers.** `client.chat.structured(params, schema)` asks with `response_format: json_schema` and returns the parsed value, also when a model wraps it in a code fence; `parseJSONLoose(text)` is the parser on its own.

## Files

Each app has a file space for each signed-in user. Paths look like POSIX paths, and every file has a public `url` you can use in `<img src>`.

File calls go to the files host, `https://files.runapps.ai/u/<hash>/…`, where `<hash>` stands for the signed-in user (the SDK asks the gateway for it once per sign-in). Every file URL is therefore unique to its user and its app, and file traffic stays off the main site. Responses are never cached, since files change. Pass `filesBase: false` to keep the classic `/v1/files` paths on the main base, or a URL to use another base.

```ts
// Write. body: Blob | File | ArrayBuffer | Uint8Array | ReadableStream | string
const obj = await client.files.put("assets/logo.png", pngBlob, { contentType: "image/png" });
await client.files.putString("notes.md", "# hello");
await client.files.putFromURL("cache/cat.jpg", "https://example.com/cat.jpg"); // the platform fetches it

// Read.
const blob = await client.files.get("assets/logo.png");

// A time-limited link that needs no token — for <img src>, <video src>, downloads.
// One hour by default, up to seven days; never cached, always the current bytes.
const src = await client.files.url("assets/logo.png");                 // https://files.runapps.ai/f/…/logo.png
const dl  = await client.files.url("export.csv", { expiresIn: 86400, download: true });
const many = await client.files.urls(["a.png", "b.png"]);              // { "a.png": "…", "b.png": "…" }
const meta = await client.files.stat("assets/logo.png");   // size, etag, last_modified, url
await client.files.exists("assets/logo.png");

// List, with an optional glob (*, **, ?, [abc]) matched against the whole path.
const page = await client.files.list({ prefix: "assets/", glob: "**/*.png", limit: 100 });
// page.next_cursor → pass as cursor for the next page

// Change.
await client.files.move("draft.md", "published.md");
await client.files.copy("template.md", "instances/today.md");
await client.files.del("old.log");
await client.files.deleteDir("tmp");                        // the folder tmp/ and everything under it
await client.files.deleteMany({ prefix: "logs/", glob: "*.bak" });   // by prefix and pattern

// Several operations in one round trip; each result has its own ok and error.
await client.files.batch([
  { op: "put_url", path: "a.jpg", src_url: "https://example.com/a.jpg" },
  { op: "copy", from: "a.jpg", to: "b.jpg" },
  { op: "del", path: "a.jpg" },
]);
```

**Saving app state safely.** Every read returns the file's ETag. Writing with `ifMatch` fails with 412 if another tab or device changed the file since you read it, so a save never silently overwrites someone else's:

```ts
import { APIError } from "@runappsai/sdk";

const { value, etag } = await client.files.readJSON<{ score: number }>("state.json");
const next = { score: (value?.score ?? 0) + 1 };
try {
  await client.files.put("state.json", JSON.stringify(next), {
    contentType: "application/json",
    ...(etag ? { ifMatch: etag } : { ifNoneMatch: true }),   // first save: must not exist yet
  });
} catch (e) {
  if (e instanceof APIError && e.statusCode === 412) { /* read again, merge, retry */ }
}
```

`files.read(path)` is `get` plus the ETag, for files that aren't JSON. `ifNoneMatch: true` refuses to overwrite an existing file (409).

**Files from your own code.** A personal key has no app of its own, so name the app: `new RunApps({ apiKey, project: "my-tool" })`. You get your own files in that app, the same ones the app sees for you. It must be an app you have added or created.

Paths are at most 900 bytes, and a single file is at most 200 MB.

**Large uploads.** `put` takes `onProgress` to show how far an upload is, and `signal` to stop it:

```ts
const stop = new AbortController();
await client.files.put("takes/raw.mp4", file, {
  onProgress: ({ loaded, total }) => bar.style.width = `${(loaded / total) * 100}%`,
  signal: stop.signal,
});
```

Where the platform has storage near the user (mainland China today), a file of 1 MB or more goes from the page straight to it and is usable as soon as it has arrived; the platform makes its other copies afterwards. Nothing changes for your code: the answer, the conditions and the price are the same, and when that storage cannot be reached the file goes through the platform's server. If your page sets a Content-Security-Policy, `connect-src` must allow `https://*.aliyuncs.com`, or every upload takes the longer way. An upload to that storage whose connection breaks is tried again by itself, and the progress then starts over — unless the page has begun a later write of the same file, so old content never replaces new. A write through the server is sent once: when it fails, `put` throws and your app decides.

**Deleting a folder.** `deleteDir(path)` deletes one folder and everything under it, and nothing beside it: `deleteDir("tmp")` takes `tmp/a.txt` and `tmp/x/y.png`, never `tmp-old/…` or `tmp.txt`. It refuses the app's root (`""`, `"/"`, `"."`) and any path with `..` before a request is made, and a folder that does not exist deletes nothing. Nothing deleted can be brought back, so ask the user first; `dryRun: true` deletes nothing and answers how much it would be:

```ts
const { matched, bytes } = await client.files.deleteDir("drafts/old", { dryRun: true });
if (await ask(`Delete ${matched} files (${Math.ceil(bytes / 1024)} KB)?`)) {
  const { deleted } = await client.files.deleteDir("drafts/old");
}
```

`deleteMany({ prefix, glob, dryRun })` is the wider tool: `prefix` is a plain string match, not a folder (`"tmp"` also matches `tmp-old/…`), and `glob` is matched against the whole path. A prefix that names every file of the app is refused unless a glob says so; to delete everything the user has in your app, write `deleteMany({ glob: "**" })`.

### Links that let others in: file tokens

`files.url` lets someone read one file. `files.sign` with `rules` signs a token for any part of the signed-in user's files in this app: what to read, what to add, what to change. Whoever holds the token needs no account. What they write lands in **this user's** files and counts as this user's storage, so an app can hand out a link to collect uploads, answers or sign-ups, and the results come back to the person who shared it.

```ts
// A drop box: anyone with the link can add files under inbox/, nothing else.
const t = await client.files.sign({
  rules: [{ create: "inbox/" }],
  expiresIn: 7 * 86400,                     // seconds; a plain token lasts at most 7 days
  label: "class-7b",
});
t.token;       // "t2.…", a few hundred characters
t.url;         // https://files.runapps.ai/f/t2.…

// Whoever holds it, with no SDK and no sign-in:
await fetch(`${t.url}/inbox/${crypto.randomUUID()}.jpg`, {
  method: "PUT", headers: { "Content-Type": "image/jpeg" }, body: photo,
});
```

| Rule | Allows |
|---|---|
| `{ read: "a.json" }` | Reading the file. With a folder (`"docs/"`), every file below it, and listing it: `GET <url>/docs/?list` |
| `{ create: "inbox/" }` | Writing **new** files only; one that exists answers 409. Two people can never overwrite each other |
| `{ write: "count.json" }` | Writing and overwriting; implies read and create. Send `If-Match: <etag>` to update safely (412 when it changed) |
| `{ remove: "inbox/" }` | Deleting |

A path ending in `/` is a folder and covers everything below it; any other path is that one file. Up to 8 rules per token. `_public/` cannot be named, and `..` is refused. Anything outside the rules answers 403 `token_not_allowed`.

The token is the whole permission: the platform keeps no copy, and checks it by its signature. So:

- **Keep it in the user's own files** if the app must show the link again (`settings/links/<id>.json`). Never in `_public/`.
- **It ends** when it expires, or when the user removes the app, or chooses **Revoke links** on the app's tile on the RunApps home screen, which ends every token they signed for this app. A single token cannot be revoked; delete or rename what it points at instead.
- **It is rate-limited**: `limits.perMinute`, 120 requests a minute by default, 600 at most (429 past it). A server token also has `limits.concurrent` (10 at once by default, 20 at most) and 30 requests a minute from one address. Check usage with `client.files.tokenStats(t.id)`.

**Server tokens.** A plain token lets the holder do anything its rules allow, in any order, as often as the limits permit. When the app must decide what is acceptable (validate an answer, allow one submission per person, check a password, cap the total), sign with `server: true` and let a [server function](#server-functions) do the writing. A server token is refused everywhere except inside your app's own server functions, so a link can carry it safely; it may also live until revoked (`expiresIn` left out or 0).

```ts
const t = await client.files.sign({
  server: true,
  label: linkId,                                   // ctx.token.label in the function
  rules: [
    { read: `forms/${formId}.json` },
    { create: `answers/${formId}/` },
    { write: `counts/${formId}.json` },
  ],
  limits: { perMinute: 600, concurrent: 20 },
});
const link = `https://${location.host}/answer.html#${linkId}/${t.token}`;
```

See [Routes with a file token](#routes-with-a-file-token) for the other half.

## The user's drive

Every user has a drive (我的网盘) on the platform, and each app has a folder of its own in it: `client.drive` (SDK 0.39). It is where what the user makes belongs, since they see it on the [Drive page](https://www.runapps.ai/dashboard/drive) and can open it in any other app. One question decides where a file goes:

- **Can another app do something with this file taken alone?** A document, a picture, an exported video: the drive.
- **Does only your app understand it?** Settings, caches, drafts, a project made of many small files: `client.files`, as before.

```ts
// Your folder in the drive: the same calls as client.files, no window, no question.
await client.drive.files.put("Q3.xlsx", blob);
const { files } = await client.drive.files.list();

// An export: saved at once, a taken name numbered, and a note in the corner says where it went.
await client.drive.save(video, { name: "Film.mp4" });
await client.drive.saveFromURL(result.video_url, { name: "Film.mp4" });   // the platform fetches it, nothing passes through the page
```

`save` needs no click, so it also works when a long export ends on its own; a browser would block a window then.

**The file window.** Use it in place of `<input type="file">` and download links: your folder in the drive, the user's device, and "Elsewhere…" for the rest of their drive and their teams'.

```ts
const [file] = await client.drive.open({ accept: "image/*,.psd" });       // [] when closed; multiple: true for several
if (file) {
  const blob = await file.blob();                                          // or file.text(), file.file()
  // … the user edits …
  if (file.canSave) await file.save(edited);                               // back where it came from
}

const saved = await client.drive.saveAs(blob, { name: "Poster.png" });     // a DriveFile, or null when closed
const pdf = await client.drive.saveAs((name) => renderPDF(name), { name: "Report.pdf" }); // made only once a place is chosen
```

A `DriveFile` has `name`, `size`, `type`, `modified`, `where` (`"drive"` your folder, `"app"` your app's own data, `"picked"` elsewhere, `"device"`), `blob()`, `file()`, `text()`, `save()` and `canSave` (false for a file of the device, or one the user may only read: use `saveAs`). `save` never writes over a version it has not seen: when the file was changed on another device or by a team member, the user is asked, and the answer is `false` if they keep the other one.

To open a file again later, keep its `ref` (a string; null for a file that cannot be reached again) and give it to `client.drive.at(ref)`. `client.drive.recent({ accept, limit })` lists the files last changed, for a start screen.

**What your app can reach.** Your own folder, freely. The rest of the drive only file by file, as the user chooses each in the platform's window: your app can read such a file for a day, and write that one file back where the user may. There is no way to list or search the rest. `client.drive.pick({ accept, multiple, write })` and `client.drive.pickSave({ name, size })` open that window directly; call them from a click.

**Publishing.** A file the user publishes can be opened in all their other apps: there the file window lists it under your app's name and icon, and the user opens it like any other. It is a copy in the `_published` folder of your folder in the drive. The window of `saveAs` has a **Publish** button beside Save, and so have the corner note after `save` and `saveFromURL`, the send menu and the after-download card, so most apps need no code; give a finished piece a button of its own with

```ts
await client.drive.publish(video, { name: "Shot 1.mp4" });   // or a DriveFile: publish(file)
await client.drive.publishFromURL(video_url, { name: "Shot 1.mp4" });   // the server fetches it
client.drive.publishTip(button);   // a publish button of your own says what publishing does, on hover
```

What the other apps published comes back from `drive.open` as a `DriveFile` with `where: "picked"` and `from.app`. Your app works on a copy: `canSave` is false. A file of a kind your `accept` leaves out is shown greyed. `client.drive.published()` gives the same list for a picker of your own.

**Your own data stays out of the window.** It also lists what your app keeps in `client.files`, so that documents saved before there was a drive can still be opened. Name the folders that are not for people: `new RunApps({ project, drive: { hide: ["cache", "projects"] } })`, or `hide: true` for all of it.

`client.drive.explain(err)` words an error for the user in the page's language. Files in the drive count in the user's storage and stay when they remove your app. File tokens cannot be signed for them.

## Public folder

Each app has one folder that anyone can read, with no token and no sign-in: what its creator keeps under `_public/`. Use it for what you want to give every user and keep updating without uploading a new bundle: templates, presets, skills, data. The structure is yours; the platform only stores files.

```ts
// Anyone, signed in or not.
const list = await client.shared.json("templates/index.json");
const { files, next_cursor } = await client.shared.list({ prefix: "templates/" }); // { path, size, etag, url, … }
const blob = await client.shared.get("templates/a/project.zip");
const src = client.shared.url("templates/a/cover.png");    // needs no token: <img src>, fetch(), a model call

// Copy into the signed-in user's own files (the platform does the copying;
// billed to them as a write). Their copy stays theirs when the original changes.
await client.shared.copy("templates/a/cover.png", "my/cover.png");

// Another app's folder.
const skills = await client.shared.of("skill-hub").list({ prefix: "skills/" });

// The creator, signed in to their app.
if (await client.shared.canPublish()) {
  const { etag } = await client.files.read("_public/templates/index.json");
  await client.shared.put("templates/a/project.zip", zipBlob);
  await client.shared.put("templates/index.json", JSON.stringify(list), { ifMatch: etag });
  await client.shared.remove("templates/old/project.zip");
}
```

An update shows on the next read: a file is served with its ETag and revalidated each time. `_public/` is an ordinary folder of the creator's files, so it also appears on their Storage page and works with `client.files`, a personal key (`PUT /v1/p/<slug>/files/_public/…`) and agents. To update several files at once, write them under a new folder and switch `index.json` last, so a reader never sees half an update.

Everything in the folder is public. Do not put anything there that only some users may see. A file that is an HTML page or an SVG downloads when opened directly; `<img>` and `fetch()` work as usual. What another user puts under `_public/` in their own files is just their own file: only the creator's folder is served. Over HTTP: `GET /v1/apps/<slug>/public/<path>` and `GET /v1/apps/<slug>/public?prefix=&cursor=&limit=`.

### Large files loaded on demand

The public folder is also served on your app's own address, at **`/__runapps/public/<path>`**:

```js
// _public/pyodide@0.29.0/… in your files
const py = await loadPyodide({ indexURL: "/__runapps/public/pyodide@0.29.0/" });

const scene = await fetch("/__runapps/public/scenes@2026-12-07/tavern.json").then((r) => r.json());
const worker = new Worker("/__runapps/public/engine@1.4.0/worker.js");
```

This is the place for what the app loads only when a user needs it: a language runtime, wasm engines, ML models, OCR language data, 3D models, sample content. Keep the zip to the app itself.

- **Same origin as the app.** Relative URLs work, there is no CORS to set up, cross-origin isolation (COEP) does not get in the way, and a `new Worker()` script may come from here, which a cross-origin URL may not.
- **Cached for good when the address names a version.** A file inside a folder named `<name>@<version>/` (`pyodide@0.29.0/`, `models@2/`, `scenes@2026-12-07/`) is served as immutable, so a user downloads it once. The same holds for any file asked for with `?v=<etag>` (its ETag from `client.shared.list`, or its first 8 characters). Never overwrite a file in a versioned folder: browsers keep the old one for a year. Put a new version in a new folder and point the app at it.
- **Other files are checked on every load**, as on `client.shared`: an overwrite shows at once.
- **Large files come straight from storage.** The server redirects them to the object store, which answers Range requests, so a large model or video streams and seeks.
- **Upload once** with `client.shared.put`, the Storage page, or a personal key: `PUT /v1/p/<slug>/files/_public/<path>`. Files count towards your storage like any other.
- Pages (HTML, SVG, XML) are not served to be opened: they download. Scripts, wasm, JSON, media and archives are served with their type, taken from the file name when it was stored as `application/octet-stream`.

The same files stay readable from anywhere at `https://www.runapps.ai/v1/apps/<slug>/public/<path>` (what `client.shared.url` returns), which is revalidated every time; use the app-origin address in the app itself.

## Teams

A user may be in teams (团队): spaces several people share. Each app has a folder of its own in every team its user is in, and decides itself what goes there — Infinite Canvas keeps a shared asset and character library. Teams are made, and people invited and given their role, on the site (`client.spaces.manageURL()`), never in an app; an app only reads and writes the team folders of the user it runs for.

```ts
const teams = await client.spaces.list();          // [] when the user is in none: show nothing
for (const team of teams) {
  console.log(team.name, team.role);               // "view" | "add" | "edit" | "owner"
  const { files } = await team.files.list({ prefix: "library/" });
  // files[i].created_by / updated_by: user ids (stat gives them too); team.members() names them
}
const team = await client.spaces.get(id);
await team.files.put("library/a.json", JSON.stringify(entry), { ifNoneMatch: true });
await team.files.putFromURL("library/a.png", myFile.url);   // copy one of the user's own files in
if (await team.can("delete", file)) await team.files.del(file.path);
```

- `team.files` is a `FilesService` like `client.files` (put, get, readJSON, list, stat, putFromURL, move, copy, del, deleteMany, url, urls), on the app's folder of that team. A file's `url` is a read link that lasts 24 hours, and the server checks at every read that the member it was made for is still in the team, so it stops working once they leave or are removed. Keep paths, not links, and ask `team.files.urls(paths)` for fresh ones (read links, up to 7 days, checked the same way). File tokens (`files.sign` with `rules`) are not available in a team.
- **Roles**, each including the one before: `view` reads; `add` creates files and changes or deletes only those it created; `edit` changes and deletes any; `owner` also manages the team. A write the role does not allow is an `APIError` 403 with `code` `space_read_only` or `space_not_yours`; a team the user is not (or no longer) in is 404 `space_not_found`. `team.can(op, file?)` says beforehand.
- **Who pays**: a write is charged to whoever makes it, as storage at the usual price, with no free allowance; nothing a team holds counts towards anyone's own storage. Files stay when the person who wrote them leaves.
- **Following changes**: `team.changes(since)` answers `{changes: [{path, op: "put" | "delete", by, created_by, seq}], seq, more, reset}` (`by` is who wrote or deleted it last, `created_by` who added it, as the server recorded it). From 0 it names every file there is; keep `seq` and ask again from it (every 20 s or so while the team is on screen). `more`: ask again at once. `reset`: your place was too old, start again from 0.
- One file per record works best: a member with `add` can never write a file someone else made, so a shared index file would refuse them. Copy a team file into the user's own files before building on it, so the user's work does not break when the team's copy changes or goes.

## Sending files to another app

An app can send files to another app on the platform — a canvas sends a clip to a video editor, the editor sends its export on to the canvas or to any other app. Sending is one way, and each app treats what it receives its own way. The apps never share storage: the files travel as links, and the receiving app copies them into its own.

**Say what your app takes.** In `bundle.json` at the root of your zip:

```json
{ "receives": [
    { "types": ["video/*"], "action": "edit" },
    { "types": ["audio/*", "image/*"], "action": "open" } ] }
```

`types` are MIME types or `type/*`. `action` is how senders word it: `edit` ("Edit in …") or `open` ("Open in …"). The platform reads this when you upload the bundle; the publish page shows what it found.

**Sending.** List the apps that take a file, then send it from a click (it opens a new tab):

```js
const apps = await client.apps.receivers({ type: "video/mp4" });
// [{ slug, name, icon_url, url, actions: ["edit", "open"] }]

button.onclick = () => client.apps.send(apps[0].slug, {
  files: [{ path: "clips/intro.mp4" }],   // or { blob, name } or { url, name }
});
```

If the other app is already open in a tab, that tab takes the files and the new tab says so; otherwise the new tab becomes the app.

Links to paths are signed for 7 days. A `blob` has no link of its own, so it is first stored in your app's files under `handoff/<id>/`; the SDK deletes those once their link has expired (checked at most once a day while your app is open).

**A "Send to…" in the same place in every app.** Rather than building the menu yourself:

```js
// A button (hidden while no app takes the type) that opens a menu of the apps that do.
exportPanel.append(client.apps.sendButton({ type: "audio/wav", files: [{ blob, name: "mix.wav" }] }));

// After a file is saved somewhere the user doesn't see it (their storage), a corner card
// "Exported mix.wav · Save to drive · Publish · Send to… · ×".
client.apps.offer(blob, "mix.wav");
```

After a download (a link with `download` to a blob the page made) a signed-in user gets the same card by itself, on your app's own address. `new RunApps({ downloadCard: false })` leaves it out; `client.apps.watchDownloads()` turns it on elsewhere, on a dev server for one.

**Receiving.** Nothing is taken without asking. With `confirm: true` the SDK asks the user first ("Video Studio sent you 1 file — Receive / Later / Ignore") and runs your handler only on Receive:

```js
client.apps.onReceive(async (h) => {
  // h.from, h.action, h.files: [{ url, name, type, size }]
  const obj = await h.importTo("received/" + h.files[0].name);  // server-side copy
  addToDocument(obj);
}, { confirm: true });
```

Or ask in your own UI, in the place it belongs, and answer from the handler: `"later"` (the user put it off — offered again the next time the app starts) or `"pass"` (not here, e.g. no document open in this tab — another open tab may take it). Anything else means taken.

```js
client.apps.onReceive(async (h) => {
  if (!editorOpen) return "pass";
  const choice = await myDialog(h);          // "add" | "later" | "ignore"
  if (choice === "later") return "later";
  if (choice === "add") await addToDocument(h);
});
```

Each handoff reaches one tab at a time, even when your app is open in several. `client.apps.waiting()` lists what is waiting without taking it — check it at start to skip a start screen when the app was opened to receive files — and `client.apps.dismiss(id)` drops one.

## Server functions

A frontend cannot keep a secret, cannot be called by another service, and stops when the tab closes. For those cases an app can ship its own server code: JavaScript files in the bundle that the platform runs and never serves. There is nothing to host. A function gets the same client as a page, can call any outside API, and can be reached in three ways: by name from your page, as a URL on your app's address, and on a schedule.

An administrator switches server functions on for each app; until then what the bundle declares is kept and does not run. The **Server functions** section of your app's publish page says whether your app has them, and shows everything below for the bundle you uploaded.

**Declare them.** Put the code under `.private/server/` and list what it offers in `bundle.json` at the root of the zip:

```json
{
  "server": {
    "functions": ["score", { "name": "make", "max_cost": 5 }],
    "routes": [
      { "path": "/api/*", "fn": "api" },
      { "path": "/p/:id", "fn": "page", "auth": "none" },
      { "path": "/hook/stripe", "fn": "stripe", "auth": "none", "budget": 0.05 }
    ],
    "schedules": [{ "cron": "0 9 * * *", "fn": "daily" }],
    "daily_budget": 5
  }
}
```

Every `fn` is a file name under `.private/server/` without `.js`; its default export is the handler. A file that is not listed can only be imported by the others.

**Write one.** All three entries use the same kind of function:

```js
// .private/server/score.js
import { rules } from "./lib/rules.js";

export default async function (req, ctx) {
  const reply = await ctx.client.chat.create({
    prompt: { id: "score" },                                  // a private prompt, as from a page
    messages: [{ role: "user", content: req.body.text }],
  });
  const rate = await fetch("https://api.example.com/rate", {
    headers: { Authorization: "Bearer " + ctx.secrets.RATE_KEY },
  }).then((r) => r.json());
  await ctx.client.files.putString("scores/last.json", JSON.stringify({ rate }));
  return { score: rules(reply.choices[0].message.content), rate };
}
```

| `req` | |
|---|---|
| `body` | A call: the `data` the page passed. A route: the request body, parsed when it is JSON, else a string. A schedule: `{ cron, scheduled_at }`. Up to 256 KB. |
| `rawBody` | A route's body as it arrived (a string). Verify a webhook signature against this, not against `body`. A body that is not text arrives as `bodyBase64`. |
| `method`, `path`, `params`, `query`, `search`, `headers`, `ip` | A route's request. `params` holds the `:name` parts of the path. `Cookie` and `Authorization` are not passed on. |

| `ctx` | |
|---|---|
| `client` | The SDK, already signed in as whoever this run is for (see the table below). |
| `user` | `{ id, name }`, or `null` for an anonymous route request. |
| `trigger` | `"call"`, `"route"` or `"schedule"`. |
| `isCreator` | Whether the caller is the app's creator. |
| `secrets` | The secrets you set on the publish page: `ctx.secrets.RATE_KEY`. |
| `progress(value)` | Reports progress (any JSON value); the page's `onProgress` receives the latest. |
| `token`, `files` | On a route declared `"auth": "token"`: the request's file token (`{ id, label, expiresAt, rules }`) and the files it opens. See [Routes with a file token](#routes-with-a-file-token). |

`console.log` goes to the call's log, which only you see: on the publish page, and in your own calls (`onLogs`, and `logs` on a thrown error).

**Call it from your page.**

```ts
const r = await client.server.call("score", { text });        // JSON in, JSON out

// A long job. With a key, calling again after a reload attaches to the run
// in progress instead of starting (and paying for) another.
const film = await client.server.call("make", { idea }, {
  key: "make:" + projectId,
  onProgress: (p) => show(p),                                  // what the function passed to ctx.progress()
});

const calls = await client.server.running();                   // this user's running calls in this app
await client.server.cancel(calls[0].id);
```

A call may run for up to two hours. `call` waits through that with short requests, so a video that takes forty minutes is still one `await`, in the function and in the page. A failed call throws `ServerFunctionError` with a `code`: `error` (the function threw; `message` is its message), `timeout`, `cancelled`, `limit_…`, `load` (the file does not load), `not_json`, or `call_lost` (the platform restarted the runner; decide whether to call again).

**Routes** are URLs on your app's own address, matched in the order declared, before static files. `:name` matches one segment and a final `*` the rest. A route returns anything:

```js
return { ok: true };                                                        // JSON
return new Response(html, { headers: { "Content-Type": "text/html" } });   // your own type; a string or a Uint8Array, up to 4 MB
return fetch(url, { headers: { Range: req.headers.range } });              // passed through: the bytes never enter your function
return Response.redirect(await ctx.client.files.url("out/film.mp4"), 302); // a large file: let the file host serve it
```

```ts
const res = await client.server.fetch("/api/export?id=1");     // sends the user's token when the page has one
const res2 = await client.server.fetch("/api/me", { auth: true });   // signs the user in first
```

Who the request is comes only from `Authorization: Bearer <the user's token for this app>`, which `client.server.fetch` sends. There are no cookies on an app's address, so another site cannot act as your user. `auth` is `"optional"` (the default: a request without a valid token is anonymous), `"required"` (401 without one), `"none"` (always anonymous) or `"token"` (a file token; [below](#routes-with-a-file-token)). A plain `<img src>`, `<a href>` or a webhook carries no token, so those routes are anonymous. Other sites may call a route only when it says `"cors": "*"`. A route answers within 60 seconds (30 when anonymous); use a call for longer work.

#### Routes with a file token

A route declared `"auth": "token"` is for people without an account who hold a link a user made with `client.files.sign({ server: true, … })`. The page sends the token in the `X-RunApps-Token` header. The platform checks it before your code runs: a missing, altered, expired or revoked token (401 `token_required` / `bad_token`, 410 `token_expired` / `token_revoked`), a token of another app, a plain (non-server) token, or one over its rate (`perMinute`, `concurrent`, 30 a minute from one address: 429) never reaches the function. So a flood of bad requests costs your app nothing.

```json
{ "server": { "routes": [
  { "path": "/api/answer/:link", "fn": "answer", "auth": "token" }
] } }
```

```js
// .private/server/answer.js
export default async function (req, ctx) {
  // The token was signed for one link; refuse it on any other.
  if (ctx.token.label !== req.params.link) return new Response("not found", { status: 404 });
  const form = await ctx.files.json(`forms/${formId(ctx)}.json`);       // null when missing
  const answer = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
  if (!valid(form, answer)) return Response.json({ error: "invalid" }, { status: 422 });
  try {
    // create-only: the browser's id as the name means one answer per browser
    await ctx.files.putJSON(`answers/${form.id}/${answer.browser}.json`, answer, { ifNoneMatch: true });
  } catch (e) {
    if (e.status === 409) return Response.json({ error: "already_submitted" }, { status: 409 });
    throw e;
  }
  return { ok: true };
}
```

```ts
// The answer page, opened from the link (no sign-in):
const [link, token] = location.hash.slice(1).split("/");
await fetch(`/api/answer/${link}`, {
  method: "POST",
  headers: { "X-RunApps-Token": token, "Content-Type": "application/json" },
  body: JSON.stringify(answer),
});
// or, with the SDK loaded: client.server.fetch(`/api/answer/${link}`, { method: "POST", token, body })
```

`ctx.files` reaches the **signer's** files, only where the token's rules allow (403 `token_not_allowed` elsewhere):

| `ctx.files` | |
|---|---|
| `read(path)` | `{ text, etag, contentType }`, or `null` when there is no such file |
| `text(path)`, `json(path)` | The content, or `null` |
| `exists(path)`, `stat(path)` | `true`/`false`; `{ size, etag, contentType }` or `null` |
| `put(path, data, opts)`, `putString`, `putJSON` | Write. `opts`: `contentType`, `ifMatch: etag` (412 when it changed), `ifNoneMatch: true` (409 when it exists) |
| `remove(path)` | Delete |
| `list(folder, { cursor, limit })` | `{ files: [{ path, size, etag, … }], next_cursor }` |

A failure throws a `FileError` with `status`, `code` and, on a 412, the current `etag`. A counter that many people bump is a read and an `ifMatch` write, retried on 412. The token itself never enters the sandbox, and the function cannot make the token do more than its rules. `ctx.user` is `null` and `ctx.client` cannot spend unless the route has a `budget`; the token's writes are the signer's storage, not yours. The platform also limits each address to 20 requests a second per app.

A **webhook** is a route with `"auth": "none"`. Check the sender yourself with `req.rawBody`, the signature header and `crypto.subtle` (SHA-256 and HMAC are there).

**Schedules** are cron expressions in UTC, at least five minutes apart, up to ten per app. A schedule runs once for the app, not once per user, and never because someone opened the app. To show its result to everyone, write it to your [public folder](#public-folder) and read it with `client.shared`. After five failures in a row a schedule is paused and you get an email; resume it on the publish page, or upload a new bundle.

**Who pays.**

| Entry | `ctx.client` acts as | Paid by |
|---|---|---|
| A call, or a route request with the user's token | That user | The user, exactly as if the page had made the same requests. Your creator fee applies. |
| A schedule | You | You. No fee. |
| An anonymous route request, route has a `budget` | You | You, up to `budget` dollars per request (at most $1). |
| An anonymous route request, no `budget` | Nobody | Nothing that needs an account works: those requests fail with a 401. `client.shared` and outside `fetch` still work. |

Running a function is free; only what it uses is charged (models, platform tools, file writes past the free allowance). A call may spend up to `max_cost` dollars (2 by default, 20 at most). Everything you pay for, schedules and anonymous routes together, stops at `daily_budget` dollars per UTC day (2 by default, 50 at most), so a stranger hammering a public route cannot spend more than that.

**The client inside a function** has `chat`, `image`, `video`, `audio`, `embeddings`, `files`, `models`, `tools`, `web` and `shared`. What differs from a page:

- **Media comes as links, not bytes.** An image (`data[0].url`), a speech clip (`result.url`; there is no `result.data` in a function) or a finished video (`video_url`) reaches the function as a link. Keep it with `client.files.putFromURL(path, link)`, or return `fetch(link)` from a route; `(await fetch(link)).arrayBuffer()` reads it when the function really needs the bytes (4 MB at most). Model results are temporary, and a link the platform gave a function means nothing once the call has ended.
- **Waiting costs nothing.** `client.video.wait(id)` and the async image and audio calls are one `await`, however long they take.
- **A long reply: `chat.create`.** Await it like anything else. The model may take up to 30 minutes to write its answer, and the wait costs nothing. Past that, or when nothing at all comes from the model for 10 minutes, the request fails with an `APIError` whose `statusCode` is 504 and whose message names `upstream_timeout`: split the work into smaller requests.
- **`chat.stream` arrives whole**, not token by token, so in a function it is never quicker than `chat.create`.
- **To show a reply as it is written, return the stream from a route**: `return fetch("/v1/chat/completions", { method: "POST", body: JSON.stringify({ ...body, stream: true }) })`. The page gets each event as the model writes it, for up to 30 minutes. A route must return within 60 seconds (30 for an anonymous request), so one that waits for a whole long reply instead fails; a returned stream may go on past that. For a long job with no one watching, call a function (`client.server.call`, two hours) or start a [durable run](#durable-runs).

`fetch` with a path (`/v1/…`) is a platform request as the same identity. With a full URL it is an outside request; private network addresses are refused.

**Secrets.** Keys for outside services go on the publish page, under Server functions → Secrets, and are read as `ctx.secrets.NAME`. They can be replaced or removed there but never read back, changing one needs no upload, and a secret's value is masked if it appears in a log. Up to 20 per app.

**How it runs, and what that asks of your code.** A call is not a process that sleeps through its waits. Each time something it awaited arrives, the platform runs your handler again from the top and replays the results it already has, in the order they came. So:

- **Take the same path every time.** The clock moves only when a result arrives (`Date.now()` is constant between two `await`s), and `Math.random()` and `crypto.randomUUID()` give the same sequence within a call. Do not branch on anything else.
- **Keep computing short.** The engine is a small JavaScript interpreter, tens of times slower than a browser: fine for glue, parsing and scoring, not for heavy work. One stretch of computing between two `await`s may take a second, a call 60 seconds in all; in a [durable run](#durable-runs) five seconds and five minutes. Waiting does not count. The function runs again from the top each time a result arrives, with the results so far, so what it computes at every step adds up as the call goes on: keep a loop of many steps light.
- **Nothing lives between calls.** No globals carried over, no database. Keep state in files.
- **ES modules only.** Import other files under `.private/server/` by relative path. There is no `require` and no npm; bundle a dependency into a file if you need it. `setTimeout` exists, `setInterval` does not. All server code together is at most 256 KB.

**Trying it.** Server code runs from the uploaded bundle, so to try a change, upload the zip again; a draft or private app is enough. Your local dev page can call it (`new RunApps({ project: "<slug>" })`), and a personal key works too: `POST /v1/p/<slug>/fn/run/<name>` with `{"data": …}`, or a route with `curl -H "Authorization: Bearer rk_…" https://<slug>.runapps.dev/api/…`. The publish page lists what the bundle declares, what was left out and why, and the recent calls with their logs. An agent's `check_bundle` reports the same and also loads every handler file, so a syntax error or a missing import shows before a user meets it.

#### Durable runs

A call lives for two hours and ends if the platform restarts its function runner. Work that must not be lost, that waits for the user, or that takes days is a **durable run**: declare the function `durable`, and every result it receives is written down as it arrives. After a restart the run goes on where it stood; nothing it already did is done or paid for again.

```json
{ "server": { "functions": [{ "name": "render", "durable": true, "max_cost": 30, "max_time": "3 days" }] } }
```

`max_time` is how long a run may take, waiting included (a day by default, a week at most); `max_cost` caps what one run may spend (up to $50). Durable runs are switched on for the platform separately from server functions; while they are off, starting one answers 503 `durable_disabled`.

**In the function**, `ctx.step` names the parts of the work:

```js
// .private/server/render.js
export default async function (req, ctx) {
  const { client, step } = ctx;

  const shots = await step.do("plan the shots", { retries: { limit: 2, delay: "10 seconds" } }, async () => {
    const r = await client.chat.create({ prompt: { id: "plan", vars: { chapter: req.body.chapter } } });
    return JSON.parse(r.choices[0].message.content).shots;   // a reply that does not parse throws: asked again
  });

  ctx.progress({ need: "approve", shots });                   // what the page shows the user
  const ok = await step.waitForEvent("approve the shots", { type: "approve", timeout: "3 days" });

  const clips = [];
  for (const [i, s] of ok.payload.shots.entries()) {
    clips.push(await step.do(`shot ${i + 1}`, async () => {
      const done = await client.video.wait((await client.video.generate("Seedance 2.5", { prompt: s.prompt })).id);
      if (done.status !== "succeeded") throw new Error(done.error?.message || "the shot failed");
      return client.files.putFromURL(`out/${req.body.id}/${i}.mp4`, done.video_url);
    }));
  }
  await step.sleep("let the user look", "1 hour");
  return { clips };
}
```

| `ctx.step` | |
|---|---|
| `do(name, [config], callback)` | One step. It is tried again when the callback throws, as `config.retries` says: `{ limit, delay, backoff }` (`backoff`: `"constant"`, `"linear"` or `"exponential"`, the default); `config.timeout` ends an attempt with `StepTimeoutError`. A step tried again makes its requests again, and they are paid for again. Throw `NonRetryableError` (a global) to fail it at once. Returns the callback's value (JSON, at most 256 KB). |
| `sleep(name, duration)`, `sleepUntil(name, time)` | Wait. A duration is milliseconds or text: `"30 seconds"`, `"6 hours"`, `"3 days"`. |
| `waitForEvent(name, { type, timeout })` | Wait for the page to send an event of that `type`; returns `{ type, payload, timestamp }`. An event sent before the wait began is kept for it. `timeout` defaults to 24 hours and then throws `WaitTimeoutError`; give a user who may be away longer. |

Code outside `step.do` works as in any call, and its requests are kept too; steps are what the page sees, and what can be retried. The rules of [how it runs](#server-functions) still hold: take the same path every time. The platform also checks it: a run that makes a different request than it made before ends with the code `nondeterminism`, naming the request.

A platform request that fails with 502, 503, 504 or 429 is asked again three times before the function sees it. A model that did not answer in its time (a 504 naming `upstream_timeout`) is not: it would take as long, and may cost, again. When the user's balance runs out, or the run reaches its spending limit, it **pauses** instead of failing: nothing is lost, and it goes on with `resume()` (for up to 3 days).

The user can pause a run too, with `pause()`, as in Cloudflare Workflows: nothing is interrupted — the request or step in hand finishes (status `waitingForPause`), a sleep or a wait goes on counting — and the run stands still before its next request (`paused`, reason `user`), spending nothing, until `resume()`. It stays paused across restarts, for as long as its `max_time` lasts; nobody is reminded of a pause the user chose.

**From the page:**

```ts
const run = await client.server.create("render", {
  id: "render:" + projectId,              // optional; while this id runs, create answers it instead of starting another
  params: { id: projectId, chapter },     // the function's req.body
  maxCost: 10,                            // optional: this run may spend at most $10
  page: "/project/" + projectId,          // optional: where the dashboard's Background runs opens it (else the app's home)
});

for await (const ev of run.subscribe()) {   // every event so far, then each as it happens; ends with the run
  if (ev.type === "progress") show(ev.data);
  if (ev.type === "wait_started" && ev.eventType === "approve") askToApprove();
  if (ev.type === "workflow_paused") askToTopUp(ev.data.message);
}
const { status, output, error } = await run.status();

await run.sendEvent({ type: "approve", payload: { shots } });   // answers waitForEvent
await run.pause();           // stop before its next request, until resume()
await run.resume();          // after a pause; { maxCost } raises its limit (up to the app's)
await run.retry();           // after it failed: the failed step again, the rest kept
await run.terminate();       // end it
await run.delete();          // end it if need be, and forget it

const again = await client.server.get("render:" + projectId);  // after a reload, on another device
const runs = await client.server.list();                       // this user's runs in this app
```

**A page that finds its run again.** Name the run after what it makes, keep the name where a reload finds it (the address, or your own files), and draw the page from `run.status()`, not from what one page happened to see:

```ts
const named = new URLSearchParams(location.search).get("run");
const run = named
  ? await client.server.get(named)                                   // after a reload, in another tab, on another device
  : await client.server.create("story", { id: "book-" + Date.now(), params: { topic } });
history.replaceState(null, "", "?run=" + encodeURIComponent(run.id));

render(await run.status());
for await (const ev of run.subscribe()) {     // everything since the start, then each event as it happens
  log(ev);
  render(await run.status());                 // in a real page, at most a few times a second
}

function render(s) {
  // s.progress / s.output: what to draw. Then the one thing the user can do:
  //   waiting with s.waiting[0].type      → the buttons that send that event
  //   waitingForPause, or paused "user"   → resume()
  //   paused "cost_limit"                 → resume({ maxCost: higher })
  //   paused "insufficient_funds"         → top up, then resume()
  //   errored and s.retryable             → retry()
}
```

A whole app built this way: [`examples/durable-storybook`](examples/durable-storybook) — a narrated picture book (a model writes four pages, the user approves them, each page gets a picture and a narration kept in the user's files), with the run list, a reload in the middle, pause, resume, a raised limit, retry, terminate and delete.

`status()` answers `status` (`running`, `waiting` — sleeping or waiting for an event —, `waitingForPause`, `paused`, `complete`, `errored`, `terminated`), `steps`, `progress`, `cost`, `maxCost`, `waiting` (`[{ step, type, until }]`), `paused` (`{ reason, message, until }`; reason `user`, `insufficient_funds` or `cost_limit`), `retryable`, and at the end `output` or `error`. Events: `workflow_started`, `workflow_paused`, `workflow_completed`, `workflow_errored`, `workflow_terminated`, `step_started`/`_completed`/`_errored`, `attempt_started`/`_completed`/`_errored`, `sleep_started`/`_completed`, `wait_started`/`_completed`/`_timed_out` and `progress`. Keep a subscription's `cursor` to go on from there later (`run.subscribe({ cursor })`); `filter` takes a list of types. A subscription waits with long requests, so an idle one asks about once a minute, and it rides out the platform restarting.

Only the user who started a run sees it and can act on it. When a run waits for that user (an event or a pause) and they are not on the page, the app's icon on their RunApps home page shows a count, and after a day of waiting they get one email. Ended runs are listed for 30 days; a failed one can be retried for 3 days, while its `max_time` lasts. A run goes away with the user's copy of the app and with the account. `client.server.call` on a durable function starts a run and waits for its result, like any call.

Without the SDK, the same is `POST /v1/fn/runs` `{fn, id, params, maxCost}`, `GET /v1/fn/runs[/<id>]`, `GET /v1/fn/runs/<id>/events?cursor=&wait=50` (`{events, cursor, done}`), `POST /v1/fn/runs/<id>/events|pause|resume|retry|terminate` and `DELETE /v1/fn/runs/<id>`, with the user's app token (`/v1/p/<slug>/fn/…` with a personal key).

## Sync

RunApps Sync keeps the data an app stores in IndexedDB on every device the user signs in on, with no code for it. The SDK observes the databases the app opens, pushes committed writes a few seconds later, pulls other devices' changes whenever the page is opened, focused or comes back online, and shows the state on the app bar. It is **on by default** in an app on RunApps (browser sign-in mode) and off for personal keys and Node.

```ts
const client = new RunApps();                       // sync on: every database the app opens
new RunApps({ sync: false });                       // off
new RunApps({ sync: { databases: ["notes"], exclude: ["notes/thumbnails"] } });
```

The app keeps using IndexedDB as before, directly or through Dexie, idb, idb-keyval and the like. The first `indexedDB.open` of a database on a new device waits (up to 5 s) for the user's data to arrive, so the first read already sees it. A larger download goes on after that: the state is `"syncing"` until it lands, `db:change` then names what arrived, and `lastSyncedAt` stays unset until the first whole sync — show "syncing", not an empty list, while a store is empty and `lastSyncedAt` is unset.

When it runs: on page load, when a database is opened, when the page is focused, shown again or back online, and every minute while it is visible; a write goes up about 2.5 s after it commits, and at once when the page is hidden or left (the write on `pagehide` uses `keepalive` so it can finish after the tab closes; one the browser drops waits in the device's log and goes up the next time the app is opened there). A reload never loses a write: pending changes are kept in IndexedDB and pushed on the next load, and a write whose tab closed in the instant between its commit and the log is found and logged again.

Data that was in the app's database before sync saw it — written before the SDK loaded, or before the app turned sync on — is uploaded on the first sync, once per store: every record the cloud has no entry for goes up, stamped older than any real edit, and records the cloud already has keep the cloud's version. When another device's changes are applied, or another tab of the same browser writes to the database (IndexedDB itself has no event for that), `db:change` names the store and keys so the app can re-read; `source` is `"remote"` or `"tab"`:

```ts
client.events.on("db:change", ({ db, store, keys, cleared }) => refresh(store));
client.sync.status();     // { state: "idle" | "syncing" | "offline" | "error" | "off", pending, failed?, lastSyncedAt }
await client.sync.ready(); // the first sync has run
await client.sync.now();   // push and pull right away
```

What syncs: every write that commits — `put`, `add`, `delete`, `clear`, cursor edits, writes made during a version upgrade, `deleteObjectStore` — with Dates, Maps, Sets, typed arrays, Blobs, Errors and `ImageData` intact. Two devices editing one record keep both edits when they changed different fields of a plain object; otherwise the later write wins. Data lives in the user's file space for the app under `db/`, so it counts as the user's storage.

How it stays consistent:

- **All or nothing.** A push that touches several shard files writes a journal first; other devices read the journal with the shards, so a push cut short (tab closed, network gone) is seen whole or not at all, and the next device to see it finishes it.
- **Record by record.** A device applies only records newer than the version it holds, and never overwrites a local write still on its way up (in this tab or another). A record that cannot be stored here (a unique index clash) is skipped without holding up the rest.
- **One clock.** Write times follow the server's clock, in every tab, and are always later than any write the device has seen, so an edit made after reading another device's record wins even if a clock runs ahead or behind.
- **Deletions reach everyone.** A deletion is remembered for 90 days; a device that was away longer drops what the cloud no longer has.
- **A lost file loses nothing.** If a sync file disappears from the user's storage (deleted by hand, or unreadable), the devices that hold its records upload them again, each with the newest version it has; no device deletes a record because the file was rebuilt without it.
- **Values that cannot be synced** (functions, DOM nodes, objects containing themselves) are set aside with a console warning and counted in `status().failed`; the rest syncs.

Keep in mind:

- **Use your own keys.** `crypto.randomUUID()` or any key the app chooses. `autoIncrement` keys are assigned per device, so two devices creating records offline collide and the later one wins.
- **Leave out what is local.** Caches, decoded media and anything large or rebuildable: `exclude: ["app/cache"]` (a store) or `exclude: ["cache"]` (a whole database). Databases whose names start with `__runapps` are never synced.
- **Writes before the first sync are defaults.** On a device that has never pulled a database (offline on first open), what the app writes loses to the user's data in the cloud, so an app's starting values never overwrite real ones. Records the cloud does not have still go up.
- **Clearing and deleting.** Signed in, `clear()` and `indexedDB.deleteDatabase()` empty the user's data everywhere. Signed out they only empty this device (an app clearing its data on sign-out), and it comes back on the next sign-in.
- **Another user signing in** on the same browser starts from their own data; the previous user's synced stores are cleared locally before the app's first read, and their unsent changes wait for them to sign in again.
- **An edit wins over an older deletion.** A device that edits a record offline after another deleted it brings the record back. Field merges can combine fields from two writes into a record neither wrote; keep fields that must change together in one field (a nested object).
- Writes made inside a Web Worker are not observed.
- The app bar's third light shows the state: amber when offline or retrying, blue while changes are sent, green for a moment when a sync has moved something; its row in the account panel has the pending changes and the last sync time.

## Keeping the screen on

A phone that locks its screen suspends the page: a streaming reply is cut off where it was (and billed for what it had produced), a realtime voice session closes, an upload stops. So while the app is doing such work the SDK holds a screen wake lock, and lets it go a minute after the last of it ended. It is **on by default** wherever the browser has the Screen Wake Lock API (Chrome and Edge 84+, Safari 16.4+, Firefox 126+); elsewhere, and when the device refuses (power saving), nothing changes.

```ts
const client = new RunApps();                              // on
new RunApps({ keepAwake: false });                         // off
new RunApps({ keepAwake: { graceMs: 30_000, maxWaitMs: 120_000 } });
new RunApps({ keepAwake: { auto: false } });               // only what the app holds itself
```

What keeps the screen on:

| While | For how long |
|---|---|
| a reply streams (`chat.stream`, every round of a tool loop), a realtime session is open | until it ends |
| any other model or tool call runs, `generateAsync` / `editAsync` / `speechAsync` / `transcribeAsync` wait for their job | until it ends, at most `maxWaitMs` (5 min) after it began or the user last touched the page |
| a job is polled (`video.wait` / `getStatus`, `image.waitGenerate` / `waitEdit` / `getAsyncStatus` / `getAsyncEditStatus`, `audio.waitSpeech` / `getSpeechStatus` / `waitTranscribe` / `getTranscribeStatus`) | 30 s per poll, under the same limit |
| a file call is still running after 2 s (an upload) | until it ends |
| the app holds it: `client.keepAwake.hold()` | until released |

After the last of these the screen stays on for `graceMs` (1 min) more, which covers the pause between an agent's rounds and leaves time to read the answer; file calls get no such minute, so an app that saves by itself still lets the phone sleep. The five-minute limit is there because a job runs on the gateway whether the screen is on or not — a locked phone only shows the result later — and a touch or a key starts it again.

For work of the app's own that must not be interrupted (an export, a long computation in the page):

```ts
const release = client.keepAwake.hold();        // or hold({ maxMs: 600_000 })
try { await exportVideo(); } finally { release(); }

client.keepAwake.supported;  // can this browser keep the screen on
client.keepAwake.active;     // is it being kept on now
```

What it cannot do: a page in the background loses the lock (the SDK asks again when the page is shown, if work is still going on), and nothing stops the user from locking the phone or switching apps. For work that must survive that, use an async job and keep its id (`submitGenerate` + `waitGenerate`, `submitSpeech` + `waitSpeech`, `video.generate` + `wait`, …; see below), or a [server function](#server-functions).

## Reports from your users

The app bar's account panel has **Report a problem**. A user writes what went wrong, may attach a screenshot (captured from the page, pasted or picked; they see it before it goes) and sends it to you. You read reports on the app's publish page under *User reports*, or through the MCP tools `list_app_reports`, `get_app_report` and `resolve_app_report`. You are not told who sent one: each reporter is a short code, the same for one person within your app.

A report also carries what the page remembered, so you can find the cause:

- the app's version, if you say what it is: `new RunApps({ project, appVersion: "1.4.2" })`
- the page's path, never its query or fragment
- the last 20 uncaught errors and unhandled rejections of the page, with stacks
- the last 20 platform calls and how each ended
- the browser, window size, language and SDK version

Addresses in errors and stacks lose their query and fragment before they are kept. All of it stays in the page's memory until a user sends a report: the SDK sends nothing by itself. After an uncaught error the bar's line turns red for a few minutes and the panel's row asks whether to report it.

```ts
client.report.open();                                  // the SDK's window, from a button of your own
client.report.open({ message: "Export stopped at 80%" }); // with words already in it
await client.report.send({ message, screenshot });     // from a form of your own; screenshot is a Blob
```

`send` needs the app's own sign-in (a report belongs to an app), takes a JPEG, PNG or WebP of 4 MB at most, and a user may send ten an hour. The window is in Chinese when the page's `<html lang>` (else the browser's language) is, in English otherwise, and so is the app bar.

## Models

```ts
const all = await client.models.list();
const video = await client.models.list({ capability: "video_generation" });

// The platform's default for a capability: the model the admin starred,
// else the first. One model per capability has `is_default: true`.
const chat = await client.models.default();                  // capability "text"
const tts = await client.models.default("text_to_speech");
const pick = defaultModel(video, "video_generation");        // same, from a list you already have
```

`client.models.list()` and `GET /v1/models` need no key or sign-in, so an app can show its model choices before the user signs in. A client that already holds a token (signed in, or given a key) sends it along, never starting a sign-in for it, and then also gets any model the platform has opened to that user only. Leave `model` out of a request and the gateway uses the user's own preferred model, else this default; `is_default` tells an app which one that is, so it can preselect it. Prices are in pips, where 1 USD is 10,000 pips: token prices per million tokens, `fixed_cost` per image, second or call. A video model priced by resolution (Seedance) also lists `fixed_cost_by_resolution`, a second at each resolution; 1080p costs about 2.5× 720p. Each model names its maker in `vendor` (`{ id, name, name_zh, url, icon_url }`, the icon an absolute URL; absent when the catalogue names none), not to be confused with the service that runs it. Each model carries `capability_tags`, such as `t2v`, `i2v`, `voice_clone` or `timestamps`; filter with `hasCapabilityTag`. Chat models list `input_modalities`; check with `acceptsModality`. A chat model also lists `score`, its [Artificial Analysis Intelligence Index](https://artificialanalysis.ai/) (0–100, higher is stronger; v5.0.1, read 2026-11-19), to weigh against its price; models the index doesn't cover have none. Every model describes the request it takes in `input_schema`, a JSON Schema (2020-12) with a few `x-` extensions: fields, bounds, enums, cross-field rules (each with its message), which media goes where, and a catalogue of voices or emotions (`x-catalog`). The format, the extensions and the old → new mapping are in [docs/input-schema.md](docs/input-schema.md). `validateRequest(model, body)` returns every problem at once for a form to show; it also takes an `input_schema`, or any part of one such as `{ allOf: [rule] }` (an object without `inputs` / `constraints` / `catalog` is read as JSON Schema). `options.inputs` / `options.constraints` and `getOptionsSchema(model)` are the deprecated older form of the same thing, leaving `/v1/models` no earlier than 2027-03-01. Live prices are also on the [models page](https://www.runapps.ai/models).

```ts
validateRequest(model, { prompt, last_frame_url, duration: 20 });
// [{ field: "duration", rule: "maximum", reason: "must be at most 15" },
//  { field: "last_frame_url", rule: "dependentRequired", reason: "last_frame_url needs first_frame_url" }]
// A broken cross-field rule also says what it means by a stable kind, for your own wording:
// { kind: "requires_all", when: "last_frame_url", fields: ["first_frame_url"], … }
// kinds: any_of, requires_all, requires_any, not_together, one_mode (with modes), total_min / total_max
// (with min / max / count), other (show reason). describeRules(model) lists them all up front.
// With what you know of the files, it checks their lengths and sizes too:
validateRequest(model, body, { files: { [clipUrl]: { seconds: 12, bytes: 3e6 } } });

// Which field each picture, clip or sound goes in, read from the schema alone:
const counts = { image: pictures.length, video: clips.length, audio: sounds.length };
const mode = pickMode(model, counts);          // or pickMode(model, counts, "keyframe"): a user's choice of inputModes(model).modes
const placed = placeMedia(mode, counts);       // placed.left counts what fits nowhere: tell the user, never drop it
const fields = placedFields(placed, { image: pictures, video: clips, audio: sounds });
// Seedance, three pictures: { reference_image_urls: [p0, p1, p2] }; with mode "keyframe", two: { first_frame_url: p0, last_frame_url: p1 }
// In the prompt, name a reference as @图片N / @imageN (@视频N, @音频N): the N-th item of the reference array, from 1.
// The gateway rewrites it into the model's own syntax ("<IMAGE_0>" on Grok, "Image 1" on Wan), so one prompt runs on any model.
// mediaSlots(model) lists every media input; citation(slot, i) gives that own syntax, if you want to show it.
```

### Model slots: let the platform choose the model

An app that uses models for different jobs (a strong one to plan, a quick one to chat, one for pictures) need not hard-code their names. Name the jobs in `bundle.json` at the root of your zip:

```json
{
  "models": {
    "architect": { "label": { "zh": "架构设计", "en": "Architecture" }, "description": "Plans the whole project: the strongest model." },
    "chat": { "label": "Chat", "description": "Short replies: a quick model is enough." },
    "cover": { "capability": "image_generation", "default": "Seedream 5.5", "label": "Cover picture" }
  }
}
```

and name a slot where a model's name goes, with an `@`:

```ts
await client.chat.create({ model: "@architect", messages });
await client.image.generate({ model: "@cover", prompt });
```

A slot's name is a lower-case letter, then letters, digits, `-` or `_`; up to 16 slots. `capability` is `text` unless given (`vision`, `image_generation`, `image_edit`, `video_generation`, `text_to_speech`, `speech_to_text`, `embedding`, `realtime`). `default` is the model you would have, by its catalogue name; `label` and `description` say what the place is for and what kind of model suits it, to the people who run the platform and in your own settings screen. A capability alone is enough: `"chat": "text"`.

The model a slot runs on is the first of these that exists, is open to the user and is of the slot's capability: the model the platform's administrators chose for that place of your app, your `default`, the platform default. A `default` that cannot be used is skipped the same way, never an error: a name that is misspelled or not in the catalogue (`client.models.list()` has the names, matched without regard to case), a model that has left the catalogue, one of another kind than the slot's `capability`, or one the platform has opened to other users only. A slot with no `default` at all goes straight to the platform default. So a model that leaves the catalogue never breaks your app, and the platform can move a place of your app to a better model without a new bundle. Every route that takes `model` takes a slot: chat, images, video, speech, transcriptions, embeddings, realtime, the quotes; in a server function too. A slot the bundle does not declare (a typo, a tab older than the bundle, a local dev server before the first upload) is not an error: the call runs on the platform default. The answer's `X-RunApps-Model-Slot` header says which slot was read and where its model came from (`admin`, `app`, `default`, `unknown`).

**Letting the user choose.** A real model name in `model` is used as it always was, so a slot is a default, never a lock. To offer a choice, read what each slot uses now, preselect it, and send what the user picked instead:

```ts
const slots = await client.models.slots();
// [{ name: "architect", capability: "text", label: {…}, description: "…", model: "GPT-6.2 Astra" }, …]
const model = userChoice.architect ?? "@architect";
await client.chat.create({ model, messages });
```

`client.models.slots()` needs no sign-in, like `list()`. Keep the user's choice wherever your app keeps its settings; the platform stores none. `check_bundle` (and the answer to an upload through the MCP) lists the slots it read under `models`, with anything it left out and why, and says when a `default` names no model of the catalogue or one of another kind (the slot then runs on the platform default); the publish page shows each slot with the model it uses.

**With the agent harness, no code.** A slot named `assistant` is where [`@runappsai/agent`](https://github.com/runapps/agent) (0.3.6+) runs a chat or an agent whose host names no model: declare it in `bundle.json` and `renderChat(el, { client })` sends `"@assistant"` by itself, reads the slot's model for its limits and shows it as the default in its settings, where the user can pick another. An app that declares no such slot sends no model, as before; a slot of another name is passed as `model: "@<slot>"`.

### Models on your own computer

With [RunApps Connector](https://www.runapps.ai/dashboard/local/download) the AI models on a computer can be used in RunApps apps, free of charge ([how it works](docs/connector/README.md)). Access is turned on for each account: [ask for it](docs/connector/README.md#ask-for-access). Ollama, LM Studio, vLLM and other programs with an OpenAI-style chat API are found by themselves. Anything else, such as ComfyUI, Whisper or a program of your own, needs a small server in front of it that says what it can do: [docs/connector](docs/connector) has the protocol, its JSON Schema, examples, ready-made servers in JavaScript and Python, and a check to run. It is written so that an AI assistant can build one from it.

## Image, audio, video, embeddings

```ts
// Image: a data: URI (sync) or a hosted URL (async); decodeMediaUrl() gives the bytes.
const img = await client.image.generate("MiniMax Image-01", {
  prompt: "a developer at a laptop, anime style",
  resolution: "2K", aspect_ratio: "16:9",        // or size: "WxH"
  reference_image_urls: ["https://…"],
});
await client.image.edit("GPT Image", { image: { data: bytes, filename: "photo.png" }, prompt: "add a party hat" });
// generateAsync / editAsync for jobs longer than about 100 s (they wait as long as the job runs, up to a day).
// To keep a job across a page reload: submitGenerate / submitEdit → keep job.id → waitGenerate(id) / waitEdit(id).
// A job outlives a platform restart; one cut off before the model took it ends "failed" (not charged; submit it again).
// onProgress gets { progress (0-100, 0 = unknown), eta_s?, stage? } whenever they change.
// Every async poll (images, audio, video.wait) retries network errors, 5xx and 429 up to 5 times
// or 60 s; the submit is never retried. If it gives up, err.jobId names the job, still running.
const big = await client.image.generateAsync("Qwen-Image 2.1", { prompt: "a lighthouse at dusk", resolution: "2K" }, {
  onProgress: ({ progress, eta_s, stage }) => console.log(progress, eta_s, stage), // 37 61 "denoising, step 14 of 40"
});

// Upscale (tag "upscale"): no prompt; variant and scale pick the model and size.
const hd = await client.image.generateAsync("Topaz Upscale", {
  source_image_url: url,                      // https:// or data: URI; JPEG, PNG or TIFF
  variant: "standard",                        // low_resolution | cgi | high_fidelity | text_refine
  scale: 2,                                   // 1 | 2 | 4 | 6; a PNG stays PNG with its transparency
});

// Speech.
const speech = await client.audio.speech("MiniMax Speech 2.6 HD", { input: "Hello", voice: "English_radiant_girl", emotion: "happy" });
const text = await client.audio.transcribe("OpenAI/Whisper", { file: { data: audioBytes, filename: "a.mp3" } });
const fromUrl = await client.audio.transcribeAsync("Doubao ASR 2.0", { url: "https://…/talk.mp3" }); // no upload
// speechAsync / transcribeAsync for long jobs; voices and emotions are in model.input_schema["x-catalog"].
// result.metadata carries what a model reports beyond the audio (Suno: its takes, lyrics, word timings).

// Any async job across a page reload: submit, keep the id, wait for it later.
const job = await client.audio.submitSpeech("Suno", { input: "a song about rain", extra: { style: "lo-fi" } });
localStorage.setItem("song-job", job.id);
// … after a reload:
const song = await client.audio.waitSpeech(localStorage.getItem("song-job"));
// transcriptions: submitTranscribe / waitTranscribe; one poll: getSpeechStatus / getTranscribeStatus.

// Video: always async. quote() prices a call without running it (USD, what the user pays).
const q = await client.video.quote("Seedance 2.5", { prompt: "a gentle ocean wave", duration: 15, resolution: "720p" });
const task = await client.video.generate("MiniMax Hailuo 2.3", { prompt: "a gentle ocean wave", duration: 5 });
const status = await client.video.wait(task.id, { pollIntervalMs: 5000 });
if (status.status === "succeeded") await client.files.putFromURL(`videos/${task.id}.mp4`, status.video_url);
// Some models give files beside the video (a 3D scene, a GLB). Links last as long as the video's.
for (const file of status.attachments ?? []) await client.files.putFromURL(`videos/${task.id}/${file.name}`, file.url);

// Embeddings.
const e = await client.embeddings.create("text-embedding-3-small", { input: ["alpha", "beta"] });
```

`client.video.quote`, `client.image.quote` and `client.audio.quoteSpeech` take the same arguments as the call and return `{ total_cost, note }`: what the signed-in user would be charged, fees included, without running it. Video is the one to quote: a 30 s 1080p Seedance clip costs dollars, and the price depends on resolution, duration and reference clips. An upscale is priced by the size it makes (Topaz: one credit per 24 MP of output), so quote it too when the source can be large.

`estimateCost(model, params)` gives the same call's price from the catalogue alone, at once and offline, in the same shape (`{ total_cost, note, unit_cost, units, unit, rate }`): the row of `fixed_cost_by_resolution` the gateway bills (`"<resolution>+audio"` while `generate_audio` is true, a quality's row for GPT Image, the dearest for a resolution the table lacks), the model's defaults for what the params leave out, seconds or `n` pictures. It leaves out what only the gateway knows (a fee per reference picture, a reference clip's seconds, a surcharge, platform and creator fees) and is null where the price depends on the result (tokens, speech). Show it while a `quote` is on its way, or to sum many calls; `unitCostRange(model)` is a picker's "$0.10–0.56 / s".

### Results: links, and how to keep them

A picture, video or sound a model makes comes back as a link: an image's `data[0].url`, a video's `video_url`, an async speech job's `audio_url`. It is a `https://files.runapps.ai/g/…` address, kept in the storage nearest the user and readable by anyone with it — put it straight in `<img src>` / `<video src>`, `fetch` it, or pass it to the next model call. It works for a day: `expires_at` (Unix seconds) says until when. A small image may instead come inline as a `data:` URI (`decodeMediaUrl(url)` gives its bytes).

To keep a result, copy it into the user's files with `putFromURL`. The platform copies it on the server; nothing is downloaded into the page or uploaded back, which for a video is the difference between a moment and a minute:

```ts
const saved = await client.files.putFromURL(`videos/${task.id}.mp4`, status.video_url); // saved.url lasts
const pic = await client.files.putFromURL(`images/${job.id}.png`, result.data[0].url);  // not for data: URIs: put() those
```

`client.video.getContent(id)` (and `fetch(link)`) are for when the page needs the bytes themselves, to edit or analyse them; they read the same copy. If the platform could not keep a result, the link is the gateway's own and lasts less (2 hours for a video, 30 minutes for an image); `putFromURL` may then refuse it, and `getContent` + `files.put` is the way to save it.

`VideoGenerateParams` covers keyframes (`first_frame_url`, `last_frame_url`), reference inputs, source video, image and audio drivers, `service_tier: "flex"`, and more. Every `*_url` accepts `https://` or a `data:` URI (`encodeImageUrl(bytes)`).

### Pictures out of a video

`client.video.frames(url, options)` takes pictures out of a video: at given times, a share of the length, the very last picture (to continue a clip from where it ended), or a number spread evenly. `url` is any video's address — a result's `video_url`, a file's `url` or `files.url(path)`, any public `https://` link. Each picture comes back as a result link, like a model's: show it, pass it to the next call, or keep it with `putFromURL`.

```ts
// The last picture of a clip, as the first frame of the next one.
const { data } = await client.video.frames(status.video_url, { at: ["last"] });
await client.video.generate("Seedance 2.5", { prompt: "the camera keeps moving forward", first_frame_url: data[0].url });

// Thumbnails for a timeline: 12 pictures spread over the video, small WebP.
const strip = await client.video.frames(fileUrl, { count: 12, format: "webp", maxWidth: 240,
  onProgress: ({ done, total }) => console.log(done, total) });
strip.video;   // { duration: 10, width: 1920, height: 1080, fps: 24, codec: "h264", frames: 240 }
strip.data;    // [{ at: 0.417, url: "https://files.runapps.ai/g/…", width: 240, height: 135, content_type: "image/webp" }, …]
```

`at` takes seconds (`2.5`), a share (`"50%"`), `"first"` and `"last"`, up to 30 pictures in a call; a time past the end is the last picture, and each answer's `at` is the time of the picture shown then. `format` is `jpeg` (the default), `png` or `webp`; `quality` 1–100; `maxWidth` / `maxHeight` scale down to fit. Up to 4 pictures are answered in one request, more run as a job (`async: true` asks for a job anyway); to keep a job across a reload, `submitFrames` → keep `job.id` → `waitFrames(id)`. It works the same in a server function (`ctx.client.video.frames`), durable runs included.

Only H.264 video in MP4 or MOV is read — what the platform's video models make and what phones, cameras and browsers record. Anything else (H.265, AV1, WebM) fails with an `APIError` whose `code` is `unsupported_video`; the other codes are `video_unreachable` (the address answered an error), `video_too_large` (more than 1 GB had to be read) and `timeout`. Charged per picture (the price is in `usage.total_cost`); a call that fails costs nothing.

### Faces in Seedance references

Seedance refuses a reference picture with a realistic face unless it is in the platform's asset library. The platform takes care of that: a Seedance call that needs it has every picture in `first_frame_url`, `last_frame_url` and `reference_image_urls` checked for faces, and one with a face goes to Seedance as its asset. An app just sends its pictures; there is nothing to call first.

The call fails only when Volcengine's review refuses a picture (422) or the asset library is too busy to take one (429; wait `e.retryAfter` seconds, then submit again):

```ts
try {
  await client.video.generate("Seedance 2.5", { prompt: "…", first_frame_url: photo, reference_image_urls: [a, b] });
} catch (e) {
  if (e instanceof APIError && e.statusCode === 429 && e.retryAfter) { /* try again in e.retryAfter s */ }
  else if (e instanceof APIError && e.statusCode === 422) { /* Volcengine's review refused a picture: e.message says why */ }
  else throw e;
}
```

## Realtime voice

A full-duplex voice conversation: stream the microphone up, get transcripts, text and the spoken reply back as they happen, and interrupt the model mid-sentence.

```ts
const session = await client.realtime.connect({
  model: "Doubao Realtime Voice",
  session: {
    instructions: "You are a friendly voice assistant.",
    audio: { output: { voice: "zh_female_vv_jupiter_bigtts", format: { type: "pcm_s16le", rate: 24000 } } },
  },
});
session.on("conversation.item.input_audio_transcription.completed", (e) => console.log("you:", e.transcript));
session.on("response.output_text.done", (e) => console.log("model:", e.text));
session.on("response.output_audio.delta", (e) => play(base64ToBytes(e.delta))); // 24 kHz PCM16

// 16 kHz mono PCM16, ~20 ms per call, at the pace it is captured.
// In a browser: session.appendAudio(pcm16FromFloat32(float32Samples, audioContext.sampleRate))
session.appendAudio(chunk);
session.say("Hi! What can I do for you?"); // have the model speak
session.cancelResponse();                   // interrupt it

const { usage } = await session.close();    // usage.total_cost, in USD
```

A session can't outspend the account: it ends with close code 4402 when its cost reaches the remaining balance (or today's budget). Pass `maxCost` (USD) to `connect()` for a lower cap; `session.closed` resolves with the code and the final `usage` either way.

Events follow the model's realtime protocol (`session.created`, `…input_audio_transcription.delta`, `response.output_audio.delta`, `response.done`, `error`, …); `session.on("*", …)` sees them all, `for await (const e of session)` iterates them, and `session.send(event)` sends any. The model expects a continuous stream: keep sending silence, or `mute()`, while the microphone is off. On Node < 22 pass `WebSocket` from the `ws` package to `connect()`. Runnable examples: [`examples/realtime-voice.html`](examples/realtime-voice.html) (microphone in the browser) and [`examples/realtime-file.mjs`](examples/realtime-file.mjs) (stream a recording from Node).

### Streaming speech recognition

The same session API does live speech-to-text with a transcription model such as `"Doubao ASR 2.0 Streaming"`: stream audio up and the text comes back while it is still being said. Billed per second of audio.

```ts
const session = await client.realtime.connect({
  model: "Doubao ASR 2.0 Streaming",
  session: { hotwords: ["RunApps", "豆包"] }, // optional: words to favour
});
// e.delta is only the new text (append it, as with OpenAI's Realtime API);
// e.transcript is the sentence so far, revisions included — show that.
session.on("conversation.item.input_audio_transcription.delta", (e) => showPartial(e.transcript));
// A finished sentence, with its position in the audio.
session.on("conversation.item.input_audio_transcription.completed", (e) => addLine(e.transcript, e.start_ms, e.end_ms));

session.appendAudio(chunk);                 // 16 kHz mono PCM16, at the pace it is captured
const { usage } = await session.close();    // end of audio: the last sentence settles first
```

Transcription events follow OpenAI's Realtime API: `delta` is only the newly recognised text, so OpenAI-style code that appends deltas works unchanged; `transcript` on each delta is the sentence so far (the recognizer may revise earlier words: `transcript` shows the revision, while `delta` only ever carries text past what earlier deltas delivered, so appended text keeps up but may hold a few stale characters), and `completed.transcript` is the final sentence (`text` holds the same, for older code). `session.created` reports `session.mode === "transcription"` for these models. For a finished recording, `client.audio.transcribe()` is simpler. Runnable examples: [`examples/realtime-transcribe.html`](examples/realtime-transcribe.html) (live captions from the microphone) and [`examples/realtime-transcribe.mjs`](examples/realtime-transcribe.mjs) (stream a recording from Node).

### Streaming text-to-speech

With a streaming TTS model such as `"Doubao TTS 2.0 Streaming"` the session goes the other way: send text while it is still being written — an LLM's reply, token by token — and the speech starts with the first words. The model finds the sentences itself, so the text can come in pieces of any size. Billed per character.

```ts
const tts = await client.realtime.connect({
  model: "Doubao TTS 2.0 Streaming",
  session: { voice: "zh_female_vv_uranus_bigtts", speed: 1.2, instructions: "用开心的语气说" }, // all optional
});
tts.on("response.output_audio.delta", (e) => play(base64ToBytes(e.delta)));         // 24 kHz PCM16 mono
tts.on("response.output_audio_transcript.delta", (e) => showCaption(e.delta));       // the sentence being spoken

// Speak a chat reply as it streams: speak() reads the chunks' delta.content.
const reply = await tts.speak(client.chat.stream({ model: "DeepSeek", messages }));
reply.status;            // "completed", or "cancelled" after tts.cancelResponse()
reply.usage.characters;  // what this reply was billed for

await tts.speak("还有别的问题吗？");   // a plain string works too; the session stays open between replies
const { usage } = await tts.close();
```

`speak()` resolves once the reply's audio has all been sent; calls made while one is still speaking queue behind it. `cancelResponse()` stops the reply now (barge-in), drops the queued ones and stops reading the chat stream. To show the text as well, iterate the chat stream yourself and pass each piece to `tts.appendText()`, then `tts.commitText()` at the end. Japanese and other languages besides Chinese and English need `language` (e.g. `"ja"`) in the session. `session.voice` is also accepted by `"Doubao Realtime Voice"`, so one session object picks the voice for both. `session.created` reports `session.mode === "tts"`. For a whole text at once, `client.audio.speech()` with `"Doubao TTS 2.0"` is simpler. Runnable examples: [`examples/realtime-tts.html`](examples/realtime-tts.html) (chat reply spoken in the browser as it streams) and [`examples/realtime-tts.mjs`](examples/realtime-tts.mjs) (from Node, saved as WAV).

Without the SDK, open a WebSocket to `wss://www.runapps.ai/v1/realtime?model=<name>[&max_cost=<USD>]` with `Authorization: Bearer <key>`, or from a browser with the subprotocols `["realtime", "runapps-key.<key>"]`. The last frame before the server closes is `{"type":"gateway.usage","usage":{…,"total_cost":…}}`.

## HTTP API

Base URL `https://www.runapps.ai`. Send `Authorization: Bearer <key or app token>`.

| Request | Does |
|---|---|
| `POST /v1/chat/completions` | Chat, OpenAI format |
| `GET /v1/models` | Model catalogue and prices (no key needed) |
| `GET /v1/models/slots[?app=<slug>]` | The app's [model slots](#model-slots-let-the-platform-choose-the-model) and the model each uses now (no key needed; an app token names its own app). Any route's `"model": "@<slot>"` uses one. |
| `POST /v1/images/generations` | Generate images |
| `POST /v1/images/edits` | Edit an image |
| `POST /v1/audio/speech` | Text to speech |
| `POST /v1/audio/transcriptions` | Speech to text (a `file`, or a public `url`) |
| `GET /v1/realtime` (WebSocket) | Realtime voice session, streaming speech recognition, or streaming text-to-speech |
| `GET /v1/audio/voices` | Voices for a speech model |
| `POST /v1/videos/generations` | Start a video job |
| `GET /v1/videos/generations/<id>` | Job status |
| `GET /v1/videos/<id>/content` | The finished video |
| `POST /v1/embeddings` | Embeddings |
| `GET /v1/tools` | The platform's tools, their JSON Schema and price (no key needed) |
| `POST /v1/tools/<name>` | Run one: the body is its arguments; answers `{content, data, usage}` |
| `POST /v1/video/frames` | Pictures out of a video, up to 4: `{url, at: [seconds, "50%", "first", "last"] \| count, format, quality, max_width, max_height}` |
| `/v1/async/…` | Async versions of the image, audio and video-frames calls (`/v1/async/video/frames`, up to 30 pictures): submit, then poll |

### Files over HTTP

With an app token the routes are under `/v1/files`. With a personal key, put the app in the path: `/v1/p/<slug>/files`.

| Request | Does |
|---|---|
| `GET /v1/files?prefix=&glob=&limit=&cursor=` | List files. `limit` defaults to 100, at most 1000. |
| `GET /v1/files/<path>` | Read a file. Returns `ETag`; sends 304 for a matching `If-None-Match`. |
| `HEAD /v1/files/<path>` | Metadata only. |
| `PUT /v1/files/<path>` | Write the request body. Honours `Content-Type`, `If-Match: <etag>` and `If-None-Match: *`. |
| `DELETE /v1/files/<path>` | Delete a file. |
| `POST /v1/files/move` | `{"from", "to"}` |
| `POST /v1/files/copy` | `{"from", "to"}` |
| `POST /v1/files/delete` | `{"prefix", "glob", "dry_run"}`: deletes every file under the prefix that matches the glob (either may be left out, not both). A folder is a prefix ending in `/`. `"dry_run": true` deletes nothing and answers `{"matched", "bytes"}`. |
| `POST /v1/files/put-url` | `{"path", "src_url"}`: the platform downloads the URL into the file. |
| `POST /v1/files/batch` | `{"ops": [...]}`: up to 64 operations, `put_url`, `del`, `move`, `copy`, `exists`, `stat`. |
| `POST /v1/files/sign` | `{"paths": [...], "expires_in"}`: read links. With `{"rules": [...], "server", "label", "expires_in", "limits": {"per_minute", "concurrent"}}`: a [file token](#links-that-let-others-in-file-tokens), answered as `{token, id, expires_at, server, url}`. |
| `GET /v1/file-tokens/<id>/stats` | How often a token was used and refused since the platform started. |

With a plain file token, no key: `GET`, `HEAD`, `PUT` and `DELETE` on `https://files.runapps.ai/f/<token>/<path>`, and `GET …/f/<token>/<folder>/?list&cursor=&limit=`. `PUT` honours `Content-Type`, `If-Match` and `If-None-Match: *`.

The app's folder in the user's [drive](#the-users-drive) has the same routes under `/v1/drive/files` and `/v1/p/<slug>/drive/files`, without file tokens.

A file object has `path`, `size`, `content_type`, `etag`, `last_modified` and `url`.

### Sign-in without the SDK

Send the user to:

```
https://www.runapps.ai/api/sdk/grant?origin=<your origin>&redirect_to=<url to return to>&token_name=runapps_token[&project_id=<slug>]
```

The origin must be your app's own `https://<slug>.runapps.dev` or `http://localhost` on any port, and `redirect_to` must be on that origin. After signing in, the user comes back to `redirect_to` with `#runapps_token=<token>` in the URL fragment. Send it as `Authorization: Bearer <token>` on `/v1` calls. The token belongs to that user in that app. On localhost, pass your app's slug as `project_id`.

## Errors

| Status | Meaning |
|---|---|
| 400 | Bad request, such as an input the model doesn't accept. Nothing is charged. |
| 401 | Missing or invalid key or token. In browser sign-in mode the SDK refreshes the token and retries once. |
| 402 | The balance is too low, or today's budget is reached. |
| 409 | `If-None-Match: *` and the file already exists. |
| 412 | `If-Match` and the file changed since you read it. |
| 429 | Too many requests at once. Retry shortly. |

```ts
try {
  await client.chat.create({ ... }, { signal: controller.signal });
} catch (e) {
  if (e instanceof APIError) console.error(e.statusCode, e.type, e.code, e.message);
  else throw e;   // network errors are the fetch rejection
}
```

Every call takes `{ signal }` for cancellation.

## Reference

| Service | Methods |
|---|---|
| `client.chat` | `create`, `stream`, `structured` |
| `client.models` | `list`, `default`, `slots` |
| `client.files` | `put`, `putString`, `putFromURL`, `get`, `read`, `readJSON`, `stat`, `exists`, `list`, `del`, `deleteDir`, `deleteMany`, `move`, `copy`, `batch` |
| `client.drive` | `files` (the methods of `client.files`), `save`, `saveFromURL`, `open`, `saveAs`, `at`, `recent`, `pick`, `pickSave`, `publish`, `published`, `explain`; on a file `blob`, `file`, `text`, `save` |
| `client.image` | `generate`, `edit`, `generateAsync`, `editAsync`, `submitGenerate`, `submitEdit`, `waitGenerate`, `waitEdit`, `getAsyncStatus`, `getAsyncEditStatus` |
| `client.audio` | `speech`, `speechAsync`, `submitSpeech`, `waitSpeech`, `getSpeechStatus`, `transcribe`, `transcribeAsync`, `submitTranscribe`, `waitTranscribe`, `getTranscribeStatus` |
| `client.realtime` | `connect` → session: `on`, `send`, `appendAudio`, `commitAudio`, `mute`, `unmute`, `say`, `cancelResponse`, `update`, `sendFunctionResult`, `appendText`, `commitText`, `speak`, `close`, `closed` |
| `client.video` | `generate`, `quote`, `getStatus`, `wait`, `getContent`, `frames`, `submitFrames`, `waitFrames`, `getFramesStatus` |
| `client.embeddings` | `create` |
| `client.tools` | `list`, `definitions`, `call`, `runCalls` |
| `client.web` | `search`, `fetch` |
| `client.shared` | `list`, `get`, `text`, `json`, `url`, `copy`, `canPublish`, `put`, `remove`, `of` |
| `client.server` | `call` (options `key`, `onProgress`, `onLogs`), `running`, `cancel`, `fetch`, `url`; durable runs: `create`, `get`, `list`, and on a run `status`, `subscribe`, `sendEvent`, `pause`, `resume`, `retry`, `terminate`, `delete` |
| `client.apps` | `receivers`, `send`, `onReceive` (→ `importTo`, `blob`, `fromApp`; option `confirm`), `waiting`, `dismiss`, `sendButton`, `offer`, `watchDownloads` |

Browser sign-in: `client.signIn()`, `client.signOut()`, `client.user`, `client.auth`.

Sync: `client.sync.status()`, `now()`, `pause()`, `resume()`; option `sync`; events `sync:state`, `db:change`.

Screen: `client.keepAwake.hold()`, `supported`, `active`; option `keepAwake`.

Reports: `client.report.open()`, `send()`; option `appVersion`.

Helpers: `hasCapabilityTag`, `acceptsModality`, `acceptsField`, `requiresField`, `allowedValuesFor`, `validateRequest`, `mediaSlots`, `inputModes`, `pickMode`, `placeMedia`, `placedFields`, `citation`, `describeRules`, `getOptionsSchema` (deprecated), `supportsVoiceClone`, `supportsInstructText`, `defaultVoice`, `encodeImageUrl`, `decodeMediaUrl`, `parseJSONLoose`, `pcm16FromFloat32`, `float32FromPCM16`, `bytesToBase64`, `base64ToBytes`, `ServerTools`, and the message builders `userMessage`, `systemMessage`, `assistantMessage`, `toolResultMessage`, `userMessageParts`, `textPart`, `imagePart`, `videoPart`, `audioPart`.

### Addresses

| Address | What it serves |
|---|---|
| `www.runapps.ai` | The website, dashboard, sign-in and the API (`/v1`) |
| `<slug>.runapps.dev` | Each app; its public folder at `/__runapps/public/` |
| `files.runapps.ai` | Public file links |

## License

MIT
