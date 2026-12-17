# RunApps Connector

RunApps Connector links a computer to a RunApps account, so that the AI models on it can be used in RunApps apps. It is free, and so are calls to your own models.

> **Access has to be asked for.** Local models are turned on for each account by the RunApps team. See [Ask for access](#ask-for-access).

```
RunApps app ──► RunApps ──► Connector on your computer ──► Ollama, LM Studio, your own program …
```

Contents: [Ask for access](#ask-for-access) · [Connect a computer](#connect-a-computer) · [Add models](#add-models) · [Use them](#use-them) · [What RunApps can reach](#what-runapps-can-reach) · [The configuration as JSON](#the-configuration-as-json) · [When something does not work](#when-something-does-not-work)

**A program of your own**, such as a gateway you wrote, says at `/.well-known/runapps.json` which models it has and what they take. RunApps reads that by itself: [Declaring your own models](declaration.md).

## Ask for access

1. Sign in at [runapps.ai](https://www.runapps.ai) and open a ticket under **Support** (`/dashboard/tickets/new`).
2. Say what you want to connect: the computer, and the programs or models on it.
3. Once it is turned on, **Local models** appears in the menu of the dashboard, and the [download page](https://www.runapps.ai/dashboard/local/download) opens.

Until then these pages say that local models need to be turned on, and a computer cannot be connected. If access is taken back later, the computers are disconnected. What you have set up stays, and works again when access returns.

## Connect a computer

1. Download it from [the download page](https://www.runapps.ai/dashboard/local/download) on the computer that has the models (signed in, with access). On Windows, unzip it and open the program. There is nothing to install.
2. Open it and press **Connect**. A RunApps page opens in the browser. Sign in there and agree. The link works once, for ten minutes, also on a phone.
3. Leave it running. It connects again by itself after a lost connection, and can start with the computer.

On a server without a screen, use the program for the terminal from the same page. It prints the link to agree at.

```bash
./runapps-connector
```

Every setting of the models is on the website, under **Local models**. The app has only its own: whether to connect when it opens, the longest wait before it connects again, and the address of RunApps for those who develop it.

## Add models

Open the computer's page under **Local models**.

| | |
|---|---|
| **Find programs** | Looks for Ollama, LM Studio, llama.cpp, vLLM, SGLang and Jan, for command-line AIs, and for bridges at the ports 8300 to 8309 |
| **Add by hand** | Any program, by its address. **Get the list** reads its declaration at `/.well-known/runapps.json`, or `GET /v1/models` when it has none |
| **JSON** | All of it as text, [below](#the-configuration-as-json) |

**Names are checked.** A model that the program lists is added as it is. One you typed is asked for one word first, and added only when it answers.

**Command-line AIs** such as Codex and Claude Code run once for every request, in an empty folder, with the account they are signed in to on that computer. No model has to be named: without one the program uses its default. Codex also lists its models; Claude Code has the names `fable`, `opus`, `sonnet` and `haiku`. They answer text only.

## Use them

A model is called by the computer's name and its own: `Studio/qwen2.5:7b`. It is in the model lists of apps and of the playground, and in the API under your key:

```bash
curl https://www.runapps.ai/v1/chat/completions \
  -H "Authorization: Bearer $RUNAPPS_API_KEY" -H "Content-Type: application/json" \
  -d '{"model": "Studio/qwen2.5:7b", "messages": [{"role": "user", "content": "Hello"}]}'
```

`GET /v1/models` with the key lists them too, each with `"local": {"mine": true, "online": true}`. While the computer is off a call fails and says so. A paid model never takes its place.

## What RunApps can reach

Only the programs you add. The Connector opens one encrypted connection to RunApps and no port, so nothing has to be changed on the router. It does not read your files: it passes on requests, runs the command-line programs that RunApps allows, and fetches the results they make.

Only you can use your models. What you ask them passes through RunApps and is not kept.

## The configuration as JSON

The **JSON** tab of a computer holds all its settings. Copy them to another computer, keep them in a file, or let an AI assistant write them, then paste and press **Check and save**. Everything is checked first. When something is wrong the page says what and where, and nothing is changed.

[`config.schema.json`](config.schema.json) is the format as a JSON Schema, and [`examples/config.json`](examples/config.json) an example with a bit of everything. The shortest useful one:

```json
{
  "services": [
    {
      "id": "ollama",
      "base_url": "http://127.0.0.1:11434/v1",
      "models": [{ "id": "qwen2.5:7b" }]
    }
  ]
}
```

This is not the [declaration](declaration.md#the-declaration) that a bridge answers with. That one says what a program has, and RunApps reads it by itself.

| Field | | Meaning |
|---|---|---|
| `concurrency` | | Requests at the same time, 1 to 16. Default 2 |
| `services` | | The programs, at most 32 |

**A service** has an address or a program, never both:

| Field | | Meaning |
|---|---|---|
| `id` | required | Your name for the entry: letters, digits, `.`, `_`, `-` |
| `base_url` | one of these | The program's OpenAI-compatible API, `http://127.0.0.1:11434/v1`. On that computer only; public addresses are refused |
| `program` | one of these | A command-line AI that RunApps allows: `codex`, `claude-code` |
| `api_key` | | For `base_url`, when the program wants one. Shown masked; leave the mask to keep the key |
| `args` | | For `program`, where RunApps lets them be changed |
| `template`, `name` | | What the page calls it. Templates: `ollama`, `lmstudio`, `llamacpp`, `vllm`, `sglang`, `jan`, `custom` |
| `models` | | Its models. At most 64 on one computer |

**A model**:

| Field | | Meaning |
|---|---|---|
| `id` | required | Its name on RunApps, used once on the computer |
| `upstream_model` | | What the program calls it, when that is different |
| `off` | | `true` keeps the settings but does not offer it |
| `capability` | | `text` (default), `image_generation`, `text_to_speech`, `speech_to_text`, `video_generation` |
| `description` | | What it is good for, up to 4,000 characters |
| `input_schema`, `capability_tags` | | What a request may say and what the model can do, as in [a declaration](declaration.md#parameters) |
| `context`, `max_output` | text | The context window and the longest reply, in tokens |
| `input` | text | `["text"]` (default) or `["text", "image"]` |
| `tools`, `thinking` | text | `true` when it can call tools, when it thinks first. One that thinks is offered with `reasoning_effort` |
| `thinking_levels` | text | The values of `reasoning_effort` it takes, out of `none`, `minimal`, `low`, `medium`, `high`, `xhigh`, `max`. Default `["none", "low", "medium", "high"]`. Filled in for Ollama and llama.cpp |
| `params` | | Added to a request that does not say them: `{"top_p": 0.9}` |
| `extra_body` | | Put into every request, whatever it says |

Any other key is refused, so a typing mistake does not go unnoticed. Two things the JSON Schema cannot check are checked as well: that no `id` is there twice, and that a `program` is one RunApps allows. Saving does not try the models. **Get the list** and the playground do.

## When something does not work

| What you see | What to do |
|---|---|
| The program is not found | Start it, then look again. A program at another port is added by hand |
| "It is running but has no models" | Load or download a model in the program first |
| "The test failed" with a name | The program does not have that model. The text after it is the program's own answer |
| A call says that the computer is not connected | Open RunApps Connector there. Its window says why when it cannot connect |
| "Turned off by RunApps" | Local models are off for the account, or this computer was turned off. Ask under **Support**. It connects again by itself once that changes |
| "Connected from another place" | A second copy uses the same connection. Close one, or press **Connect here instead** |
