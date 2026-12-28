// Makes the engine's tree from Infinitary at the pinned commit: the files `taken.mjs` names, with the texts of
// `engine-exceptions/`, in Crew's words, with the patches of `engine-patches/` over them in the order of their
// numbers. The other commands of this folder work on what `makeTree` gives: a git repository of its own with a commit for
// the taken files and one per patch.

import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { engineWords } from "./engineWords.ts";
import { applyExceptions, readExceptions } from "./exceptions.mjs";
import { AS_WRITTEN, LEFT_OUT, TAKEN, TEXT_AS_WRITTEN } from "./taken.mjs";

export const root = fileURLToPath(new URL("../..", import.meta.url));
export const ENGINE = join(root, "engine");
export const PATCHES = join(root, "engine-patches");
export const EXCEPTIONS = join(root, "engine-exceptions");
export const PATCH_FILE = "change.patch";
const PIN = readFileSync(join(root, "upstream/infinitary/PIN"), "utf8").trim();

/** Built or installed inside `engine/` and never part of the tree; `engine/.gitignore` says the same. */
const NOT_TREE = [/(^|\/)node_modules(\/|$)/, /^src\/shared\/i18n\/messages\.generated\.ts$/, /^src\/shared\/i18n\/translations(\/|$)/, /^(src\/panels|resources\/runbooks)\/.*messages\.generated\.ts$/, /^vendor(\/|$)/, /^test-results(\/|$)/, /(^|\/)\.DS_Store$/, /\.tsbuildinfo$/];
export const isTree = (path) => !NOT_TREE.some((pattern) => pattern.test(path));

/** Git that reads nobody's settings, so a patch comes out the same on every Mac. */
const gitEnv = {
  ...process.env,
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_AUTHOR_NAME: "engine",
  GIT_AUTHOR_EMAIL: "engine@localhost",
  GIT_COMMITTER_NAME: "engine",
  GIT_COMMITTER_EMAIL: "engine@localhost",
};
const MOST = { maxBuffer: 1 << 30 };

export function git(dir, ...args) {
  return execFileSync("git", ["-C", dir, ...args], { env: gitEnv, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], ...MOST });
}

/** The same, for a call that may fail: its status and what git said. */
export function tryGit(dir, ...args) {
  const { status, stdout, stderr } = spawnSync("git", ["-C", dir, ...args], { env: gitEnv, encoding: "utf8", ...MOST });
  return { ok: status === 0, said: `${stderr}${stdout}`.trim() };
}

/** This repo's main checkout, from any worktree of it: its neighbours are the family's other repos. */
export const mainCheckout = () => dirname(resolve(root, execFileSync("git", ["-C", root, "rev-parse", "--git-common-dir"], { encoding: "utf8" }).trim()));

/** Infinitary's checkout: --repo, else INFINITARY_REPO, else beside this repo's main checkout. Only read. */
function upstreamRepo(named) {
  const repo = resolve(root, named ?? process.env.INFINITARY_REPO ?? join(mainCheckout(), "../Infinitary"));
  if (!existsSync(repo)) throw new Error(`no Infinitary checkout at ${repo}: name one with --repo or INFINITARY_REPO`);
  return repo;
}

/** Every file under `dir`, as sorted paths from it. */
export function filesUnder(dir, keep = () => true) {
  const found = [];
  const walk = (inside) => {
    for (const entry of readdirSync(join(dir, inside), { withFileTypes: true })) {
      const path = inside ? `${inside}/${entry.name}` : entry.name;
      if (!keep(path)) continue;
      if (entry.isDirectory()) walk(path);
      else found.push(path);
    }
  };
  if (existsSync(dir)) walk("");
  return found.sort();
}

function inCrewsWords(dir) {
  for (const path of filesUnder(dir)) {
    const from = join(dir, path);
    if (AS_WRITTEN(path)) continue;
    const bytes = readFileSync(from);
    const text = bytes.toString("utf8");
    const { mode } = statSync(from);
    const mapped = TEXT_AS_WRITTEN.includes(path) ? text : engineWords(text);
    // Not text: a picture, a sound, an archive.
    if (mapped !== text && !bytes.includes(0) && Buffer.from(text, "utf8").equals(bytes)) {
      writeFileSync(from, mapped);
      chmodSync(from, mode);
    }
    const to = join(dir, engineWords(path));
    if (to === from) continue;
    if (existsSync(to)) throw new Error(`the word map gives two files the name ${to}`);
    mkdirSync(dirname(to), { recursive: true });
    renameSync(from, to);
  }
}

