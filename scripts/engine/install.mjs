// npm run engine:install
// Installs the packages of `engine/` from its lockfile, without their install scripts, lays Infinitary's changes over
// those it changes (`engine/patches/`), and compiles the message catalogs the core imports. Does nothing when all of
// it was done for the same files already, so the build and the tests call it first.

import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { ENGINE, filesUnder } from "./tree.mjs";

const STAMP = join(ENGINE, "node_modules/.crew-installed");
const PACKAGE_PATCHES = join(ENGINE, "patches");

function applyPackagePatches() {
  const { packages } = JSON.parse(readFileSync(join(ENGINE, "package-lock.json"), "utf8"));
  for (const file of readdirSync(PACKAGE_PATCHES).sort()) {
    const [, name, version] = /^(.+)@(.+)\.patch$/.exec(file);
    const folders = Object.entries(packages).filter(([path, each]) => path.endsWith(`node_modules/${name.replace("__", "/")}`) && each.version === version);
    if (folders.length === 0) throw new Error(`engine/patches/${file} is for a package that is not installed`);
    for (const [path] of folders) {
      const folder = join(ENGINE, path);
      // Kept from finding this repository, git reads the patch's paths from the package's folder.
      const { status, stderr } = spawnSync("git", ["apply", "--whitespace=nowarn", join(PACKAGE_PATCHES, file)], { cwd: folder, encoding: "utf8", env: { ...process.env, GIT_CEILING_DIRECTORIES: dirname(folder) } });
      if (status !== 0) throw new Error(`${file} does not apply in ${path}:\n${stderr}`);
    }
  }
}

function digest(paths) {
  const hash = createHash("sha256");
  for (const path of paths) hash.update(path).update("\0").update(readFileSync(join(ENGINE, path)));
  return hash.digest("hex");
}

export function installEngine() {
  const packagesNow = digest(["package.json", "package-lock.json", ...filesUnder(PACKAGE_PATCHES).map((path) => `patches/${path}`)]);
  const wordsNow = digest(["scripts/generate-messages.ts", ...filesUnder(join(ENGINE, "src/shared/i18n"), (path) => !path.startsWith("translations") && !path.endsWith(".generated.ts")).map((path) => `src/shared/i18n/${path}`)]);
  const [packagesThen, wordsThen] = existsSync(STAMP) ? readFileSync(STAMP, "utf8").trim().split("\n") : [];
  if (packagesThen !== packagesNow) {
    console.log("engine: installing its packages");
    // Also where NODE_ENV says production, as after Crew's own screens were built: the patches and the build need all of them.
    execFileSync("npm", ["ci", "--include=dev", "--ignore-scripts", "--no-audit", "--no-fund"], { cwd: ENGINE, stdio: "inherit" });
    applyPackagePatches();
  }
  if (packagesThen !== packagesNow || wordsThen !== wordsNow || !existsSync(join(ENGINE, "src/shared/i18n/messages.generated.ts"))) {
    execFileSync(process.execPath, ["scripts/generate-messages.ts", "--compiled"], { cwd: ENGINE, stdio: "inherit" });
    writeFileSync(STAMP, `${packagesNow}\n${wordsNow}\n`);
  }
}

if (import.meta.main) installEngine();
