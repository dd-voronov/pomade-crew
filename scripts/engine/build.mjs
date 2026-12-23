// npm run engine:build -- [<folder>], and a part of `npm run build`
// Puts the engine into `dist/engine/`, whole: it runs from a copy of that folder with nothing beside it, on Node or on
// Pomade's Electron as Node. `entry.mjs` is what Crew's backend loads; the other files at the top are the programs it
// starts as processes of their own; `resources/` holds what it reads and hands to agents; `node_modules/` the few
// packages that can't be bundled. The native parts are for the Mac's own chip.

import { execFileSync } from "node:child_process";
import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { installEngine } from "./install.mjs";
import { ENGINE, root } from "./tree.mjs";

/** The entry and the programs it starts, by the names `engine/src/crewHost/host.ts` knows them by. */
const PROGRAMS = {
  entry: "src/crewHost/entry.ts",
  sqlProcess: "src/core/sql/sqlProcess.ts",
  recordProcess: "src/core/recordReads/recordProcess.ts",
  axiProcess: "src/core/axi/axiProcess.ts",
  programProcess: "src/core/program/programProcess.ts",
  setAsideProcess: "src/core/files/setAsideProcess.ts",
};

const chip = `darwin-${process.arch}`;
/** What stays a package of its own, and which of its files go along. The rest of `node_modules` is bundled or left out. */
const SHIPPED = {
  // Native, and its reader's thread asks for it by its file.
  "better-sqlite3": (path) => /^(package\.json|LICENSE|lib(\/.*)?|prebuilds)$/.test(path) || path === `prebuilds/${chip}.node`,
  // Native: the copy of a folder at no cost of space, and a working copy's seed.
  koffi: (path) => /^(package\.json|LICENSE\.txt|index\.c?js|indirect\.c?js|lib(\/.*)?)$/.test(path),
  [`@koromix/koffi-${chip}`]: () => true,
  // Read for the oldest Claude Code it works with. The client itself, 300 MB, is the person's own installed one.
  "@anthropic-ai/claude-agent-sdk": (path) => /^(package\.json|manifest\.json|LICENSE\.md|sdk\.mjs)$/.test(path),
};
/** Loaded only by parts Crew leaves off: the compiler of a person's panels, and an organization's collector. */
const LEFT_OUT = ["typescript", "@grpc/grpc-js"];

const listed = (folder) =>
  readdirSync(join(ENGINE, folder))
    .filter((name) => name.endsWith(".md") && name !== "README.md")
    .map((name) => name.slice(0, -3))
    .sort()
    .map((name) => `${name}.md`);

function shipPackage(out, name, keep) {
  const from = join(ENGINE, "node_modules", name);
  cpSync(from, join(out, "node_modules", name), { recursive: true, filter: (path) => path === from || keep(path.slice(from.length + 1)) });
}

/** The program that holds a task's heavy run within the Mac's limits (`resources/axi-bin/crew-load-run`). */
function compileLoadSupervisor(out) {
  const temp = mkdtempSync(join(tmpdir(), "crew-engine-build-"));
  mkdirSync(join(out, "resources/load-bin"));
  try {
    const flags = ["-O2", "-Wall", "-Wextra", "-Werror", "-mmacosx-version-min=12.0"];
    execFileSync("cc", [...flags, "-o", join(out, "resources/load-bin/crew-load-supervisor"), join(ENGINE, "scripts/load-supervisor.c")], { env: { ...process.env, TMPDIR: temp } });
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

export async function buildEngine(out) {
  installEngine();
  rmSync(out, { recursive: true, force: true });
  const { build } = await import(pathToFileURL(createRequire(join(ENGINE, "package.json")).resolve("vite")).href);
  await build({
    configFile: false,
    root: ENGINE,
    publicDir: false,
    logLevel: "error",
    define: {
      // Files counted at build time: an installed copy has no source folder to count.
      __FM_CONTRACT_REVISIONS__: JSON.stringify(listed("src/core/prompts/contract-revisions")),
      __INF_CONTRACT_CHANGES__: JSON.stringify(listed("src/shared/contract-changes")),
      // No address of Infinitary's for diagnostics.
      "process.env.INFINITARY_BUILD_UMAMI_HOST": '""',
      "process.env.INFINITARY_BUILD_UMAMI_WEBSITE_ID": '""',
    },
    resolve: { alias: { "@core": join(ENGINE, "src/core"), "@shared": join(ENGINE, "src/shared") } },
    ssr: { noExternal: true, target: "node", external: [...Object.keys(SHIPPED), ...LEFT_OUT] },
    build: {
      ssr: true,
      outDir: out,
      emptyOutDir: false,
      minify: false,
      target: "node22",
      rollupOptions: {
        input: Object.fromEntries(Object.entries(PROGRAMS).map(([name, source]) => [name, join(ENGINE, source)])),
        external: [...Object.keys(SHIPPED), ...LEFT_OUT, "electron", "original-fs"],
        output: { format: "es", entryFileNames: "[name].mjs", chunkFileNames: "parts/[name]-[hash].mjs" },
      },
    },
  });
  for (const [name, keep] of Object.entries(SHIPPED)) shipPackage(out, name, keep);
  cpSync(join(ENGINE, "resources"), join(out, "resources"), { recursive: true });
  compileLoadSupervisor(out);
  for (const file of ["LICENSE", "NOTICE"]) copyFileSync(join(ENGINE, file), join(out, file));
  // Pi looks for its package's name and version in the first package.json above its code.
  const { name, version, piConfig } = JSON.parse(readFileSync(join(ENGINE, "node_modules/@earendil-works/pi-coding-agent/package.json"), "utf8"));
  writeFileSync(join(out, "package.json"), `${JSON.stringify({ name, version, type: "module", ...(piConfig ? { piConfig } : {}) }, null, 2)}\n`);
}

if (import.meta.main) {
  const out = resolve(process.argv[2] ?? join(root, "dist/engine"));
  await buildEngine(out);
  console.log(`Built the engine into ${out}`);
}
