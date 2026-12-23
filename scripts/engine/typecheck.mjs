// npm run engine:typecheck
// Checks the types of `engine/` under its own settings, with the checker Infinitary uses: TypeScript's own compiler
// reads some of its circular types as `any`.

import { spawnSync } from "node:child_process";
import { join } from "node:path";

import { installEngine } from "./install.mjs";
import { ENGINE } from "./tree.mjs";

installEngine();
process.exitCode = spawnSync(join(ENGINE, "node_modules/.bin/tsrs"), ["-p", join(ENGINE, "tsconfig.json")], { stdio: "inherit" }).status ?? 1;
