// Builds the Pomade app folder `dist/`: the UI (Vite) at its root with the static files of `app/`
// (manifest, icon). The manifest is checked against the kit's rules before anything is built.

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { parseManifest } from "pomade-kit/protocol";
import { build } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
const parsed = parseManifest(JSON.parse(await readFile(join(root, "app/manifest.json"), "utf8")));
if (!parsed.ok) throw new Error(`app/manifest.json is invalid: ${parsed.errors.map((e) => `${e.field}: ${e.message}`).join("; ")}`);

await build({ configFile: join(root, "vite.config.ts"), logLevel: "warn" });
console.log("Built Crew into dist/");
