// npm run engine:suite -- [--sum] [--only src/core/tasks,src/shared] [--on] [--workers 1] [--untouched] [--from <tree> --but <file,file>]
// The engine's whole suite, in runs of a few dozen files and never two at once. Each run is an `engine:test` of
// about two and a half minutes, with a pause after it in which another worktree's run gets its turn. Every file's
// result is written down as its run ends, in `engine/node_modules/.cache/crew-suite/<tree>/`, so a suite that was
// stopped goes on where it was. The folders that tell most about Crew's crew come first, those of parts Crew has
// switched off last. A run that held too much memory (guard.mjs) is tried again with one file at a time, as is the
// rest of its folder, whose tests start the whole engine; then in halves. A changed `engine/` is another tree, with
// results of its own; the folder must be committed.
//   --sum        runs nothing: the numbers by folder, and every test that failed
//   --only       the files whose path starts with one of these
//   --on         without the folders of the parts Crew has switched off
//   --workers    how many files run at once in a run: 3 when omitted
//   --untouched  runs the files with failures once more on Infinitary's own files, without Crew's words and patches
//   --from       takes over the results of another tree, but for the files --but names, which run again: for a change
//                that can reach no other file

import { execFileSync, spawn } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";

import { engineWords } from "./engineWords.ts";
import { ENGINE, filesUnder, git, isTree, makeTree, readArgs, root } from "./tree.mjs";

const RUN_SECONDS = 150;
const FIRST_FILES = 15;
const MOST_FILES = 60;
/** Longer than another run takes to see that its turn has come. */
const PAUSE_MS = 3000;
/** How often a single file is tried when the machine, not the file, ended its run. */
const TRIES = 5;
/** How guard.mjs begins its word on a run that held more memory than one may. */
const TOO_MUCH = "it holds";
/** Of Crew's own making, which an untouched copy needs to be installed and run: H00. */
const OWN_BUILD = ["package.json", "package-lock.json", "vitest.config.ts", "tsconfig.json", "types", "node_modules"];

/** What Crew's crew stands on. */
const FIRST = ["orchestrator", "tasks", "storage", "knowledge", "workspace", "session", "claude", "runbooks", "decisions", "policy"].map((name) => `src/core/${name}`).concat("src/shared");
/** Parts Crew has switched off, by its policy or by what its host does not give. */
const OFF = ["devices", "connection", "placed", "homeMove", "call", "tailscale", "standby", "integrations", "secrets", "antigravity", "cardLinks", "usageReport"].map((name) => `src/core/${name}`);

const { sum, on, workers = "3", only = "", untouched, from, but = "" } = readArgs(process.argv, ["sum", "on", "untouched"]);
if (git(root, "status", "--porcelain", "--", "engine").trim()) throw new Error("engine/ has changes that are not committed: the results are kept by its tree");
const cache = join(ENGINE, "node_modules/.cache/crew-suite");
const results = join(cache, git(root, "rev-parse", "HEAD:engine").trim().slice(0, 12));
mkdirSync(results, { recursive: true });

const LEDGER = "files.jsonl";
const UNTOUCHED = "untouched.jsonl";
const isTest = (path) => /^src\/(core|shared|crewHost)\/.*\.test\.tsx?$/.test(path);
const folderOf = (path) => {
  const [, area, inside, deeper] = path.split("/");
  return area === "core" && deeper !== undefined ? `src/core/${inside}` : `src/${area}`;
};
const place = (folder) => (FIRST.includes(folder) ? FIRST.indexOf(folder) : OFF.includes(folder) ? FIRST.length + 1 + OFF.indexOf(folder) : FIRST.length);
const isChosen = (path) => only.split(",").some((start) => path.startsWith(start)) && !(on && OFF.includes(folderOf(path)));
const files = filesUnder(ENGINE, isTree)
  .filter((path) => isTest(path) && isChosen(path))
  .sort((a, b) => place(folderOf(a)) - place(folderOf(b)));

/** The last result written down of each file. */
function read(ledger, folder = results) {
  const path = join(folder, ledger);
  if (!existsSync(path)) return new Map();
  return new Map(readFileSync(path, "utf8").trim().split("\n").filter(Boolean).map((line) => JSON.parse(line)).map((each) => [each.file, each]));
}
const write = (ledger, rows) => appendFileSync(join(results, ledger), rows.map((row) => `${JSON.stringify(row)}\n`).join(""));

