// npm run engine:take -- [--repo <Infinitary checkout>] [--force]
// Makes `engine/` anew from the pin, the word map and the patches. A change in `engine/` that no patch holds would be
// lost, so it stops at one unless --force says so.

import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";

import { putTree } from "./put.mjs";
import { ENGINE, makeTree, readArgs, root } from "./tree.mjs";

const { repo, force } = readArgs(process.argv, ["force"]);
const unsaved = existsSync(ENGINE) ? execFileSync("git", ["-C", root, "status", "--porcelain", "--", "engine"], { encoding: "utf8" }).trim() : "";
if (unsaved && !force) {
  console.error(`engine/ holds changes that are not committed:\n${unsaved.split("\n").slice(0, 10).join("\n")}\nPut them into a patch (npm run engine:patch -- <folder>), or drop them with --force.`);
  process.exit(1);
}
const tree = makeTree({ repo });
try {
  console.log(`engine/ made: ${putTree(tree.dir)} files changed, ${tree.commits.size - 1} patches`);
} finally {
  tree.remove();
}