const numberOf = (patch) => Number(/^H(\d+)/.exec(patch)?.[1] ?? 0);
/** The order patches apply in: by number, H100 after H99, and by name where two have the same. */
export const byNumber = (a, b) => numberOf(a) - numberOf(b) || (a < b ? -1 : Number(a > b));

/** The patches' folders in the order they apply. */
export function patchNames() {
  if (!existsSync(PATCHES)) return [];
  return readdirSync(PATCHES, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map(({ name }) => name).sort(byNumber);
}

export class PatchDoesNotApply extends Error {
  constructor(name, said) {
    super(`${name} does not apply:\n${said}\nTo put it right: npm run engine:refit -- ${name}`);
    this.patch = name;
  }
}

/** Commits what lies in the work tree under `name`. */
export function commit(dir, name) {
  git(dir, "add", "--all", "--force");
  git(dir, "commit", "--quiet", "--allow-empty", "--message", name);
  return git(dir, "rev-parse", "HEAD").trim();
}

/**
 * Makes the tree in a temporary folder and gives its place, the commit after each step, and what removes it.
 * `skip` names a patch to leave out; `plain` takes the files as Infinitary has them, without exceptions, words or patches.
 */
export function makeTree({ repo, skip, plain = false } = {}) {
  const from = upstreamRepo(repo);
  const dir = mkdtempSync(join(tmpdir(), "crew-engine-"));
  const remove = () => rmSync(dir, { recursive: true, force: true });
  try {
    const archive = execFileSync("git", ["-C", from, "archive", PIN, "--", ...TAKEN, ...LEFT_OUT.map((path) => `:(exclude)${path}`)], MOST);
    execFileSync("tar", ["-x", "-C", dir], { input: archive });
    if (!plain) {
      applyExceptions(dir, readExceptions(EXCEPTIONS));
      inCrewsWords(dir);
    }
    git(dir, "init", "--quiet", "--initial-branch=main");
    git(dir, "config", "core.autocrlf", "false");
    git(dir, "config", "gc.auto", "0");
    // The tree's own attributes speak of Infinitary's repository.
    writeFileSync(join(dir, ".git/info/attributes"), "* -text\n");
    const commits = new Map([["", commit(dir, "taken")]]);
    for (const name of plain ? [] : patchNames()) {
      if (name === skip) continue;
      const patch = join(PATCHES, name, PATCH_FILE);
      if (statSync(patch).size > 0) {
        const { ok, said } = tryGit(dir, "apply", "--index", "--whitespace=nowarn", patch);
        if (!ok) throw new PatchDoesNotApply(name, said);
      }
      commits.set(name, commit(dir, name));
    }
    return { dir, commits, remove };
  } catch (error) {
    remove();
    throw error;
  }
}

/** The paths at which two trees differ, each with how. */
export function differences(made, held) {
  const wanted = filesUnder(made, (path) => path !== ".git");
  const there = filesUnder(held, isTree);
  const known = new Set(wanted);
  const same = (path) => {
    const [a, b] = [join(made, path), join(held, path)];
    return (statSync(a).mode & 0o111) === (statSync(b).mode & 0o111) && readFileSync(a).equals(readFileSync(b));
  };
  const present = new Set(there);
  return [
    ...wanted.filter((path) => !present.has(path)).map((path) => ({ path, how: "missing" })),
    ...wanted.filter((path) => present.has(path) && !same(path)).map((path) => ({ path, how: "changed" })),
    ...there.filter((path) => !known.has(path)).map((path) => ({ path, how: "not from the script" })),
  ];
}

/** The command line: named options with a value, flags, and the rest in order. */
export function readArgs(argv, flags = []) {
  const read = { rest: [] };
  for (let index = 2; index < argv.length; index += 1) {
    const arg = argv[index];
    if (!arg.startsWith("--")) read.rest.push(arg);
    else if (flags.includes(arg.slice(2))) read[arg.slice(2)] = true;
    else read[arg.slice(2)] = argv[(index += 1)];
  }
  return read;
}
