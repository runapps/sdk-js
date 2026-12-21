# Declaring your own models

RunApps Connector links a computer to a RunApps account, so that the AI models on it can be used in RunApps apps. A program that already speaks the OpenAI chat API (Ollama, LM Studio, vLLM, llama.cpp and the like) is found by itself and needs nothing from this page.

For anything else you write a **bridge**: a small HTTP server on that computer which says what models it has and runs them. This page is all a person or an AI assistant needs to write one. How to connect a computer, add models and write its settings as JSON is in [the guide](README.md).

Local models have to be turned on for a RunApps account before any of this can be used there: [ask for it](README.md#ask-for-access) first. Writing a bridge and checking it with `check.mjs` needs no account.

```
RunApps app ──► RunApps ──► Connector on your computer ──► your bridge ──► your model
                                                     http://127.0.0.1:8300
```

Version 1. Contents: [Start here](#start-here) · [The declaration](#the-declaration) · [Parameters](#parameters) · [The calls](#the-calls) · [Files](#files) · [Errors](#errors) · [Limits](#limits) · [Safety](#safety) · [Existing servers](#existing-servers) · [Checklist](#checklist)

## Start here

| File | What it is |
|---|---|
| [`runapps.schema.json`](runapps.schema.json) | The declaration as a JSON Schema. Name it in `$schema` and an editor checks while you type |
| [`examples/`](examples) | Declarations to copy: [chat](examples/chat.json), [image](examples/image.json), [upscaler](examples/upscale.json), [speech and voice cloning](examples/speech.json), [transcription](examples/transcription.json), [video](examples/video.json), [the shortest one](examples/minimal.json) |
| [`node/server.mjs`](node/server.mjs), [`python/server.py`](python/server.py) | A whole bridge except the model: declaration, endpoints, queue, files, errors. No packages. Write one function for each model and pass it to `serve()` |
| [`node/demo.mjs`](node/demo.mjs), [`python/demo.py`](python/demo.py) | Models that are not real, one of each kind, to run and to change |
| [`node/say.mjs`](node/say.mjs) | A command-line program as a model |
| [`node/comfyui.mjs`](node/comfyui.mjs) | A ComfyUI workflow as an image or video model |
| [`python/whisper.py`](python/whisper.py) | A Python library as a model |
| [`node/check.mjs`](node/check.mjs) | Checks a bridge the way RunApps uses it, and says what to mend |

```bash
node node/demo.mjs                            # answers at http://127.0.0.1:8300
node node/check.mjs http://127.0.0.1:8300     # in another terminal
```

Then, on RunApps under **Local models**, open your computer and press **Find programs**. It looks at the ports 8300 to 8309 and reads the declaration of every bridge it meets there, so give yours one of them. One at another port is added with **Add by hand**: type its address, press **Get the list**, and RunApps reads the same declaration. Nothing is stored on the computer and nothing has to be set in the Connector.

A bridge answers two things: **what it has** (`GET /.well-known/runapps.json`) and **a call** (an endpoint under `/v1`, one for each kind of model). These are the endpoints and fields of RunApps' own API, so an app calls your model the same way as any other.

## The declaration

`GET /.well-known/runapps.json`, at the root of the server:

```json
{
  "$schema": "https://raw.githubusercontent.com/runapps/sdk-js/main/docs/connector/runapps.schema.json",
  "version": 1,
  "name": "My image server",
  "models": [
    {
      "id": "qwen-image",
      "capability": "image_generation",
      "description": "Draws pictures from text. About 20 s a picture.",
      "input_schema": {
        "type": "object",
        "required": ["prompt"],
        "properties": {
          "prompt": { "type": "string", "maxLength": 2000, "title": "Prompt" },
          "aspect_ratio": { "type": "string", "enum": ["1:1", "16:9", "9:16"], "default": "1:1", "title": "Shape" }
        }
      }
    }
  ]
}
```

| Field | | Meaning |
|---|---|---|
| `version` | required | `1` |
| `name` | | What the program is called, for the settings page |
| `models` | required | At most 64 |
| `models[].id` | required | The model's name, unique here. Every request carries it as `model` |
| `models[].capability` | required | What it does, [below](#the-calls) |
| `models[].description` | | What it is good for, its limits, how to prompt it. People and AI agents choose by it |
| `models[].input_schema` | | The fields a request may have, [below](#parameters) |
| `models[].capability_tags` | | What it can do that the schema does not show, [below](#tags) |
| `models[].input_modalities` | text models | What a message may hold: `["text"]` (default), `["text", "image"]` |
| `models[].max_input_tokens`, `max_tokens` | text models | The context window, the longest reply |

Fields not listed here are ignored.

**A model that takes what one on RunApps takes** needs no description of its own. An entry of RunApps' `GET /v1/models` is a declaration already: copy it, whole, and the form, the rules and the limits are the same.

```bash
curl -s https://www.runapps.ai/v1/models | jq '{version: 1, models: [.data[] | select(.id == "Seedance 2.5")]}'
```

Then change what your model does differently, such as its longest `duration`. This is about the parameters. The bridge still answers at [RunApps' endpoints](#the-calls), so a server with another API of its own gets a few lines that translate. `asset://` pictures of Seedance exist only at Volcengine and are refused.

RunApps reads the declaration through the Connector when the user looks for programs or adds one, and adds only models that are there. It does not follow later changes by itself: the user opens the program on that page and presses **Get the list**.

**Not in the declaration**, because it is set on RunApps: which models are on, and how many requests run at a time.

## Parameters

`input_schema` is a JSON Schema (2020-12) of the request body without `model`. RunApps makes the form in its playground from it, apps and AI agents read it, and **a request that breaks it is refused before it reaches your bridge**. The whole format, with its `x-` keywords, is in [`../input-schema.md`](../input-schema.md). What most bridges need:

| To say | Write |
|---|---|
| Must be given | its name in `required` |
| A choice | `"enum": ["480p", "720p"]` |
| Bounds | `minimum`, `maximum`, `maxLength`, `maxItems` |
| What you do when it is left out | `"default"`. RunApps does not fill it in: your program does |
| Label and help in the form | `title`, `description` |
| It takes a file | `"format": "uri"` and `"x-media": "image"` / `"video"` / `"audio"` |
| What the file is for | `"x-role"`: `source` (work on this), `reference` (keep its subject, style or voice), `first_frame`, `last_frame`, `motion` |
| Several files | `"type": "array", "items": {"type": "string", "format": "uri"}, "maxItems": 3` |
| Where and how it is shown | `"x-ui": {"group": "main" / "output" / "advanced", "order": 1, "widget": "textarea" / "slider" / …}` |
| A list of voices | `"x-catalog": {"voices": [{"id", "name", "gender", "language", "preview_url"}]}` |
| One field needs another | `"allOf": [{"dependentRequired": {"last_frame_url": ["first_frame_url"]}, "description": "last_frame_url needs first_frame_url"}]` |

At most 64 KB a model, and no `$ref`.

Any field name works. **Use these names where they fit**, as apps look for them:

| Capability | Fields |
|---|---|
| `image_generation` | `prompt`, `negative_prompt`, `aspect_ratio`, `resolution` (`1k`, `2k`, `4k`), `size` (`1024x1024`), `n`, `seed`, `source_image_url`, `reference_image_urls` |
| `video_generation` | `prompt`, `duration` (seconds), `resolution` (`480p`, `720p`, `1080p`), `aspect_ratio`, `fps`, `seed`, `audio`, `first_frame_url`, `last_frame_url`, `reference_image_urls`, `reference_video_urls`, `reference_audio_urls`, `source_image_url`, `source_video_url`, `source_audio_url` |
| `text_to_speech` | `input`, `voice`, `speed`, `response_format`, `instructions`, `language`, `reference_audio_url`, `reference_text` |
| `speech_to_text` | `file`, `language`, `prompt`, `timestamp_granularities` |
| `text` | `messages`, `max_tokens`, `temperature`, `top_p`, `reasoning_effort` |

Without an `input_schema` a model is taken to have only the first field of its row (and `n`, `size` for pictures, `voice`, `speed` for speech).

A prompt may name the reference pictures as `@image1` or `@图片1`, counting from 1 in their order. That reaches you as it was written; put what your model reads in its place.

A model with an `input_schema` gets only the fields in it, and `model`: whatever else an app sends is left out. A model without one gets what the app sent, such as `response_format`; ignore what you do not know.

### Tags

Apps find a model by what it can do. RunApps reads most of it from the schema: a `first_frame_url` makes a video model `i2v`, a reference picture `reference`, a recording to copy a voice from `voice_clone`. Add in `capability_tags` what it cannot see:

| Capability | Tags |
|---|---|
| `text` | `vision`, `reasoning`. A model with `reasoning` and no schema is offered with `reasoning_effort`: `none`, `low`, `medium`, `high` |
| `image_generation` | `upscale`, `subtitle_removal` |
| `video_generation` | `video_upscale`, `video_edit`, `video_extend`, `video_depth`, `video_subtitle_removal` |
| `text_to_speech` | `music`, `separation`, `emotion`, `multi_voice`, `voice_design` |
| `speech_to_text` | `hotwords` |

## The calls

Each is a `POST` of JSON to your server, except transcription, which is a form.

### `text`: `POST /v1/chat/completions`

OpenAI's chat format.

```json
{ "model": "my-llm", "stream": true, "max_tokens": 500,
  "messages": [ { "role": "user", "content": [
    { "type": "text", "text": "What is this?" },
    { "type": "image_url", "image_url": { "url": "data:image/png;base64,iVBOR…" } } ] } ] }
```

`content` is a string or such a list. Pictures always come as `data:` URIs here.

With `"stream": true` answer `Content-Type: text/event-stream`, each piece as soon as it is there:

```
data: {"id":"1","object":"chat.completion.chunk","choices":[{"index":0,"delta":{"content":"A red"},"finish_reason":null}]}

data: {"id":"1","object":"chat.completion.chunk","choices":[{"index":0,"delta":{"content":" fox."},"finish_reason":null}]}

data: {"id":"1","object":"chat.completion.chunk","choices":[{"index":0,"delta":{},"finish_reason":"stop"}],"usage":{"prompt_tokens":12,"completion_tokens":4,"total_tokens":16}}

data: [DONE]
```

Otherwise answer it whole:

```json
{ "id": "1", "object": "chat.completion",
  "choices": [ { "index": 0, "message": { "role": "assistant", "content": "A red fox." }, "finish_reason": "stop" } ],
  "usage": { "prompt_tokens": 12, "completion_tokens": 4, "total_tokens": 16 } }
```

`usage` is shown in the statistics; leave it out when you do not know it. Thinking goes into `reasoning_content` (or `reasoning`, as Ollama and vLLM call it), next to `content`. A server that cannot stream may answer a streamed call whole.

### `image_generation`: `POST /v1/images/generations`

```json
{ "model": "qwen-image", "prompt": "A red fox in snow", "aspect_ratio": "16:9", "n": 2,
  "reference_image_urls": ["https://…/cat.png"] }
```

Answer when the pictures are done:

```json
{ "data": [ { "url": "/files/a1.png" }, { "b64_json": "iVBORw0KGgo…" } ] }
```

Each has a `url` ([Files](#files)) or `b64_json`. An app that edits pictures with the SDK's `image.edit` calls the same endpoint: RunApps puts its picture into `source_image_url`, or into `reference_image_urls` when there is no such field.

### `text_to_speech`: `POST /v1/audio/speech`

```json
{ "model": "kokoro", "input": "Good morning.", "voice": "af_heart", "speed": 1 }
```

Answer with the sound itself and its `Content-Type`, such as `audio/mpeg` or `audio/wav`. JSON works too: `{"audio_url": "/files/a1.mp3"}`. Music and sound effects are `text_to_speech` as well.

### `speech_to_text`: `POST /v1/audio/transcriptions`

A `multipart/form-data` with `file` (the recording itself, also when the app gave a link), `model`, and the fields of the schema. A list comes as `name[]`, once for each item: `timestamp_granularities[]=word`.

```json
{ "text": "Good morning. How are you?", "language": "en", "duration": 2.4,
  "segments": [ { "id": 0, "start": 0.0, "end": 0.9, "text": "Good morning." } ],
  "words": [ { "word": "Good", "start": 0.0, "end": 0.3 } ] }
```

Only `text` is required. Times are in seconds.

### `video_generation`: `POST /v1/videos/generations`

A video takes long, so this one is a job. Answer at once:

```json
{ "id": "job-17", "status": "queued" }
```

`id` is made of letters, digits and `_ . : -`. RunApps then asks `GET /v1/videos/generations/job-17` every few seconds:

```json
{ "id": "job-17", "status": "running", "progress": 40 }
{ "id": "job-17", "status": "succeeded", "progress": 100, "video_url": "/files/job-17.mp4", "duration": 5 }
{ "id": "job-17", "status": "failed", "error": "The first frame is not a picture." }
```

| Field | |
|---|---|
| `status` | `queued`, `running`, `succeeded` or `failed` |
| `progress` | 0 to 100, when you know it |
| `video_url` | The result ([Files](#files)) |
| `last_frame_url`, `duration`, `fps`, `resolution`, `seed` | Passed on when given |
| `attachments` | Files that come with the video, such as the 3D scene it was rendered from: up to 8 of `{ "name": "scene.glb", "url": "/files/job-17.glb" }` ([Files](#files)) |
| `error` | Why it failed, for who asked |

Keep a job and its file for an hour after it has ended. Answer `404` for a job you do not know, for example after a restart: RunApps then takes it for failed.

## Files

**What you get.** A media field holds an `https://` link, good for at least an hour, or a `data:` URI. `fetch()` in JavaScript and `urllib.request.urlopen()` in Python read both. Do not save or pass on the links: they are the user's files.

**What you answer.** A `url` in an answer is one of:

| | Example |
|---|---|
| A path on your server | `/files/a1.mp4`. The best choice |
| The same with its address | `http://127.0.0.1:8300/files/a1.mp4` |
| The file itself | `data:image/png;base64,iVBOR…`, for small ones |
| A public `https` link | `https://cdn.example.com/a1.mp4`, when your model runs in a cloud |

RunApps reads it at once, keeps it for a day, and gives the app a link of its own. Nobody else ever reaches your computer. Say the right `Content-Type`:

- images: `image/png`, `image/jpeg`, `image/webp`, `image/gif`, `image/avif`
- videos: `video/mp4`, `video/webm`, `video/quicktime`
- sounds: `audio/mpeg`, `audio/wav`, `audio/ogg`, `audio/opus`, `audio/aac`, `audio/flac`, `audio/mp4`

An attachment is known by the ending of its `name`, whatever its `Content-Type`:

- 3D: `.glb`, `.blend`, `.fbx`, `.usdz`, `.obj`, `.ply`, `.stl`, `.bvh`
- data: `.json`, `.csv`, `.txt`, `.srt`, `.vtt`, `.npz`, `.zip`
- media: `.png`, `.jpg`, `.webp`, `.gif`, `.exr`, `.mp4`, `.webm`, `.mov`, `.mp3`, `.wav`, `.flac`, `.ogg`, `.m4a`

Each needs a name of its own. The app gets `name`, `url`, `type` and `size`, and its link is always a download. An attachment that cannot be read is left out; the video still counts as made.

Send a `Content-Length` with a large file: the Connector then uploads it straight to RunApps' storage. Write an MP4 with its index in front (`ffmpeg -movflags +faststart`), so that it plays while it loads.

## Errors

Answer with a status of 400 or more and

```json
{ "error": { "message": "The picture is larger than 20 MB." } }
```

| Status | When |
|---|---|
| `400` | The request cannot be done as asked |
| `404` | No such model or job |
| `429` | Too much to do right now |
| `500` | The model failed |

The message is shown to whoever asked, who may be another user: no paths, keys or stack traces in it. In a stream that has begun, send `data: {"error": {"message": "…"}}` and then `data: [DONE]`.

## Limits

| | |
|---|---|
| Time to answer a call | 20 minutes; a stream may go on as long as something comes |
| A video job | 24 hours |
| An answer, with the files inside it | 64 MB |
| A file behind a `url` | 1 GB |
| A recording sent to `speech_to_text` | 64 MB |
| Requests at a time | Set by the owner on RunApps, 2 at first |

Video jobs do not count as requests once they are accepted. Queue them, and say `queued` until their turn comes.

When whoever asked goes away, the connection closes. Stop the model then.

## Safety

- **Listen on `127.0.0.1` only.** The Connector reaches you there; nobody else should.
- **Refuse requests that have an `Origin` header.** They come from a web page in the computer's browser. RunApps never sends one. Do not add CORS headers.
- **Treat every field as written by a stranger.** An app passes on text and files from anywhere. Never put a field into a shell command, a path or a program's options unchecked. Open only `https:` and `data:` links, never `file:`.
- **A key is optional.** If other programs or people use the computer, ask for `Authorization: Bearer <key>` on every request, the declaration included. The owner enters the key on RunApps, where it is kept encrypted.
- RunApps does not tell you who is asking.

## Existing servers

When there is no `/.well-known/runapps.json`, RunApps reads `GET /v1/models`. An entry with a `capability` counts as a model of the declaration; every other one is a chat model with its `id` and, where given, `max_model_len`. So an LLM gateway that speaks OpenAI's API works as it is.

A server you cannot change gets a bridge in front of it: [`node/comfyui.mjs`](node/comfyui.mjs) does that for ComfyUI.

## Checklist

For a person or an AI assistant that writes a bridge:

1. Take `server.mjs` or `server.py` as it is. Write only the function that runs the model.
2. Copy the example nearest to your model and describe what it really takes: real bounds, real choices, a `default` for every field that can be left out.
3. Keep the model loaded between requests, and run one request at a time unless it can do more.
4. Use the field names [above](#parameters).
5. Raise `BadRequest` with a sentence a person understands for input you cannot use.
6. Listen on a port from 8300 to 8309 that is free, so that RunApps finds it.
7. Run `node check.mjs http://127.0.0.1:<port>` until it says `All good`, then look at one real result yourself.
