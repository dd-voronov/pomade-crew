// npm run engine:build -- [<folder>], and a part of `npm run build`
// Puts the engine into `dist/engine/`, whole: it runs from a copy of that folder with nothing beside it, on Node or on
// Pomade's Electron as Node. `entry.mjs` is what Crew's backend loads; the other files at the top are the programs it
// starts as processes of their own; `resources/` holds what it reads and hands to agents; `node_modules/` the few
// packages that can't be bundled. The native parts are for the Mac's own chip.

import { execFileSync } from "node:child_process";
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { bundle } from "./bundle.mjs";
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
  koffi: (path) => /^(package\.json|LICENSE\.txt|index\.c?js|indirect\.c?js|src|src\/koffi|src\/koffi\/(src|(src\/)?[\w-]+\.c?js))$/.test(path),
  [`@koromix/koffi-${chip}`]: () => true,
  // Read for the oldest Claude Code it works with. The client itself, 300 MB, is the person's own installed one.
  "@anthropic-ai/claude-agent-sdk": (path) => /^(package\.json|manifest\.json|LICENSE\.md|sdk\.mjs)$/.test(path),
};
/** Loaded only by parts Crew leaves off: the compiler of a person's panels, and an organization's collector. */
const LEFT_OUT = ["typescript", "@grpc/grpc-js"];

/** The folders of `resources/` the engine reads as a part of its source (`src/core/selfSource/resolve.ts`). */
const READ_AS_SOURCE = ["runbooks", "personal-workspace", "card-sections"];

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
  await bundle(Object.fromEntries(Object.entries(PROGRAMS).map(([name, source]) => [name, join(ENGINE, source)])), out, [...Object.keys(SHIPPED), ...LEFT_OUT]);
  for (const [name, keep] of Object.entries(SHIPPED)) shipPackage(out, name, keep);
  // The commands and the git helper stand at the top; the texts are looked for where the packaged Infinitary has its
  // own source, `self-source/`, of which Crew ships these alone.
  for (const name of readdirSync(join(ENGINE, "resources"))) {
    const at = READ_AS_SOURCE.includes(name) ? "resources/self-source/resources" : "resources";
    cpSync(join(ENGINE, "resources", name), join(out, at, name), { recursive: true });
  }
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
