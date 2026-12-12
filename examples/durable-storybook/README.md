# Durable runs: a narrated picture book

A whole app built on a durable server function. The user gives a topic; a model writes a four-page story; the user approves it or sends it back with a note (three rounds at most); then every page gets a picture (MiniMax Image-01) and a narration (Doubao TTS 2.0), saved into the user's files for the app. About $0.03 and two minutes a book.

What it shows:

- **The function** (`.private/server/story.js`): `step.do` with retries around each model call, `step.waitForEvent` for the review, `ctx.progress` for what the page draws, `client.files.putFromURL` to keep each picture and sound.
- **The page** (`index.html`): it names each run (`book-<time>`), keeps the name in the address (`?run=`), and on a reload finds the run again with `client.server.get`, draws it from `run.status()` and follows `run.subscribe()`. The event log greys what happened before the page was opened, so a reload in the middle shows the server never stopped. Buttons for each state: approve or send back (`sendEvent`), pause and resume, raise the spending limit when it stops there (`resume({ maxCost })`), retry a failed run from its failed step, terminate, delete. The user's books are listed with `client.server.list()`.

To run it: create an app, set `project` in `index.html` to its slug, zip this folder's contents (`index.html` and `bundle.json` at the root, `.private/` included) and upload it. Server functions run once an administrator has switched them on for the app; the bundle report (`check_bundle`, or the publish page) says whether they can.

The page's text is Chinese; the code is the point.
