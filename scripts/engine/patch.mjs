// npm run engine:patch -- <H14-directions> [--repo <Infinitary checkout>]
// Writes what was edited in `engine/` into that patch, new or there already, and no other. The edit is every
// difference between `engine/` and what the script makes. Patches that come later must still apply over it.

import { existsSync, mkdirSync, rmSync, writeFileSync, cpSync } from "node:fs";
import { dirname, join } from "node:path";

import { byNumber, commit, differences, ENGINE, git, makeTree, PATCH_FILE, PatchDoesNotApply, PATCHES, patchNames, readArgs, tryGit } from "./tree.mjs";

const { repo, rest } = readArgs(process.argv);
const [name] = rest;
if (!name || !/^H\d{2,3}-[a-z0-9-]+$/.test(name)) {
  console.error("usage: npm run engine:patch -- <H and a number>-<slug>, such as H14-directions");
  process.exit(2);
}

function made() {
  try {
    return makeTree({ repo });
  } catch (error) {
    // Its own old form no longer applies: the whole patch is written anew from the tree (engine:refit).
    if (error instanceof PatchDoesNotApply && error.patch === name) return makeTree({ repo, skip: name });
    throw error;
  }
}

const tree = made();
try {
  const { dir, commits } = tree;
  const rejects = differences(dir, ENGINE).filter(({ path }) => path.endsWith(".rej"));
  if (rejects.length > 0) throw new Error(`still to be settled and removed:\n${rejects.map(({ path }) => `engine/${path}`).join("\n")}`);
  const complete = git(dir, "rev-parse", "HEAD").trim();
  for (const { path, how } of differences(dir, ENGINE)) {
    if (how === "missing") rmSync(join(dir, path));
    else {
      mkdirSync(dirname(join(dir, path)), { recursive: true });
      cpSync(join(ENGINE, path), join(dir, path));
    }
  }
  const edit = commit(dir, "edit");
  const order = [...new Set([...patchNames(), name])].sort(byNumber);
  const before = order.slice(0, order.indexOf(name)).findLast((each) => commits.has(each)) ?? "";
  const later = order.slice(order.indexOf(name) + 1);
  const pick = (what, words) => {
    const { ok, said } = tryGit(dir, "cherry-pick", "--allow-empty", "--keep-redundant-commits", what);
    if (!ok) throw new Error(`${words}\n${said}`);
  };
  git(dir, "checkout", "--quiet", "--detach", commits.get(name) ?? commits.get(before));
  pick(edit, `the edit stands on lines a later patch (${later.join(", ")}) wrote: put it into that patch, or edit without them.`);
  const text = git(dir, "diff", "--binary", "--full-index", "--no-renames", "--no-color", commits.get(before), "HEAD");
  for (const each of later) {
    const { ok, said } = tryGit(dir, "apply", "--index", "--whitespace=nowarn", join(PATCHES, each, PATCH_FILE));
    if (!ok) throw new Error(`with this edit ${each} no longer applies:\n${said}`);
    commit(dir, each);
  }
  if (tryGit(dir, "diff", "--quiet", "HEAD", edit).ok === false) throw new Error("the patches together do not give engine/ as it is");
  if (edit === complete) throw new Error("nothing was edited");
  mkdirSync(join(PATCHES, name), { recursive: true });
  writeFileSync(join(PATCHES, name, PATCH_FILE), text);
  const readme = join(PATCHES, name, "README.md");
  if (!existsSync(readme)) {
    writeFileSync(readme, `# ${name}\n\n**What:** \n\n**Why:** \n\n**Infinitary's files it changes:** \n\n**Its test:** \n`);
    console.log(`fill in engine-patches/${name}/README.md`);
  }
  console.log(`engine-patches/${name}/${PATCH_FILE}: ${git(dir, "diff", "--shortstat", "--no-renames", commits.get(before), `HEAD~${later.length}`).trim() || "empty"}`);
} catch (error) {
  console.error(String(error.message ?? error));
  process.exitCode = 1;
} finally {
  tree.remove();
}
