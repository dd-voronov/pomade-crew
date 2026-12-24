// Crew's whole backend from its sources, as `run.fixture.ts` starts it: `main.ts`, with a stand-in for the engine's
// build. Once `cut.json` is in the folder `CREW_CUT` names, each file the switch puts in its place is a step, noted in
// `steps`, and the process is killed right after the one `cut.json` says.

import fs, { appendFileSync, existsSync, readFileSync } from "node:fs";
import { registerHooks, syncBuiltinESMExports } from "node:module";
import { join } from "node:path";

const SHARED = new URL("../../process/ported/shared/", import.meta.url).href;
const ENGINE = new URL("./engine.fixture.ts", import.meta.url).href;
/** The file a path without an ending means, as the build takes it. */
const fileOf = (url: string): string => (existsSync(new URL(`${url}.ts`)) ? `${url}.ts` : `${url}/index.ts`);
registerHooks({
  resolve(name, context, next) {
    if (name.endsWith("/engine/entry.mjs")) return next(ENGINE, context);
    if (name.startsWith("@shared/")) return next(fileOf(`${SHARED}${name.slice("@shared/".length)}`), context);
    return next(/^\.(?!.*\.(?:ts|json|m?js|svg)(?:$|\?))/.test(name) ? fileOf(new URL(name, context.parentURL).href) : name, context);
  },
  load(url, context, next) {
    // An import with `?raw` is the file's text.
    if (new URL(url).search === "?raw") return { format: "module", source: `export default ${JSON.stringify(readFileSync(new URL(url), "utf8"))};`, shortCircuit: true };
    return next(url, url.endsWith(".json") ? { ...context, importAttributes: { type: "json" } } : context);
  },
});

const folder = process.env.CREW_CUT ?? "";
const [cut, steps] = [join(folder, "cut.json"), join(folder, "steps")];
const STEPS = /(?:pomade-crew\/settings\.json|\/sessions\.json|first-mates\.json|\/first-mates\/[^/]+\.json|ended-conversations\.json|\/conversations\/[^/]+\.md)$/;
const { renameSync } = fs;
fs.renameSync = (from, to) => {
  renameSync(from, to);
  if (!existsSync(cut) || !STEPS.test(String(to))) return;
  appendFileSync(steps, `${String(to)}\n`);
  const { after } = JSON.parse(readFileSync(cut, "utf8")) as { after: number };
  if (readFileSync(steps, "utf8").trim().split("\n").length === after) process.kill(process.pid, "SIGKILL");
};
syncBuiltinESMExports();

await import("../main.ts");
