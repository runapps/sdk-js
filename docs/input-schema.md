# Model input schema (`input_schema`)

Every model in `GET /v1/models` describes the request fields it takes as a **JSON Schema (draft 2020-12)** document in `input_schema`. It replaces the custom `options.inputs` / `options.constraints` / `options.catalog`, which stay in the output, generated from the same source, until they are retired (see [Timeline](#10-timeline)).

Status: **draft 2, 2026-12-03.** Questions and corrections: open an issue on this repository.

Contents: [1 Where it is](#1-where-it-is) · [2 Conventions](#2-conventions) · [3 Standard keywords](#3-standard-keywords) · [4 Extensions](#4-extensions-x-) · [5 Cross-field rules](#5-cross-field-rules) · [6 Placing media files](#6-placing-media-files) · [7 Validation](#7-validation) · [8 Old → new](#8-old--new) · [9 Other `options` keys](#9-other-options-keys) · [10 Timeline](#10-timeline) · [11 Examples](#11-examples)

## 1. Where it is

```jsonc
// GET https://www.runapps.ai/v1/models  (no key needed)
{ "data": [ {
    "id": "Seedance 2.0",
    "capability": "video_generation",
    "capability_tags": ["t2v", "i2v", "first_last_frame", "reference", ...],
    "input_schema": { "$schema": "https://json-schema.org/draft/2020-12/schema", "type": "object", "properties": { ... }, ... },
    "options": { "inputs": { ... }, "constraints": [ ... ] }   // legacy, until retired
} ] }
```

The schema describes the JSON body of the model's endpoint (`/v1/videos/generations`, `/v1/images/generations`, `/v1/audio/speech`, `/v1/chat/completions`, …), except `model` itself.

## 2. Conventions

- **Dialect.** Every schema declares `"$schema": "https://json-schema.org/draft/2020-12/schema"` and `"type": "object"`. Any 2020-12 validator can check a body against it; the `x-` keywords are annotations a standard validator ignores (section 4 says which ones a full check adds).
- **Open schema.** There is no `additionalProperties: false`. A key the schema doesn't list is not checked; don't rely on it doing anything.
- **Forbidden field = `false`.** `"properties": { "seed": false }` means the model refuses `seed`.
- **Empty = absent.** `""`, `[]`, `{}` and `null` count as not given. Drop them from the body before validating (the gateway does the same). `0` and `false` are values.
- **`default`** is the value the model uses when the field is left out. Validators don't fill it in, and clients needn't send it.
- **`title` / `description`** are the field's label and help text for a form.
- **Media values are URLs.** `format: "uri"` takes `https://` links and `data:` URIs (`data:image/png;base64,...`); models tagged `persona_asset` also take `asset://` ids in image fields. `format: "binary"` is a multipart file upload (the `file` of speech-to-text).
- **Chat models** take `messages` (`type: array`, `items: {type: object}`, `minItems: 1`) in the OpenAI chat format, which the schema doesn't spell out, plus fields such as `max_tokens`, `temperature`, `top_p`, `reasoning_effort`.
- **Rules carry their message.** Each entry in the root `allOf` is one cross-field rule with a `description` written as the error to show, e.g. `"last_frame_url needs first_frame_url"`.
- **Key order means nothing.** Display order is `x-ui.order` within `x-ui.group`.

## 3. Standard keywords

What the schemas use, and so what a validator must support (the SDK's built-in validator does exactly this set):

| Where | Keywords |
|---|---|
| Any property | `type` (`string`, `integer`, `number`, `boolean`, `array`, `object`), `enum`, `const`, `default`, `examples`, `title`, `description` |
| Numbers | `minimum`, `maximum`, `exclusiveMinimum`, `exclusiveMaximum` |
| Strings | `minLength`, `maxLength`, `pattern`, `format` (`uri`, `binary`) |
| Arrays | `items`, `minItems`, `maxItems` |
| Objects | `properties` (a property may be `false`), `required` |
| Rules (root `allOf` entries) | `anyOf`, `not`, `dependentRequired`, `dependentSchemas`, `if` / `then` / `else`, `allOf`, `oneOf` |
| Metadata | `$schema`, `$comment` |

Schemas don't use `$ref`, `$defs`, `patternProperties` or `additionalProperties`. If one ever does, a client without support should skip that rule rather than reject the request.

## 4. Extensions (`x-`)

### Root

| Keyword | Value | Meaning |
|---|---|---|
| `x-modes` | `{ "name": "mode", "title": "Animation mode", "default": "reference", "options": [ { "name": "keyframe", "title": "Keyframe", "properties": ["first_frame_url", "last_frame_url"] }, ... ] }` | The model has alternative ways of being driven, and a request uses the inputs of **at most one** option. A form shows a tab strip (title `title`, tabs `options[].title`, starting on `default`, else the first option) and only that option's fields, plus every field in no option. `name` is the selector's name in a form: it is **not** a request field, so don't send it. The standard form of the rule is generated into `allOf` with `"$comment": "generated from x-modes"`, so a plain validator enforces it too; readers needn't parse that entry, and writers don't write it. |
| `x-items-total` | `[ { "properties": ["reference_image_urls", "reference_video_urls"], "min": 1, "max": 5 } ]` | The number of items across these array properties together is at least `min` and at most `max` (either may be absent). Standard JSON Schema can't count across properties; a full check adds this. |
| `x-pixel-bounds` | `[ { "property": "size", "min": 262144, "max": 16777216 } ]` | A `WxH` string property whose width × height must lie between `min` and `max` pixels (no model uses it today). |
| `x-catalog` | `{ "voices": [ { "id": "...", "name": "...", "gender": "...", "preview_url": "..." } ], "emotions": ["happy", ...] }` | Rich choices an `enum` can't carry: the voices a TTS / realtime model offers (the value goes in `voice`), and emotions. |

### Property

| Keyword | Value | Meaning |
|---|---|---|
| `x-media` | `"image"` \| `"video"` \| `"audio"` | The field takes a media file (as URL). Set on **every** media field and only on those. |
| `x-role` | `"first_frame"` \| `"last_frame"` \| `"source"` \| `"motion"` \| `"reference"` | What the model does with it. `first_frame` / `last_frame`: the video starts / ends on this image. `source`: the media the model works on (the video to edit, upscale or clean, the song to extend, the audio that drives the video). `motion`: a clip whose movement is copied. `reference`: subjects, style or voice to keep (usually an array). Set on video and image generation models, and wherever else it says something. The role states the meaning and doesn't follow from the field's name (Grok's `source_image_url` is a `first_frame`): never infer it from names. |
| `x-accept` | `["audio/mpeg"]` | MIME types taken, when narrower than the usual ones for `x-media` (absent: the common formats of that media). |
| `x-limits` | `{ "min_seconds": 2, "max_seconds": 20, "total_max_seconds": 15, "max_bytes": 2147483648 }` | Bounds on the files: `min_seconds` / `max_seconds` per clip, `total_max_seconds` for all clips of an array together, `max_bytes` per file. All keys optional. The gateway doesn't download files to check these; a client that knows a file's length checks them before sending. |
| `x-cite` | `{ "template": "<IMAGE_{n}>", "base": 0 }` | The model's own syntax for naming the items of this (array) field in a prompt: item *i* (0-based in the array) is written `template` with `{n}` replaced by *i* + `base`. Wan's `{ "template": "Image {n}", "base": 1 }` makes the second reference image `Image 2`. A client doesn't have to use it: a prompt written with `@图片N` / `@imageN` is rewritten into it by the gateway (section 6, "Citing references in the prompt"). Absent: the model takes `@图片N` as written (Seedance) or has no positional citation. |
| `x-ui` | object | Display hints for a form, ignored by validation. Keys below. |
| `x-type` | string | A field type with no JSON Schema equivalent, kept as is (none today). |

`x-ui` keys:

| Key | Meaning |
|---|---|
| `group` | Section: `main`, `output` or `advanced`. |
| `order` | Sort key within the group; lower first. |
| `widget` | `textarea`, `slider`, `radio`, `segmented` (pill row), `tile` (shape tiles, for `aspect_ratio`), `tabs` (a field whose value switches other fields, see `show_when`), `voice_picker`, `code`, `card_group` (an object or array of objects as cards), `audio` (upload, link or record), `boxes` (regions drawn on the frame, below). Unknown widgets fall back to the type's default control. |
| `show_when` | `{ "field": "task", "equals": "extend" }` or `{ "field": "task", "in": ["generate", "cover"] }`: show this field only while the other field (or its `default`, when unset) has that value. Visual only; requirements are rules in `allOf`. |
| `enum_labels` | Labels for the `enum` values: a map, `{ "m": "Male", "f": "Female" }`, or a list in `enum` order. |
| `card_label` | Title of each card of a `card_group`; `{{i}}` is the card's number. |
| `max_boxes` | For `widget: "boxes"`: the most boxes the value may hold. |

A `boxes` field is a string of regions as fractions of the frame, `"ymin,ymax,xmin,xmax"` (top, bottom, left, right, each 0–1), several joined by `;`. An `enum` / `examples` value such as `"auto"` is a keyword the field also takes.

## 5. Cross-field rules

The root `allOf` holds every rule that involves more than one field. The shapes used:

| Rule | Shape | Example `description` |
|---|---|---|
| Give at least one of A, B | `{ "anyOf": [ {"required": ["A"]}, {"required": ["B"]} ] }` | `Give at least one of prompt, first_frame_url` |
| A needs B (and C) | `{ "dependentRequired": { "A": ["B", "C"] } }` | `last_frame_url needs first_frame_url` |
| A needs one of B, C | `{ "dependentSchemas": { "A": { "anyOf": [ {"required": ["B"]}, {"required": ["C"]} ] } } }` | `reference_audio_urls needs at least one of reference_image_urls, reference_video_urls` |
| At most one of A, B | `{ "not": { "required": ["A", "B"] } }`; three or more: `{ "not": { "anyOf": [ {"required": ["A","B"]}, {"required": ["A","C"]}, {"required": ["B","C"]} ] } }` | `Use at most one of voice, reference_audio_url` |
| One mode at a time | generated from `x-modes`: `{ "$comment": "generated from x-modes", "anyOf": [ { "properties": { <every other option's fields>: false } }, ... ] }` | `Use one option's inputs at a time: keyframe (...) or reference (...)` |
| Conditional | `{ "if": { "properties": { "task": { "const": "extend" } }, "required": ["task"] }, "then": { "required": ["continue_at"] } }` | `extend needs reference_audio_url and continue_at` |

Rules the gateway generates from its constraints use only these shapes, so a client may recognise them and word its own message. The SDK does the recognising: each broken rule `validateRequest` reports, and each rule `describeRules(model)` lists, carries `kind` (`any_of`, `requires_all`, `requires_any`, `not_together`, `one_mode`, `total_min`, `total_max`, or `other`) with `fields`, `when`, `modes`, `min` / `max`. Any other standard rule (a hand-written `if` / `then`, for one) may appear too: a validator that supports section 3 handles it, and its `description` is the message to show.

## 6. Placing media files

For a client that takes "some images, videos and audio" and must put them in the right fields (what `mediaSlots`, `inputModes`, `pickMode` and `placeMedia` in the SDK do; `placedFields` turns the result into request fields):

1. **Slots.** Every property with `x-media` is a slot: `{ property, media, role, accept, max, limits, cite }`, where `max` is `maxItems` for an array (unbounded when absent) and 1 otherwise. Its place is `x-ui.order`.
2. **Modes.** With `x-modes`, each option is a mode holding its own slots plus every slot in no option. Without `x-modes` there is one mode with every slot.
3. **Which mode.** The one the user chose. With no choice: `x-modes.default`, else the first option. If the media at hand doesn't fit that mode (step 4 leaves something over), use the first option it fits. Grok: one picture fits its default, the first frame; several go to the reference option.
4. **Filling.** Each media kind separately, items in the order the user gave them:
   - single-value slots first, by role `source` → `motion` → `first_frame` → `last_frame` (same role: by `x-ui.order`), one item each;
   - then the arrays, same ordering, each up to its `max`, and the arrays named by an `x-items-total` up to its `max` together;
   - **exception:** when the mode has a `reference` array of the same media, its `first_frame` / `last_frame` slots of that media aren't filled automatically, only when the user puts an item there explicitly. Aliyun Wan R2V's pictures therefore all go to `reference_image_urls`; Seedance's keyframe option, LTX and Hailuo 2.3 have no such array and fill their frames.
5. **Left over.** An item that fits no slot is an error to report, never dropped silently.
6. **Rules.** Check the result against the schema (e.g. `last_frame_url needs first_frame_url`, a reference audio needing a reference image or video).
7. **Prompt.** Name the items of a reference array as `@图片N` / `@视频N` / `@音频N` (or `@imageN` / `@videoN` / `@audioN`), N from 1 in array order, on every model: see "Citing references in the prompt" below.

Every model with reference and keyframe options names `reference` as `x-modes.default`, so with no choice a client starts on the references; Grok has no default, and its first option, the first frame, is meant.

### Citing references in the prompt

A prompt names the references sent with it one way on every model:

| Write | Means |
|---|---|
| `@图片N` or `@imageN` | the N-th item of the model's reference image array (`reference_image_urls`) |
| `@视频N` or `@videoN` | the N-th item of its reference video array |
| `@音频N` or `@audioN` | the N-th item of its reference audio array |

N counts from 1, in the order the array is sent. Latin letters in any case; `_` may stand before the number (`@Image_2`).

This is Seedance's own writing and reaches Seedance as written. Where a model reads another syntax, its array declares it (`x-cite`), and the gateway rewrites each citation into it before the upstream call:

| Sent | Grok Imagine Video (`<IMAGE_{n}>`, base 0) | Wan 3.0 (`Image {n}`, base 1) | Seedance |
|---|---|---|---|
| `让 @图片2 走进 @图片1 的房间` | `让 <IMAGE_1> 走进 <IMAGE_0> 的房间` | `让 Image 2 走进 Image 1 的房间` | unchanged |

So a prompt written once runs on any model, and a client needs no table of syntaxes. What a client must hold to:

- **N is the place in the array**, not among everything the user attached. An image placed in a single slot (`first_frame_url`, `source_image_url`) has no number.
- A citation is rewritten only when the array declares an `x-cite` **and** the request carries at least N items in it. Otherwise it is left as written: a number past what was sent, a model that declares nothing.
- A model's own syntax typed by hand (`<IMAGE_0>`, `Image 1`) is never touched. `citation(slot, i)` in the SDK still gives that syntax, for a client that wants to show or write it; both ways may be mixed in one prompt.
- Every digit after the name belongs to the number: `@图片12` is item 12. Keep a citation clear of a digit that follows it (`@图片1 2秒后`).
- A syntax in plain words is kept clear of a letter or digit beside it (`@image1walks` → `Image 1 walks`).

Video generation (`/v1/videos/generations`) does this since 2026-12-04; a client that converts by itself keeps working.

## 7. Validation

**Client side.** Validate the body (empties dropped, section 2) against `input_schema`, then add `x-items-total`, `x-pixel-bounds` and, when the file lengths are known, `x-limits`. Show every problem at once. The SDK's `validateRequest(model, body)` does all of this; it also takes an `input_schema` object, or any part of one (`{ allOf: [rule] }` checks a single rule): any object without the legacy keys `inputs`, `constraints` and `catalog` is read as JSON Schema.

**Server side**, in two phases:

1. **Log-only** (from the gateway release that adds `input_schema`): requests are checked and failures logged, but nothing is refused for the schema; requests fail where they fail today (the model's own checks).
2. **Enforced** (from a date announced at least 14 days ahead): a body that fails gets HTTP 400 before any upstream call or charge.

The server checks section 3 plus `x-items-total` and `x-pixel-bounds`, not `x-limits` or `x-accept`. Unlisted keys are never refused. The 400:

```json
{
  "error": {
    "type": "invalid_request_error",
    "code": "invalid_input",
    "param": "last_frame_url",
    "message": "last_frame_url needs first_frame_url",
    "details": [
      { "field": "last_frame_url", "rule": "dependentRequired", "reason": "last_frame_url needs first_frame_url" },
      { "field": "duration", "rule": "maximum", "reason": "must be at most 15" }
    ]
  }
}
```

`details` lists every problem. `field` is the property (for a rule, its first field; empty for a rule on no single field), `rule` the keyword that failed (`type`, `enum`, `const`, `minimum`, `maximum`, `exclusiveMinimum`, `exclusiveMaximum`, `minLength`, `maxLength`, `pattern`, `format`, `minItems`, `maxItems`, `required`, `false` for a forbidden field, `anyOf`, `not`, `dependentRequired`, `dependentSchemas`, `if`, `x-modes`, `x-items-total`, `x-pixel-bounds`), and `reason` the readable text: the rule's `description` for root rules, a short sentence otherwise. `message` and `param` repeat the first problem for clients that read only those.

## 8. Old → new

Field types:

| `options.inputs.<f>.type` | `input_schema.properties.<f>` |
|---|---|
| `string` | `{ "type": "string" }` |
| `int` | `{ "type": "integer" }` |
| `float` | `{ "type": "number" }` |
| `bool` | `{ "type": "boolean" }` |
| `url` | `{ "type": "string", "format": "uri" }` |
| `url[]` | `{ "type": "array", "items": { "type": "string", "format": "uri" } }` |
| `string[]` | `{ "type": "array", "items": { "type": "string" } }` |
| `file` | `{ "type": "string", "format": "binary" }` |
| nested `fields` | `{ "type": "object", "properties": ..., "required": ... }` |
| nested `fields` + `repeatable` | `{ "type": "array", "items": { "type": "object", ... } }` |
| chat models' `prompt` | `messages`: `{ "type": "array", "items": { "type": "object" }, "minItems": 1 }` |

Field properties:

| Old | New |
|---|---|
| `presence: "required"` | name listed in the root (or parent object's) `required` |
| `presence: "optional"` | nothing |
| `presence: "forbidden"` | the property is `false` |
| `min` / `max` | `minimum` / `maximum` |
| `max_items` / `min_items` on arrays | `maxItems` / `minItems` |
| `max_items` on a `boxes` string | `x-ui.max_boxes` |
| `default`, `enum`, `examples` | same |
| `label` | `title` |
| `help` | `description` |
| `widget` | `x-ui.widget` |
| `ui.group`, `ui.order`, `ui.show_when`, `ui.enum_labels`, `ui.card_label` | `x-ui.*`, same keys |
| `media` / `role` / `accept` | `x-media` / `x-role` / `x-accept` |
| (new) | `x-limits`, `x-cite`, and any keyword of section 3 (`maxLength`, `pattern`, `const`, …) |

Constraints:

| `options.constraints[]` | `input_schema` |
|---|---|
| `any_of_required {fields}` | `allOf` entry `{ "anyOf": [ {"required": [f]}, ... ] }` |
| `requires_all {when, then}` | `allOf` entry `{ "dependentRequired": { when: then } }` |
| `requires_any {when, then}` | `allOf` entry `{ "dependentSchemas": { when: { "anyOf": [ {"required": [t]}, ... ] } } }` |
| `mutually_exclusive {fields}` | `allOf` entry `{ "not": { "required": [a, b] } }` (pairs under `anyOf` for 3+) |
| `group_mutex {name, label, default, groups}` | root `x-modes {name, title, default, options[{name, title, properties}]}` + the generated `allOf` entry |
| `items_total {fields, min, max}` | root `x-items-total [{properties, min, max}]` |
| `pixel_bounds {fields, min, max}` | root `x-pixel-bounds [{property, min, max}]` |
| (new) | any standard rule, e.g. `if` / `then` (Suno's per-task requirements) |

Top level:

| Old | New |
|---|---|
| `options.version` | dropped; `$schema` names the format |
| `options.inputs` | `properties` + `required` |
| `options.constraints` | `allOf`, `x-modes`, `x-items-total`, `x-pixel-bounds` |
| `options.catalog.voices` / `.emotions` | `x-catalog.voices` / `.emotions` |

## 9. Other `options` keys

- **`options.routing`** is internal to the gateway and was never public. Nothing changes.
- **`supports_first_frame`, `supports_last_frame`, `supports_reference_images`, `supports_audio`, `supports_voice_clone`, `voices`, `supported_emotions`, `default_voice`** haven't been in the public output since the structured options. Read `capability_tags` (`i2v`, `first_last_frame`, `reference`, `audio_track`, `voice_clone`, `voice_catalog`, `emotion`, …) or the schema: a property with `x-role: "first_frame"` / `"last_frame"` / `"reference"`, `properties.audio`, `x-catalog.voices`, `properties.voice.default`, `properties.emotion.enum`.
- **Thinking levels:** `properties.reasoning_effort.enum` and `.default`.
- **Prompt examples:** `properties.<field>.examples`.
- **`score`** stays a top-level field of the model.
- **`capability_tags`** stay, derived from the same schema.

## 10. Timeline

| When (target) | What |
|---|---|
| 2026-12-03 | This spec, draft 1. |
| Gateway release, early December 2026 | `/v1/models` gains `input_schema`; `options` stays, generated from the same source, so both always agree. Server validation log-only. |
| SDK 0.23 | `Model.input_schema`; `validateRequest` checks against it (section 7); `mediaSlots`, `inputModes`, `pickMode`, `placeMedia`, `placedFields`, `citation`; `getOptionsSchema` and the `options` types deprecated. |
| From 2027-01-15, announced at least 14 days ahead | Server validation enforced. |
| No earlier than 2027-03-01, announced at least 30 days ahead, once the known apps reading `options.inputs` / `options.constraints` have moved | `options.inputs`, `options.constraints` and `options.catalog` leave `/v1/models`; the SDK's deprecated `options` API goes in the next major version. |

## 11. Examples

The full `input_schema` of six models, as `/v1/models` will publish them.

### 11.1 Seedance 2.0

`x-modes` (keyframe or reference, starting on reference), `requires_all` and `requires_any` rules, `maxItems` per reference array, and `x-limits.total_max_seconds` on the reference videos. No `x-cite`: `@图片N` / `@视频N` / `@音频N` is its own writing.

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "allOf": [
    {
      "$comment": "generated from x-modes",
      "anyOf": [
        {
          "properties": {
            "reference_audio_urls": false,
            "reference_image_urls": false,
            "reference_video_urls": false
          }
        },
        {
          "properties": {
            "first_frame_url": false,
            "last_frame_url": false
          }
        }
      ],
      "description": "Use one option's inputs at a time: keyframe (first_frame_url, last_frame_url) or reference (reference_image_urls, reference_video_urls, reference_audio_urls)"
    },
    {
      "dependentRequired": {
        "last_frame_url": [
          "first_frame_url"
        ]
      },
      "description": "last_frame_url needs first_frame_url"
    },
    {
      "dependentSchemas": {
        "reference_audio_urls": {
          "anyOf": [
            {
              "required": [
                "reference_image_urls"
              ]
            },
            {
              "required": [
                "reference_video_urls"
              ]
            }
          ]
        }
      },
      "description": "reference_audio_urls needs at least one of reference_image_urls, reference_video_urls"
    }
  ],
  "properties": {
    "aspect_ratio": {
      "default": "16:9",
      "description": "Aspect ratio. Renders as tile-grid in playground (each tile shows the shape). Defaults to 16:9, or adaptive with a first frame.",
      "enum": [
        "adaptive",
        "16:9",
        "9:16",
        "1:1",
        "4:3",
        "3:4",
        "21:9"
      ],
      "title": "Aspect Ratio",
      "type": "string",
      "x-ui": {
        "group": "output",
        "order": 10,
        "widget": "tile"
      }
    },
    "audio": {
      "default": false,
      "description": "Include a generated audio track.",
      "title": "Generate Audio",
      "type": "boolean",
      "x-ui": {
        "group": "output",
        "order": 40
      }
    },
    "callback_url": {
      "description": "Webhook the upstream POSTs to on status changes.",
      "format": "uri",
      "title": "Callback URL",
      "type": "string",
      "x-ui": {
        "group": "advanced",
        "order": 70
      }
    },
    "duration": {
      "default": 5,
      "description": "Output length in seconds.",
      "maximum": 15,
      "minimum": 4,
      "title": "Duration (s)",
      "type": "integer",
      "x-ui": {
        "group": "output",
        "order": 30
      }
    },
    "first_frame_url": {
      "description": "Start keyframe. Mutually exclusive with reference inputs.",
      "format": "uri",
      "title": "First Frame",
      "type": "string",
      "x-media": "image",
      "x-role": "first_frame",
      "x-ui": {
        "group": "main",
        "order": 50
      }
    },
    "last_frame_url": {
      "description": "End keyframe. Pairs with First Frame for keyframed generation.",
      "format": "uri",
      "title": "Last Frame",
      "type": "string",
      "x-media": "image",
      "x-role": "last_frame",
      "x-ui": {
        "group": "main",
        "order": 60
      }
    },
    "prompt": {
      "description": "Describe the scene to generate.",
      "title": "Prompt",
      "type": "string",
      "x-ui": {
        "group": "main",
        "order": 10,
        "widget": "textarea"
      }
    },
    "reference_audio_urls": {
      "description": "Reference clips for soundtrack emulation.",
      "items": {
        "format": "uri",
        "type": "string"
      },
      "maxItems": 3,
      "title": "Reference Audios",
      "type": "array",
      "x-media": "audio",
      "x-role": "reference",
      "x-ui": {
        "group": "main",
        "order": 90
      }
    },
    "reference_image_urls": {
      "description": "Reference stills for character / style guidance.",
      "items": {
        "format": "uri",
        "type": "string"
      },
      "maxItems": 9,
      "title": "Reference Images",
      "type": "array",
      "x-media": "image",
      "x-role": "reference",
      "x-ui": {
        "group": "main",
        "order": 70
      }
    },
    "reference_video_urls": {
      "description": "Reference clips for motion / cinematography emulation.",
      "items": {
        "format": "uri",
        "type": "string"
      },
      "maxItems": 3,
      "title": "Reference Videos",
      "type": "array",
      "x-limits": {
        "total_max_seconds": 15
      },
      "x-media": "video",
      "x-role": "reference",
      "x-ui": {
        "group": "main",
        "order": 80
      }
    },
    "resolution": {
      "default": "720p",
      "description": "Output resolution. 4k comes out as 10-bit H.265, which some players can't decode. Default 720p; 1080p costs about 2.5× as much per second.",
      "enum": [
        "480p",
        "720p",
        "1080p",
        "4k"
      ],
      "title": "Resolution",
      "type": "string",
      "x-ui": {
        "group": "output",
        "order": 20,
        "widget": "segmented"
      }
    },
    "return_last_frame": {
      "description": "Include a separate URL for the final frame as a still image.",
      "title": "Return Last Frame",
      "type": "boolean",
      "x-ui": {
        "group": "advanced",
        "order": 30
      }
    },
    "watermark": {
      "description": "Show provider watermark on output.",
      "title": "Watermark",
      "type": "boolean",
      "x-ui": {
        "group": "advanced",
        "order": 10
      }
    }
  },
  "type": "object",
  "x-modes": {
    "default": "reference",
    "name": "mode",
    "options": [
      {
        "name": "keyframe",
        "properties": [
          "first_frame_url",
          "last_frame_url"
        ],
        "title": "Keyframe"
      },
      {
        "name": "reference",
        "properties": [
          "reference_image_urls",
          "reference_video_urls",
          "reference_audio_urls"
        ],
        "title": "Reference"
      }
    ],
    "title": "Animation mode"
  }
}
```

### 11.2 Aliyun Wan R2V

An unconditional "at least one of" rule, `x-items-total` (1–5 images and videos together), per-clip `x-limits` on videos and audio.

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "allOf": [
    {
      "anyOf": [
        {
          "required": [
            "reference_image_urls"
          ]
        },
        {
          "required": [
            "reference_video_urls"
          ]
        }
      ],
      "description": "Give at least one of reference_image_urls, reference_video_urls"
    }
  ],
  "properties": {
    "aspect_ratio": {
      "default": "16:9",
      "description": "Aspect ratio. Renders as tile-grid in playground (each tile shows the shape).",
      "enum": [
        "16:9",
        "9:16",
        "1:1",
        "4:3",
        "3:4"
      ],
      "title": "Aspect Ratio",
      "type": "string",
      "x-ui": {
        "group": "output",
        "order": 10,
        "widget": "tile"
      }
    },
    "duration": {
      "default": 10,
      "description": "Output length in seconds: 2–10 with a reference video, otherwise 2–15.",
      "maximum": 15,
      "minimum": 2,
      "title": "Duration (s)",
      "type": "integer",
      "x-ui": {
        "group": "output",
        "order": 30
      }
    },
    "first_frame_url": {
      "description": "Opening frame. Needs at least one reference too; its shape overrides Aspect Ratio.",
      "format": "uri",
      "title": "First Frame",
      "type": "string",
      "x-media": "image",
      "x-role": "first_frame",
      "x-ui": {
        "group": "main",
        "order": 50
      }
    },
    "prompt": {
      "description": "Describe the scene to generate.",
      "title": "Prompt",
      "type": "string",
      "x-ui": {
        "group": "main",
        "order": 10,
        "widget": "textarea"
      }
    },
    "reference_audio_urls": {
      "description": "Voice for each reference (timbre only), videos first, then images. wav/mp3, 1–10 s.",
      "items": {
        "format": "uri",
        "type": "string"
      },
      "maxItems": 5,
      "title": "Reference Audios",
      "type": "array",
      "x-limits": {
        "min_seconds": 1,
        "max_seconds": 10
      },
      "x-media": "audio",
      "x-role": "reference",
      "x-ui": {
        "group": "main",
        "order": 90
      }
    },
    "reference_image_urls": {
      "description": "Characters or objects to keep. 1–5 images and videos in total.",
      "items": {
        "format": "uri",
        "type": "string"
      },
      "maxItems": 5,
      "title": "Reference Images",
      "type": "array",
      "x-cite": {
        "template": "Image {n}",
        "base": 1
      },
      "x-media": "image",
      "x-role": "reference",
      "x-ui": {
        "group": "main",
        "order": 70
      }
    },
    "reference_video_urls": {
      "description": "Characters to keep. 1–5 images and videos in total. Up to 5 s of input video is billed.",
      "items": {
        "format": "uri",
        "type": "string"
      },
      "maxItems": 5,
      "title": "Reference Videos",
      "type": "array",
      "x-cite": {
        "template": "Video {n}",
        "base": 1
      },
      "x-limits": {
        "min_seconds": 1,
        "max_seconds": 30
      },
      "x-media": "video",
      "x-role": "reference",
      "x-ui": {
        "group": "main",
        "order": 80
      }
    },
    "resolution": {
      "default": "720p",
      "description": "Output resolution. Upstream uppercases. Default 720p; 1080P costs about 1.5–1.7× as much per second.",
      "enum": [
        "720p",
        "1080p"
      ],
      "title": "Resolution",
      "type": "string",
      "x-ui": {
        "group": "output",
        "order": 20,
        "widget": "segmented"
      }
    },
    "seed": {
      "default": 0,
      "description": "RNG seed for reproducible output. 0 = random.",
      "title": "Seed",
      "type": "integer",
      "x-ui": {
        "group": "advanced",
        "order": 50
      }
    },
    "watermark": {
      "description": "Show provider watermark on output.",
      "title": "Watermark",
      "type": "boolean",
      "x-ui": {
        "group": "advanced",
        "order": 10
      }
    }
  },
  "required": [
    "prompt"
  ],
  "type": "object",
  "x-items-total": [
    {
      "max": 5,
      "properties": [
        "reference_image_urls",
        "reference_video_urls"
      ]
    }
  ]
}
```

### 11.3 Grok Imagine Video

`x-modes` with a single first frame against reference images, and `x-cite` with 0-based `<IMAGE_n>` tokens.

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "allOf": [
    {
      "$comment": "generated from x-modes",
      "anyOf": [
        {
          "properties": {
            "reference_image_urls": false
          }
        },
        {
          "properties": {
            "source_image_url": false
          }
        }
      ],
      "description": "Use one option's inputs at a time: keyframe (source_image_url) or reference (reference_image_urls)"
    }
  ],
  "properties": {
    "aspect_ratio": {
      "default": "16:9",
      "description": "Output framing.",
      "enum": [
        "1:1",
        "16:9",
        "9:16",
        "4:3",
        "3:4",
        "3:2",
        "2:3"
      ],
      "title": "Aspect Ratio",
      "type": "string",
      "x-ui": {
        "group": "output",
        "order": 20,
        "widget": "tile"
      }
    },
    "duration": {
      "default": 8,
      "description": "Output video length in seconds (at most 10 with reference images).",
      "maximum": 15,
      "minimum": 1,
      "title": "Duration (s)",
      "type": "integer",
      "x-ui": {
        "group": "output",
        "order": 10
      }
    },
    "prompt": {
      "description": "Describe the video. For text-to-video this is required; for image-to-video it's optional (used as motion / style cue); for reference-to-video required and may reference inputs via <IMAGE_0>, <IMAGE_1>, … tokens.",
      "title": "Prompt",
      "type": "string",
      "x-ui": {
        "group": "main",
        "order": 10,
        "widget": "textarea"
      }
    },
    "reference_image_urls": {
      "description": "Up to 7 reference images for reference-to-video (R2V), which allows at most 10 s. Refer to them in the prompt as <IMAGE_0>, <IMAGE_1>, … in the order given.",
      "items": {
        "format": "uri",
        "type": "string"
      },
      "maxItems": 7,
      "title": "Reference Images (R2V)",
      "type": "array",
      "x-cite": {
        "template": "<IMAGE_{n}>",
        "base": 0
      },
      "x-media": "image",
      "x-role": "reference",
      "x-ui": {
        "group": "main",
        "order": 30
      }
    },
    "resolution": {
      "default": "720p",
      "description": "Output resolution tier. Renders as segmented pills in the playground.",
      "enum": [
        "480p",
        "720p"
      ],
      "title": "Resolution",
      "type": "string",
      "x-ui": {
        "group": "output",
        "order": 30,
        "widget": "segmented"
      }
    },
    "source_image_url": {
      "description": "Single image to animate. Public URL or data:image/...;base64 URI. When set the upstream routes to image-to-video.",
      "format": "uri",
      "title": "Source Image (I2V)",
      "type": "string",
      "x-media": "image",
      "x-role": "first_frame",
      "x-ui": {
        "group": "main",
        "order": 20
      }
    },
    "user": {
      "title": "User Tag",
      "type": "string",
      "x-ui": {
        "group": "advanced",
        "order": 90
      }
    }
  },
  "type": "object",
  "x-modes": {
    "name": "mode",
    "options": [
      {
        "name": "keyframe",
        "properties": [
          "source_image_url"
        ],
        "title": "First frame"
      },
      {
        "name": "reference",
        "properties": [
          "reference_image_urls"
        ],
        "title": "Reference"
      }
    ],
    "title": "Animation mode"
  }
}
```

### 11.4 LTX 2.5 Fast Audio-to-Video

A required `source` audio limited to MP3 (`x-accept`) of 2–20 s, an "at least one of" rule and a `requires_all` rule.

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "allOf": [
    {
      "anyOf": [
        {
          "required": [
            "prompt"
          ]
        },
        {
          "required": [
            "first_frame_url"
          ]
        }
      ],
      "description": "Give at least one of prompt, first_frame_url"
    },
    {
      "dependentRequired": {
        "last_frame_url": [
          "first_frame_url"
        ]
      },
      "description": "last_frame_url needs first_frame_url"
    }
  ],
  "properties": {
    "aspect_ratio": {
      "default": "16:9",
      "description": "Omitted: the first frame's shape, else 16:9.",
      "enum": [
        "16:9",
        "9:16",
        "1:1",
        "3:2",
        "2:3"
      ],
      "title": "Aspect Ratio",
      "type": "string",
      "x-ui": {
        "group": "output",
        "order": 10,
        "widget": "tile"
      }
    },
    "camera_motion": {
      "enum": [
        "none",
        "static",
        "dolly_in",
        "dolly_out",
        "dolly_left",
        "dolly_right",
        "jib_up",
        "jib_down",
        "focus_shift"
      ],
      "title": "Camera Motion",
      "type": "string",
      "x-ui": {
        "group": "advanced",
        "order": 10
      }
    },
    "first_frame_url": {
      "description": "Optional start image.",
      "format": "uri",
      "title": "First Frame",
      "type": "string",
      "x-media": "image",
      "x-role": "first_frame",
      "x-ui": {
        "group": "main",
        "order": 20
      }
    },
    "fps": {
      "default": 24,
      "enum": [
        24,
        25,
        48,
        50
      ],
      "title": "Frame Rate",
      "type": "integer",
      "x-ui": {
        "group": "output",
        "order": 35,
        "widget": "segmented"
      }
    },
    "last_frame_url": {
      "description": "End image; the video moves from the first frame to this one. Needs First Frame.",
      "format": "uri",
      "title": "Last Frame",
      "type": "string",
      "x-media": "image",
      "x-role": "last_frame",
      "x-ui": {
        "group": "main",
        "order": 30
      }
    },
    "prompt": {
      "description": "Required unless a first frame is given.",
      "title": "Prompt",
      "type": "string",
      "x-ui": {
        "group": "main",
        "order": 10,
        "widget": "textarea"
      }
    },
    "resolution": {
      "default": "720p",
      "description": "Output resolution tier. Renders as segmented pills in the playground.",
      "enum": [
        "720p",
        "1080p",
        "1440p",
        "4k"
      ],
      "title": "Resolution",
      "type": "string",
      "x-ui": {
        "group": "output",
        "order": 20,
        "widget": "segmented"
      }
    },
    "source_audio_url": {
      "description": "MP3 only, 2–20 s (2–10 s at 1440p/4K). Sets the video's length and the price. M4A, OGG and uncompressed (PCM) WAV are refused.",
      "format": "uri",
      "title": "Source Audio",
      "type": "string",
      "x-accept": [
        "audio/mpeg"
      ],
      "x-limits": {
        "min_seconds": 2,
        "max_seconds": 20
      },
      "x-media": "audio",
      "x-role": "source",
      "x-ui": {
        "group": "main",
        "order": 5,
        "widget": "audio"
      }
    }
  },
  "required": [
    "source_audio_url"
  ],
  "type": "object"
}
```

### 11.5 Suno

A `task` switch (`widget: tabs`) with `show_when` on the other fields, per-task requirements as `if` / `then` rules, `maxLength`, `pattern` and a `not` rule.

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "allOf": [
    {
      "description": "extend needs reference_audio_url and continue_at",
      "if": {
        "properties": {
          "task": {
            "const": "extend"
          }
        },
        "required": [
          "task"
        ]
      },
      "then": {
        "required": [
          "reference_audio_url",
          "continue_at"
        ]
      }
    },
    {
      "description": "cover and separate need reference_audio_url",
      "if": {
        "properties": {
          "task": {
            "enum": [
              "cover",
              "separate"
            ]
          }
        },
        "required": [
          "task"
        ]
      },
      "then": {
        "required": [
          "reference_audio_url"
        ]
      }
    },
    {
      "description": "generate needs input, style, lyrics or reference_audio_url",
      "if": {
        "properties": {
          "task": {
            "const": "generate"
          }
        }
      },
      "then": {
        "anyOf": [
          {
            "required": [
              "input"
            ]
          },
          {
            "required": [
              "style"
            ]
          },
          {
            "required": [
              "lyrics"
            ]
          },
          {
            "required": [
              "reference_audio_url"
            ]
          }
        ]
      }
    },
    {
      "description": "lyrics and instrumental: true don't go together",
      "not": {
        "properties": {
          "instrumental": {
            "const": true
          }
        },
        "required": [
          "lyrics",
          "instrumental"
        ]
      }
    }
  ],
  "properties": {
    "continue_at": {
      "description": "Required for extend: where the new part starts, in seconds, after 0 and before the source ends.",
      "maximum": 480,
      "minimum": 0,
      "title": "Continue at (s)",
      "type": "number",
      "x-ui": {
        "group": "main",
        "order": 16,
        "show_when": {
          "equals": "extend",
          "field": "task"
        }
      }
    },
    "duration": {
      "description": "A target, not exact (30 asked gave ~60 s). Needs lyrics, or an instrumental.",
      "maximum": 360,
      "minimum": 10,
      "title": "Duration (s)",
      "type": "integer",
      "x-ui": {
        "group": "output",
        "order": 30,
        "show_when": {
          "equals": "generate",
          "field": "task"
        }
      }
    },
    "input": {
      "description": "What the song is about (≤3000 chars). generate without lyrics: Suno writes the words, title and style. With lyrics, and on extend / cover: this is the style (≤1000) unless Style is set.",
      "examples": [
        "一首关于夏夜海边的轻快中文流行歌，女声",
        "An upbeat 80s synth-pop song about driving home at midnight, male vocal"
      ],
      "maxLength": 3000,
      "title": "Prompt",
      "type": "string",
      "x-ui": {
        "group": "main",
        "order": 10,
        "show_when": {
          "field": "task",
          "in": [
            "generate",
            "extend",
            "cover"
          ]
        },
        "widget": "textarea"
      }
    },
    "instrumental": {
      "default": false,
      "description": "No vocals (and no lyrics).",
      "title": "Instrumental",
      "type": "boolean",
      "x-ui": {
        "group": "output",
        "order": 10,
        "show_when": {
          "field": "task",
          "in": [
            "generate",
            "extend",
            "cover"
          ]
        }
      }
    },
    "lyrics": {
      "description": "Your own words (≤5000 chars), sung as written; [Verse] [Chorus] [Bridge] tags shape the song. On generate it unlocks title, vocal and the advanced knobs; a cover without lyrics gets new words.",
      "examples": [
        "[Verse]\n路灯一盏一盏亮起\n我数着你离开的距离\n[Chorus]\n就让风带走所有回忆\n我还在原地等你"
      ],
      "maxLength": 5000,
      "title": "Lyrics",
      "type": "string",
      "x-ui": {
        "group": "main",
        "order": 20,
        "show_when": {
          "field": "task",
          "in": [
            "generate",
            "extend",
            "cover"
          ]
        },
        "widget": "textarea"
      }
    },
    "negative_tags": {
      "description": "Styles to keep out, e.g. \"heavy metal, screaming\" (≤1000 chars). Needs lyrics, or an instrumental.",
      "maxLength": 1000,
      "title": "Avoid",
      "type": "string",
      "x-ui": {
        "group": "advanced",
        "order": 10,
        "show_when": {
          "equals": "generate",
          "field": "task"
        }
      }
    },
    "reference_audio_url": {
      "description": "extend / cover / separate: the song to work on (required; public URL, ≤8 min, ≤20 MB to separate). generate: optional reference track Suno takes mood and style from (not a voice clone); only without lyrics.",
      "format": "uri",
      "pattern": "^https?://",
      "title": "Source / reference song",
      "type": "string",
      "x-limits": {
        "max_seconds": 480
      },
      "x-media": "audio",
      "x-role": "source",
      "x-ui": {
        "group": "main",
        "order": 15,
        "widget": "audio"
      }
    },
    "stem": {
      "default": "vocals",
      "description": "vocals or instrumental ($0.06), or one instrument pulled out on its own ($0.12).",
      "enum": [
        "vocals",
        "instrumental",
        "Lead Vocal",
        "Drum Kit",
        "Kick",
        "Snare",
        "Risers",
        "Bass",
        "Backing Vocals",
        "Piano",
        "Electric Guitar",
        "Percussion",
        "String Section",
        "Synth",
        "Acoustic Guitar",
        "Sound Effects",
        "Synth Pad",
        "Synth Bass",
        "Guitar",
        "Brass Section",
        "Organ",
        "Electronic Drum Kit",
        "Lead Electric Guitar",
        "Synth Keys",
        "Rhythm Electric Guitar",
        "Electric Piano",
        "Upright Bass",
        "Keyboards",
        "Distorted Electric Guitar",
        "Synth Strings",
        "Synth Lead",
        "Woodwinds",
        "Rhythm Acoustic Guitar",
        "Flute",
        "Harp",
        "Tambourine",
        "Trumpet",
        "Arpeggiator",
        "Accordion",
        "Fiddle",
        "Pedal Steel Guitar",
        "Synth Voice",
        "Violin",
        "Digital Piano",
        "Synth Brass",
        "Mandolin",
        "Choir",
        "Banjo",
        "Bells",
        "Clarinet",
        "Tenor Saxophone",
        "Trombone",
        "Shaker",
        "French Horn",
        "Glockenspiel",
        "Electric Bass",
        "Cello",
        "Timpani",
        "Harmonica",
        "Marimba",
        "Vibraphone",
        "Lap Steel Guitar",
        "Saxophone",
        "Orchestra",
        "Horns",
        "Cymbals",
        "Hand Clap",
        "Oboe",
        "Celesta",
        "Congas",
        "Drone",
        "Alto Saxophone",
        "Double Bass",
        "Ukulele",
        "Harpsichord",
        "Baritone Saxophone",
        "Xylophone",
        "Tuba",
        "Bass Guitar",
        "Whistle",
        "Lead Guitar",
        "Rhodes",
        "808",
        "Bongos",
        "Bassoon",
        "Cowbell",
        "Viola",
        "Sitar",
        "Steel Drums",
        "Piccolo",
        "Theremin",
        "Bagpipes",
        "Hi-Hat",
        "Music Box",
        "Melodica",
        "Tabla",
        "Koto",
        "Djembe",
        "Taiko",
        "Didgeridoo"
      ],
      "title": "Stem",
      "type": "string",
      "x-ui": {
        "group": "main",
        "order": 17,
        "show_when": {
          "equals": "separate",
          "field": "task"
        }
      }
    },
    "style": {
      "description": "Genre, mood, instruments, vocal (≤1000 chars).",
      "examples": [
        "Mandarin pop ballad, warm female vocal, piano and strings",
        "lofi chill piano, soft vinyl crackle, 75 bpm"
      ],
      "maxLength": 1000,
      "title": "Style",
      "type": "string",
      "x-ui": {
        "group": "main",
        "order": 30,
        "show_when": {
          "field": "task",
          "in": [
            "generate",
            "extend",
            "cover"
          ]
        }
      }
    },
    "style_weight": {
      "description": "How closely to follow the style, 0–1. On generate it needs lyrics, or an instrumental.",
      "maximum": 1,
      "minimum": 0,
      "title": "Style weight",
      "type": "number",
      "x-ui": {
        "group": "advanced",
        "order": 20,
        "show_when": {
          "field": "task",
          "in": [
            "generate",
            "extend",
            "cover"
          ]
        }
      }
    },
    "task": {
      "default": "generate",
      "description": "generate: a new song. extend: continue the source song from continue_at (the result is the whole song). cover: the source's melody re-made in a new style. separate: one stem of the source (vocals, instrumental or an instrument).",
      "enum": [
        "generate",
        "extend",
        "cover",
        "separate"
      ],
      "title": "Function",
      "type": "string",
      "x-ui": {
        "enum_labels": {
          "cover": "Cover",
          "extend": "Extend",
          "generate": "Generate",
          "separate": "Separate"
        },
        "group": "main",
        "order": 0,
        "widget": "tabs"
      }
    },
    "title": {
      "description": "≤80 chars (≤100 to extend). On generate it needs lyrics or an instrumental; otherwise Suno names the song.",
      "title": "Title",
      "type": "string",
      "x-ui": {
        "group": "main",
        "order": 40,
        "show_when": {
          "field": "task",
          "in": [
            "generate",
            "extend",
            "cover"
          ]
        }
      }
    },
    "variety": {
      "description": "0 exact style, 1 balanced (Suno's default), 2 distinct, 3 bold, 4 maximum variation. On generate it needs lyrics, or an instrumental.",
      "maximum": 4,
      "minimum": 0,
      "title": "Variety",
      "type": "integer",
      "x-ui": {
        "group": "advanced",
        "order": 40,
        "show_when": {
          "field": "task",
          "in": [
            "generate",
            "extend",
            "cover"
          ]
        }
      }
    },
    "vocal_gender": {
      "description": "m or f: raises the odds, doesn't guarantee. On generate it needs lyrics.",
      "enum": [
        "m",
        "f"
      ],
      "title": "Vocal",
      "type": "string",
      "x-ui": {
        "enum_labels": {
          "f": "Female",
          "m": "Male"
        },
        "group": "output",
        "order": 20,
        "show_when": {
          "field": "task",
          "in": [
            "generate",
            "extend",
            "cover"
          ]
        },
        "widget": "radio"
      }
    },
    "weirdness_constraint": {
      "description": "Higher is more experimental, 0–1. On generate it needs lyrics, or an instrumental.",
      "maximum": 1,
      "minimum": 0,
      "title": "Weirdness",
      "type": "number",
      "x-ui": {
        "group": "advanced",
        "order": 30,
        "show_when": {
          "field": "task",
          "in": [
            "generate",
            "extend",
            "cover"
          ]
        }
      }
    }
  },
  "type": "object"
}
```

### 11.6 VSR Subtitle Removal

A required `source` video with `x-limits.max_bytes`, and a `boxes` field (`x-ui.max_boxes`).

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "properties": {
    "area": {
      "default": "auto",
      "description": "Optional. Default auto: the subtitles are found automatically (the band of centred, changing text lines, cleaned full width; logos, corner watermarks and text that never changes are left alone; if no band is found, the bottom half). To set the area yourself, give boxes as fractions of the frame: \"ymin,ymax,xmin,xmax\" (top, bottom, left, right; 0-1), several joined by \";\" (up to 8). Boxes replace auto, so to also clear a watermark list both, e.g. \"0.85,0.97,0,1;0,0.08,0.8,1\". Only text lying entirely inside is erased, and any other text there goes too. Landscape films usually have subtitles at 0.85-0.97, vertical short dramas at 0.6-0.8.",
      "examples": [
        "auto",
        "0.85,0.97,0,1",
        "0.6,0.8,0.05,0.95",
        "0.85,0.97,0,1;0,0.08,0.8,1"
      ],
      "title": "Subtitle Area",
      "type": "string",
      "x-ui": {
        "group": "advanced",
        "max_boxes": 8,
        "order": 10,
        "widget": "boxes"
      }
    },
    "duration": {
      "description": "Seconds to process from Start (1-600). Leave empty for the rest of the clip, up to 600 s (MP4/MOV only; other formats need it). Billed per processed second.",
      "maximum": 600,
      "minimum": 1,
      "title": "Duration (s)",
      "type": "integer",
      "x-ui": {
        "group": "advanced",
        "order": 30
      }
    },
    "source_video_url": {
      "description": "The video to clean, by https link (up to 2 GB) or data: URI (about 37 MB); the service downloads it, so it must be publicly reachable. MP4 and MOV are measured automatically; WebM, MKV, AVI, FLV, TS, MPG and GIF also work but need Duration.",
      "format": "uri",
      "title": "Source Video",
      "type": "string",
      "x-limits": {
        "max_bytes": 2147483648
      },
      "x-media": "video",
      "x-role": "source",
      "x-ui": {
        "group": "main",
        "order": 5
      }
    },
    "start": {
      "default": 0,
      "description": "Where processing starts in the source video.",
      "minimum": 0,
      "title": "Start (s)",
      "type": "number",
      "x-ui": {
        "group": "advanced",
        "order": 20
      }
    }
  },
  "required": [
    "source_video_url"
  ],
  "type": "object"
}
```
