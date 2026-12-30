// Builds the Pomade app folder `dist/`: the UI (Vite) at its root with the static files of `app/`
// (manifest, icon), and the backend and the commands the manifest names, each bundled into one file with
// everything it imports but Node's own modules: an installed copy has no `node_modules`. The engine goes into
// `dist/engine/`, with the few packages it can't bundle (engine/build.mjs). The manifest is
// checked against the kit's rules before anything is built, and against the files after. A version without notes in
// `app/whats-new.json` is not built.

import { access, readFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { parseManifest } from "pomade-kit/protocol";
import { build } from "vite";

import { notesProblem, RELEASES } from "../src/firstMate/whatsNew.ts";
import { asciiScripts } from "./asciiScripts.mjs";
import { buildEngine } from "./engine/build.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const dist = join(root, "dist");

/** Each bundled entry the manifest names: its path in the build folder → its source. */
const NODE_ENTRIES = {
  "backend/main.mjs": "src/backend/main.ts",
  "command/card.mjs": "src/command/card.ts",
  "command/crew.mjs": "src/command/crew.ts",
  "command/task.mjs": "src/command/task.ts",
  "command/fold.mjs": "src/command/fold.ts",
};

const parsed = parseManifest(JSON.parse(await readFile(join(root, "app/manifest.json"), "utf8")));
if (!parsed.ok) throw new Error(`app/manifest.json is invalid: ${parsed.errors.map((e) => `${e.field}: ${e.message}`).join("; ")}`);
const { manifest } = parsed;
const named = [manifest.backend?.entry, ...(manifest.commands ?? []).map(({ entry }) => entry)].filter((entry) => entry !== undefined);
const built = Object.keys(NODE_ENTRIES);
if (named.toSorted().join() !== built.toSorted().join()) throw new Error(`the manifest names ${named.join(", ")}, and the build makes ${built.join(", ")}`);
const unwritten = notesProblem(manifest.version, RELEASES);
if (unwritten !== undefined) throw new Error(unwritten);

await build({ configFile: join(root, "vite.config.ts"), logLevel: "warn" });
for (const [out, source] of Object.entries(NODE_ENTRIES)) {
  await build({
    configFile: false,
    root,
    publicDir: false,
    logLevel: "warn",
    resolve: { alias: [{ find: /^@shared\//, replacement: join(root, "src/process/ported/shared/") }] },
    plugins: [asciiScripts()],
    ssr: { noExternal: true },
    build: {
      ssr: join(root, source),
      outDir: join(dist, dirname(out)),
      // The UI's build emptied `dist/`; two commands share a folder.
      emptyOutDir: false,
      // The oldest Node that runs it: the repo's `engines`.
      target: "node22",
      rolldownOptions: { output: { format: "es", entryFileNames: basename(out), codeSplitting: false } },
    },
  });
  await access(join(dist, out));
}
await buildEngine(join(dist, "engine"));
console.log("Built Crew into dist/");
