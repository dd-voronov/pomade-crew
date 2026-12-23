// The last part of npm run typecheck: the types of the checks on the built engine (`scripts/engine/`), which call Crew's
// own code. Two of them stand on the engine's code too. That has type settings of its own (`npm run engine:typecheck`),
// so what these settings find there is left out.

import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const { status, stdout, stderr } = spawnSync(process.execPath, [createRequire(import.meta.url).resolve("typescript/bin/tsc"), "-p", "tsconfig.scripts.json", "--pretty", "false"], { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });

// An error starts at the margin with its file; the lines that explain it are indented.
const errors = stdout.split(/\n(?=\S)/).filter((error) => error.trim() !== "");
const inEngine = (error) => error.startsWith("engine/src/");
const ours = errors.filter((error) => !inEngine(error));
if (ours.length > 0) console.error(ours.join("\n"));
if (stderr) console.error(stderr);
process.exitCode = ours.length > 0 || stderr || (status !== 0 && errors.length === 0) ? 1 : 0;
