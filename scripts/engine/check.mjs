// npm run engine:check -- [--repo <Infinitary checkout>]
// Fails when `engine/` is not what `engine:take` makes, or a patch has no README.md.

import { existsSync } from "node:fs";
import { join } from "node:path";

import { differences, ENGINE, makeTree, PATCHES, patchNames, readArgs } from "./tree.mjs";

const { repo } = readArgs(process.argv);
const tree = makeTree({ repo });
try {
  const found = differences(tree.dir, ENGINE).map(({ path, how }) => `engine/${path}: ${how}`);
  for (const name of patchNames()) if (!existsSync(join(PATCHES, name, "README.md"))) found.push(`engine-patches/${name}: no README.md`);
  for (const line of found.slice(0, 50)) console.error(line);
  if (found.length > 0) {
    console.error(`${found.length} differences. An edit belongs in a patch: npm run engine:patch -- <folder>`);
    process.exitCode = 1;
  } else console.log(`engine/ is what the script makes, with ${tree.commits.size - 1} patches`);
} finally {
  tree.remove();
}
