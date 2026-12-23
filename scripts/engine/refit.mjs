// npm run engine:refit -- <H29-landing> [--repo <Infinitary checkout>]
// For a patch that no longer applies, after a merge or a newer pin: makes `engine/` with every other patch and lays
// this one over it as far as it goes. What did not fit lies beside its file as `<file>.rej`; settle it by hand,
// remove the .rej files, then `npm run engine:patch -- <the same folder>` writes the patch anew.

import { join } from "node:path";

import { putTree } from "./put.mjs";
import { filesUnder, makeTree, PATCH_FILE, PATCHES, patchNames, readArgs, tryGit } from "./tree.mjs";

const { repo, rest } = readArgs(process.argv);
const [name] = rest;
if (!name || !patchNames().includes(name)) {
  console.error(`usage: npm run engine:refit -- <one of ${patchNames().join(", ")}>`);
  process.exit(2);
}
const tree = makeTree({ repo, skip: name });
try {
  tryGit(tree.dir, "apply", "--reject", "--whitespace=nowarn", join(PATCHES, name, PATCH_FILE));
  putTree(tree.dir);
  const left = filesUnder(tree.dir, (path) => path !== ".git").filter((path) => path.endsWith(".rej"));
  console.log(left.length === 0 ? `it fits: npm run engine:patch -- ${name}` : `to settle by hand:\n${left.map((path) => `engine/${path}`).join("\n")}`);
} finally {
  tree.remove();
}
