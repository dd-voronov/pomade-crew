// The pin check (docs/ARCHITECTURE.md, "Ported process"): every file of the upstream folder, the
// pin file aside, equals the same path of the Infinitary checkout at the pinned commit, byte for
// byte. Not part of the gate: it needs the checkout, which it only reads (`git show`).
//
//   npm run process:pin [-- --repo <Infinitary checkout>]
//
// The checkout comes from --repo, else INFINITARY_REPO, else ../Infinitary beside this repo.
// Exit 0: every copy matches. Exit 1: a copy differs or is missing at the pin. Exit 2: no checkout
// or no pin, so nothing was checked.

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const UPSTREAM_ROOT = "upstream/infinitary";
const PIN_NAME = "PIN";

const root = fileURLToPath(new URL("..", import.meta.url));
const repoAt = process.argv.indexOf("--repo");
const repo = resolve(root, repoAt === -1 ? (process.env.INFINITARY_REPO ?? "../Infinitary") : (process.argv[repoAt + 1] ?? ""));
const upstream = join(root, UPSTREAM_ROOT);

if (!existsSync(join(repo, ".git"))) {
  console.error(`NOT CHECKED: no Infinitary checkout at ${repo}. Pass --repo or set INFINITARY_REPO.`);
  process.exit(2);
}
const pin = readFileSync(join(upstream, PIN_NAME), "utf8").trim();
try {
  execFileSync("git", ["-C", repo, "cat-file", "-e", `${pin}^{commit}`], { stdio: "ignore" });
} catch {
  console.error(`NOT CHECKED: the checkout at ${repo} has no commit ${pin}.`);
  process.exit(2);
}

const copies = readdirSync(upstream, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && entry.name !== ".DS_Store")
  .map((entry) => relative(upstream, join(entry.parentPath, entry.name)).split("\\").join("/"))
  .filter((path) => path !== PIN_NAME)
  .sort();

let differing = 0;
for (const path of copies) {
  let atPin;
  try {
    atPin = execFileSync("git", ["-C", repo, "show", `${pin}:${path}`], { stdio: ["ignore", "pipe", "ignore"] });
  } catch {
    console.error(`${UPSTREAM_ROOT}/${path}: no such file at ${pin}`);
    differing += 1;
    continue;
  }
  if (!atPin.equals(readFileSync(join(upstream, path)))) {
    console.error(`${UPSTREAM_ROOT}/${path}: differs from ${path} at ${pin}`);
    differing += 1;
  }
}
if (differing > 0) {
  console.error(`Pin check failed: ${differing} of ${copies.length} upstream copies differ from ${pin}.`);
  process.exit(1);
}
console.log(`Pin check passed: ${copies.length} upstream copies equal Infinitary at ${pin}.`);