/** Each file's result in a report of vitest's. A file no group of tests takes is in none. */
function resultsOf(report, asked) {
  const rows = new Map(asked.map((file) => [file, { file, passed: 0, failed: 0, skipped: 0, failures: [], unrun: "no group of the engine's tests takes it" }]));
  for (const { name, status, message, assertionResults } of report.testResults) {
    const row = rows.get(asked.find((file) => name.endsWith(`/${file}`)));
    if (!row) continue;
    delete row.unrun;
    for (const { status: how, fullName, failureMessages } of assertionResults) {
      if (how === "passed") row.passed += 1;
      else if (how === "failed") {
        row.failed += 1;
        row.failures.push({ test: fullName, why: (failureMessages[0] ?? "").slice(0, 1500) });
      } else row.skipped += 1;
    }
    if (status === "failed" && !assertionResults.some(({ status: how }) => how === "failed")) row.notLoaded = (message || "no word of why").slice(0, 1500);
  }
  return [...rows.values()];
}

/** One run. Gives its report, or what ended it. */
async function run(asked, tree, atOnce = workers) {
  const [report, log] = [join(results, "last.json"), join(results, "last.log")];
  rmSync(report, { force: true });
  const child = spawn(process.execPath, [fileURLToPath(new URL("./test.mjs", import.meta.url)), ...(tree ? ["--tree", tree] : []), "--report", report, "--log", log, "--workers", atOnce, ...asked], { stdio: ["ignore", "inherit", "pipe"] });
  let said = "";
  child.stderr.on("data", (chunk) => (said += chunk));
  const code = await new Promise((resolve) => child.once("close", resolve));
  if (existsSync(report)) return { report: JSON.parse(readFileSync(report, "utf8")), seconds: seconds(log) };
  const ended = /run ended: (.*)/.exec(said)?.[1];
  return { ended: ended ?? `it ended with ${code} and no report: ${readFileSync(log, "utf8").slice(-600)}`, byMachine: ended !== undefined && !ended.startsWith(TOO_MUCH), tooMuch: ended?.startsWith(TOO_MUCH) };
}

