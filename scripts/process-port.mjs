// Ports upstream files through the frame (docs/ARCHITECTURE.md, "Ported process"): for each upstream
// path given, copies the file at the pinned commit into the upstream folder when it is not there yet,
// then writes its ported file from the upstream copy, its manifest row and the exceptions list.
//
//   npm run process:port -- <upstream path>... [--repo <Infinitary checkout>]
//   npm run process:port -- --all    (every row with a ported file, after a change to the map)
//
// The checkout comes from --repo, else INFINITARY_REPO, else ../Infinitary beside this repo; it is
// only read, with `git show <pin>:<path>`.

import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { renderPort } from "../src/process/frame/compare.ts";
import { diskFiles } from "../src/process/frame/diskFiles.ts";
import { NOTICE_NAME, PIN_FILE, PORTED_ROOTS, UPSTREAM_ROOT, upstreamCopyPath } from "../src/process/frame/layout.ts";
import { loadExceptions, loadManifest } from "../src/process/frame/records.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const paths = [];
let repoArg;
let all = false;
for (let index = 2; index < process.argv.length; index += 1) {
  const arg = process.argv[index];
  if (arg === "--repo") {
    index += 1;
    repoArg = process.argv[index];
  } else if (arg === "--all") all = true;
  else paths.push(arg);
}
const repo = resolve(root, repoArg ?? process.env.INFINITARY_REPO ?? "../Infinitary");
const pin = readFileSync(join(root, PIN_FILE), "utf8").trim();
const files = diskFiles(root);
const { rows, findings: manifestFindings } = loadManifest(files);
if (all) paths.push(...rows.filter((row) => row.ported !== undefined).map((row) => row.upstream));
if (paths.length === 0) {
  console.error("usage: npm run process:port -- <upstream path>... | --all [--repo <Infinitary checkout>]");
  process.exit(2);
}
const { exceptions, findings: exceptionFindings } = loadExceptions(files);
for (const finding of [...manifestFindings, ...exceptionFindings]) console.error(`${finding.file} ${finding.message}`);

let failed = manifestFindings.length + exceptionFindings.length > 0;
for (const path of paths) {
  const row = rows.find((candidate) => candidate.upstream === path);
  if (!row?.ported) {
    console.error(`${path}: no manifest row with a ported file; add the row first`);
    failed = true;
    continue;
  }
  const copy = join(root, upstreamCopyPath(path));
  if (!existsSync(copy)) {
    if (!existsSync(repo)) {
      console.error(`${path}: no upstream copy, and no Infinitary checkout at ${repo} to take it from`);
      failed = true;
      continue;
    }
    mkdirSync(dirname(copy), { recursive: true });
    writeFileSync(copy, execFileSync("git", ["-C", repo, "show", `${pin}:${path}`]));
    console.log(`copied ${path} at ${pin.slice(0, 9)} into ${UPSTREAM_ROOT}/`);
  }
  const rendered = renderPort(
    row,
    readFileSync(copy, "utf8"),
    exceptions.filter((exception) => exception.file === path && exception.waitsFor === undefined),
  );
  if (rendered.findings.length > 0) {
    for (const finding of rendered.findings) console.error(`${finding.file}${finding.line ? `:${finding.line}` : ""} ${finding.message}`);
    failed = true;
    continue;
  }
  mkdirSync(dirname(join(root, row.ported)), { recursive: true });
  writeFileSync(join(root, row.ported), rendered.text);
  const portedRoot = PORTED_ROOTS.find((candidate) => row.ported?.startsWith(candidate.crew));
  if (portedRoot && !existsSync(join(root, portedRoot.crew, NOTICE_NAME))) {
    copyFileSync(join(root, UPSTREAM_ROOT, NOTICE_NAME), join(root, portedRoot.crew, NOTICE_NAME));
  }
  console.log(`wrote ${row.ported}`);
}
process.exit(failed ? 1 : 0);
