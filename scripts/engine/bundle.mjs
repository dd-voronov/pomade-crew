// Bundles files that stand on the engine's code, with Crew's Vite: the engine's own, an older one, takes over 4 GB
// for it. It is a heavy run, so it goes in a process of its own under the guard (guard.mjs): this same file, given
// what to do as its one argument.

import { readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { build } from "vite";

import { asciiScripts } from "../asciiScripts.mjs";
import { runGuarded } from "./guard.mjs";
import { leaderWords } from "./leaderWords.ts";
import { ENGINE } from "./tree.mjs";

const listed = (folder) =>
  readdirSync(join(ENGINE, folder))
    .filter((name) => name.endsWith(".md") && name !== "README.md")
    .map((name) => name.slice(0, -3))
    .sort()
    .map((name) => `${name}.md`);

/** The engine's texts for the Owner, in the words of Crew's screens. */
const ownersWords = {
  name: "owners-words",
  transform(code, id) {
    const said = leaderWords(relative(ENGINE, id.split("?")[0]), code);
    return said === code ? null : { code: said, map: null };
  },
};

async function bundleHere({ input, out, external }) {
  await build({
    configFile: false,
    root: ENGINE,
    publicDir: false,
    logLevel: "error",
    plugins: [ownersWords, asciiScripts()],
    define: {
      // Files counted at build time: a bundle has no source folder to count.
      __FM_CONTRACT_REVISIONS__: JSON.stringify(listed("src/core/prompts/contract-revisions")),
      __INF_CONTRACT_CHANGES__: JSON.stringify(listed("src/shared/contract-changes")),
      // No address of Infinitary's for diagnostics.
      "process.env.INFINITARY_BUILD_UMAMI_HOST": '""',
      "process.env.INFINITARY_BUILD_UMAMI_WEBSITE_ID": '""',
    },
    resolve: { alias: { "@core": join(ENGINE, "src/core"), "@shared": join(ENGINE, "src/shared") } },
    ssr: { noExternal: true, target: "node", external },
    build: {
      ssr: true,
      outDir: out,
      emptyOutDir: false,
      minify: false,
      // The oldest Node that runs it: the repo's `engines`.
      target: "node22",
      rolldownOptions: { input, external: [...external, "electron", "original-fs"], output: { format: "es", entryFileNames: "[name].mjs", chunkFileNames: "parts/[name]-[hash].mjs" } },
    },
  });
}

/** `input` gives each file to make its source; `external` are the packages left to be found beside the result. */
export async function bundle(input, out, external) {
  const code = await runGuarded(process.execPath, [fileURLToPath(import.meta.url), JSON.stringify({ input, out, external })], { stdio: "inherit" }, { quick: true });
  if (code !== 0) throw new Error(`${out} was not bundled`);
}

if (import.meta.main) await bundleHere(JSON.parse(process.argv[2]));