/** How long the tests themselves took, without the wait for a turn. */
function seconds(log) {
  const [, minutes = "0", rest = "0"] = /Duration\S*\s+\S*?(?:(\d+)m\s*)?([\d.]+)s/.exec(readFileSync(log, "utf8").replace(/\u001b\[\d+m/g, "")) ?? [];
  return Number(minutes) * 60 + Number(rest);
}

/** Runs the files in their order, in as many runs as fit the time. */
async function runAll(asked, ledger, tree, nameIn = (file) => file) {
  const waiting = [...asked];
  let count = FIRST_FILES;
  let tries = 0;
  /** The folder whose files run one at a time. */
  let heavy;
  while (waiting.length > 0) {
    const some = waiting.slice(0, count);
    const where = [...new Set(some.map(folderOf))].join(", ");
    const { report, seconds: took, ended, byMachine, tooMuch } = await run(some.map(nameIn), tree, folderOf(some[0]) === heavy ? "1" : workers);
    if (report) {
      const rows = resultsOf(report, some.map(nameIn)).map((row, at) => ({ ...row, file: some[at] }));
      write(ledger, rows);
      waiting.splice(0, some.length);
      const all = (key) => rows.reduce((total, row) => total + row[key], 0);
      console.log(`${where}: ${some.length} files in ${Math.round(took)} s, ${all("passed")} passed, ${all("failed")} failed, ${all("skipped")} skipped, ${rows.filter(({ notLoaded }) => notLoaded).length} not loaded; ${waiting.length} files to go`);
      count = Math.max(1, Math.min(MOST_FILES, count * 2, Math.round((some.length * RUN_SECONDS) / Math.max(took, 1))));
      tries = 0;
    } else if (tooMuch && workers !== "1" && folderOf(some[0]) !== heavy) {
      heavy = folderOf(some[0]);
      console.log(`${where}: ${some.length} files gave no result, now one at a time: ${ended.split("\n")[0]}`);
    } else if (some.length > 1) {
      console.log(`${where}: ${some.length} files gave no result, now in halves: ${ended.split("\n")[0]}`);
      count = Math.ceil(some.length / 2);
    } else if (byMachine && (tries += 1) < TRIES) {
      console.log(`${some[0]} waits a minute: ${ended}`);
      await sleep(60_000);
    } else {
      if (byMachine) throw new Error(`stopped at ${some[0]}: ${ended}. Start again to go on from it.`);
      write(ledger, [{ file: some[0], passed: 0, failed: 0, skipped: 0, failures: [], unrun: ended }]);
      waiting.shift();
      tries = 0;
      console.log(`${some[0]} gives no result alone: ${ended.split("\n")[0]}`);
    }
    await sleep(PAUSE_MS);
  }
}

const isBroken = (row) => row.failed > 0 || row.notLoaded !== undefined;

function showSum() {
  const [ledger, plain] = [read(LEDGER), read(UNTOUCHED)];
  const rows = {};
  const total = { files: 0, passed: 0, failed: 0, skipped: 0, notLoaded: 0, unrun: 0 };
  const told = [];
  for (const file of files) {
    const row = (rows[folderOf(file)] ??= { ...Object.fromEntries(Object.keys(total).map((key) => [key, 0])) });
    const result = ledger.get(file);
    const add = (key, count) => {
      row[key] += count;
      total[key] += count;
    };
    add("files", 1);
    if (!result || result.unrun) {
      add("unrun", 1);
      if (result) told.push(`${file}\n   not run: ${result.unrun}`);
      continue;
    }
    for (const key of ["passed", "failed", "skipped"]) add(key, result[key]);
    if (result.notLoaded) add("notLoaded", 1);
    const there = plain.get(file);
    const before = (test) => {
      if (!there) return "not run";
      if (there.unrun) return "gave no result";
      if (there.notLoaded) return "does not load";
      if (test === undefined) return "loads";
      return there.failures.some((each) => engineWords(each.test) === test) ? "fails too" : "passes";
    };
    const short = (why) => why.split("\n").slice(0, 3).join(" ").slice(0, 400);
    if (result.notLoaded) told.push(`${file}\n   did not load: ${short(result.notLoaded)}\n   on the untouched copy: ${before()}`);
    for (const { test, why } of result.failures) told.push(`${file}\n   ${test}\n   ${short(why)}\n   on the untouched copy: ${before(test)}`);
  }
  console.table(rows);
  console.log("in all", total);
  if (told.length > 0) console.log(`\n${told.join("\n")}`);
}

/** Infinitary's own files with H00's packages, and by what name each file of ours goes there. */
function untouchedCopy() {
  const { dir, remove } = makeTree({ plain: true });
  for (const path of OWN_BUILD) {
    rmSync(join(dir, path), { recursive: true, force: true });
    // A clone where the disk can: the packages are most of a gigabyte.
    execFileSync("cp", ["-cR", join(ENGINE, path), join(dir, path)]);
  }
  execFileSync(process.execPath, ["scripts/generate-messages.ts", "--compiled"], { cwd: dir, stdio: "inherit" });
  const names = new Map(filesUnder(dir, isTree).filter(isTest).map((path) => [engineWords(path), path]));
  return { dir, remove, names };
}

if (sum) showSum();
else if (from) {
  const again = new Set(but.split(",").filter(Boolean));
  for (const file of again) if (!files.includes(file)) throw new Error(`no test file ${file}`);
  for (const ledger of [LEDGER, UNTOUCHED]) {
    const have = read(ledger);
    write(ledger, [...read(ledger, join(cache, from)).values()].filter(({ file }) => !again.has(file) && !have.has(file)));
  }
  console.log(`${results} has the results of ${from} but for ${again.size} files`);
} else if (untouched) {
  const plain = read(UNTOUCHED);
  const again = [...read(LEDGER).values()].filter((row) => isBroken(row) && isChosen(row.file) && !plain.has(row.file)).map(({ file }) => file);
  if (again.length > 0) {
    const { dir, remove, names } = untouchedCopy();
    try {
      // A file of a patch's own is not there.
      await runAll(again.filter((file) => names.has(file)), UNTOUCHED, dir, (file) => names.get(file));
    } finally {
      remove();
    }
  }
} else {
  const done = read(LEDGER);
  await runAll(files.filter((file) => !done.has(file)), LEDGER);
}
