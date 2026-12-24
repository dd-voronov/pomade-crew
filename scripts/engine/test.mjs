// npm run engine:test -- [--workers 1] [--project unit] [--report <file.json>] [--log <file>] [--tree <folder>] [vitest's filters]
// Runs the engine's own tests in a box (box.mjs), with one worker, or six at most. Without a filter it is the
// whole suite, which takes an hour or more: name a folder, such as `src/core/tasks/`. --tree runs those of another
// copy of the tree with its packages installed, such as one left alone while `engine/` is worked on.

import { openSync } from "node:fs";
import { join, resolve } from "node:path";

import { openBox } from "./box.mjs";
import { installEngine } from "./install.mjs";
import { ENGINE, readArgs } from "./tree.mjs";

const { workers = "1", project, report, log, tree, rest } = readArgs(process.argv);
if (!/^[1-6]$/.test(workers)) throw new Error("--workers is 1 to 6: the machine is shared");
/** What a run with more than three workers may hold: each takes about 1.5 GB. */
const MANY_LIMIT_MB = 9216;
const engine = tree ? resolve(tree) : ENGINE;
if (!tree) installEngine();
const box = openBox({ writable: [engine, ...(report ? [resolve(report, "..")] : [])] });
try {
  process.exitCode = await box.run(
    process.execPath,
    [
      join(engine, "node_modules/vitest/vitest.mjs"),
      "run",
      "--retry=0",
      ...(project ? [`--project=${project}`] : []),
      "--reporter=dot",
      ...(report ? ["--reporter=json", `--outputFile.json=${resolve(report)}`] : []),
      ...rest,
    ],
    { cwd: engine, env: { CREW_TEST_WORKERS: workers }, output: log ? openSync(resolve(log), "w") : "inherit", ...(Number(workers) > 3 ? { limitMb: MANY_LIMIT_MB } : {}) },
  );
} finally {
  box.remove();
}
