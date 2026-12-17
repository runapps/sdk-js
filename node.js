// Outside a page (Node, Deno, Bun, a test): runs the script a page would load.
import { runInThisContext } from "node:vm";

if (!globalThis.RunApps) {
  for (const url of ["https://www.runapps.ai/sdk/latest.js"]) {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${url} answered ${r.status}`);
    runInThisContext(await r.text(), { filename: url });
  }
}
