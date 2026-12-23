// npm run engine:suite -- [--sum] [--only src/core/tasks] [--untouched]
// The engine's whole suite, one folder after the other and never two at once: each part is an `engine:test` of at
// most forty test files, whose results stay in `engine/node_modules/.cache/crew-suite/<tree>/`. Started again, it goes
// on after the last part that finished. It stops at the first part that ends without results, as one the guard ended
// does (guard.mjs). A changed `engine/` is another tree, with results of its own; the folder must be committed.
//   --sum        runs nothing: the numbers by folder, and every test that failed
//   --only       the folders whose path starts so
//   --untouched  runs the files with failures once more on Infinitary's own files, without Crew's words and patches

import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { ENGINE, filesUnder, git, isTree, makeTree, readArgs, root } from "./tree.mjs";

const MOST_FILES = 40;
/** Of Crew's own making, which an untouched copy needs to be installed and run: H00. */
const OWN_BUILD = ["package.json", "package-lock.json", "vitest.config.ts", "tsconfig.json", "types", "node_modules"];

const { sum, only = "", untouched } = readArgs(process.argv, ["sum", "untouched"]);
if (git(root, "status", "--porcelain", "--", "engine").trim()) throw new Error("engine/ has changes that are not committed: the results are kept by its tree");
const results = join(ENGINE, "node_modules/.cache/crew-suite", git(root, "rev-parse", "HEAD:engine").trim().slice(0, 12));
mkdirSync(results, { recursive: true });

/** Every part: its folder, and the files it runs. */
function parts() {
  const folders = new Map();
  for (const path of filesUnder(ENGINE, isTree)) {
    // What a test of the core finds in the window's folders is not taken as a test.
    if (!/^src\/(core|shared|crewHost)\/.*\.test\.tsx?$/.test(path)) continue;
    const [, area, inside, deeper] = path.split("/");
    const folder = area === "core" && deeper !== undefined ? `src/core/${inside}` : `src/${area}`;
    folders.set(folder, [...(folders.get(folder) ?? []), path]);
  }
  return [...folders].sort(([a], [b]) => (a < b ? -1 : 1)).flatMap(([folder, files]) =>
    Array.from({ length: Math.ceil(files.length / MOST_FILES) }, (_, at) => ({
      folder,
      name: `${folder.replaceAll("/", "-")}-${at + 1}`,
      files: files.slice(at * MOST_FILES, (at + 1) * MOST_FILES),
    })),
  );
}

const reportOf = (name) => join(results, `${name}.json`);
const read = (name) => (existsSync(reportOf(name)) ? JSON.parse(readFileSync(reportOf(name), "utf8")) : undefined);

/** Runs one part and says whether it came to its end. */
function run(name, files, tree) {
  const log = join(results, `${name}.log`);
  console.log(`${name}: ${files.length} files`);
  spawnSync(process.execPath, [fileURLToPath(new URL("./test.mjs", import.meta.url)), ...(tree ? ["--tree", tree] : []), "--report", reportOf(name), "--log", log, ...files], { stdio: "inherit" });
  const report = read(name);
  if (report) console.log(`   ${report.numPassedTests} passed, ${report.numFailedTests} failed, ${report.numPendingTests + report.numTodoTests} skipped`);
  else console.error(`stopped: ${name} ended without results; ${relative(root, log)} says how far it came. Start again to go on from it.`);
  return report !== undefined;
}

/** The files of a report that did not pass, by the path in the tree they ran in. */
function failedOf(report, files) {
  return report.testResults
    .filter(({ status }) => status !== "passed")
    .map(({ name, message, assertionResults }) => ({
      file: files.find((path) => name.endsWith(`/${path}`)) ?? name,
      failed: assertionResults.filter(({ status }) => status === "failed").map(({ fullName, failureMessages }) => ({ test: fullName, why: failureMessages[0]?.split("\n")[0] ?? "" })),
      why: message.split("\n")[0],
    }));
}

function showSum(chosen) {
  const rows = new Map();
  const failures = [];
  for (const { folder, name, files } of chosen) {
    const row = rows.get(folder) ?? { files: 0, passed: 0, failed: 0, skipped: 0, notLoaded: 0, unrun: 0 };
    rows.set(folder, row);
    row.files += files.length;
    const report = read(name);
    if (!report) {
      row.unrun += files.length;
      continue;
    }
    row.passed += report.numPassedTests;
    row.failed += report.numFailedTests;
    row.skipped += report.numPendingTests + report.numTodoTests;
    // Files that ran no test for want of something, which the counts of tests don't show.
    const broken = failedOf(report, files);
    row.notLoaded += broken.filter(({ failed }) => failed.length === 0).length;
    const seen = new Set(report.testResults.map(({ name: path }) => files.find((file) => path.endsWith(`/${file}`))));
    row.unrun += files.filter((file) => !seen.has(file)).length;
    const plain = read(`${name}.untouched`);
    const there = plain ? new Map(failedOf(plain, files).map((each) => [each.file, each])) : undefined;
    for (const { file, failed, why } of broken)
      for (const each of failed.length > 0 ? failed : [{ test: "the file did not load", why }]) {
        const also = there?.get(file);
        const same = also && (failed.length === 0 ? also.failed.length === 0 : also.failed.length === 0 || also.failed.some(({ test }) => test === each.test));
        failures.push(`${file}\n   ${each.test}\n   ${each.why}\n   on the untouched copy: ${there ? (same ? "fails too" : "passes") : "not run"}`);
      }
  }
  console.table(Object.fromEntries(rows));
  const total = [...rows.values()].reduce((all, row) => Object.fromEntries(Object.entries(row).map(([key, value]) => [key, (all[key] ?? 0) + value])), {});
  console.log("in all", total);
  if (failures.length > 0) console.log(`\n${failures.join("\n")}`);
}

function untouchedCopy() {
  const { dir, remove } = makeTree({ plain: true });
  for (const path of OWN_BUILD) {
    rmSync(join(dir, path), { recursive: true, force: true });
    // A clone where the disk can: the packages are most of a gigabyte.
    execFileSync("cp", ["-cR", join(ENGINE, path), join(dir, path)]);
  }
  execFileSync(process.execPath, ["scripts/generate-messages.ts", "--compiled"], { cwd: dir, stdio: "inherit" });
  return { dir, remove };
}

const chosen = parts().filter(({ folder }) => folder.startsWith(only));
if (sum) showSum(chosen);
else if (untouched) {
  const again = chosen.flatMap(({ name, files }) => {
    const report = read(name);
    const broken = report ? failedOf(report, files).map(({ file }) => file) : [];
    return broken.length > 0 && !read(`${name}.untouched`) ? [{ name: `${name}.untouched`, files: broken }] : [];
  });
  if (again.length > 0) {
    const { dir, remove } = untouchedCopy();
    try {
      process.exitCode = again.every(({ name, files }) => run(name, files, dir)) ? 0 : 1;
    } finally {
      remove();
    }
  }
} else process.exitCode = chosen.every(({ name, files }) => read(name) !== undefined || run(name, files)) ? 0 : 1;
