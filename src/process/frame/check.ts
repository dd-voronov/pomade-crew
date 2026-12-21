// The whole ported process checked against its upstream copy: the manifest, the exceptions list,
// the upstream folder and the ported roots agree, and every ported file differs from its upstream
// copy only as `compare.ts` allows.

import { comparePort } from "./compare.ts";
import {
  NOTICE_NAME,
  PIN_FILE,
  PORTED_ROOTS,
  UPSTREAM_OWN_FILES,
  UPSTREAM_ROOT,
  portedPathFor,
  upstreamCopyPath,
} from "./layout.ts";
import { type FileSource, type Finding, type ManifestRow, loadExceptions, loadManifest } from "./records.ts";

/** The files a cut and plumbing apply to: what TypeScript parses. */
const CODE_FILE = /\.(?:ts|tsx|mts|js|mjs)$/;

/** Every finding, in a fixed order: the manifest's and exceptions' own, then each file's. */
export function checkPortedProcess(files: FileSource): Finding[] {
  const manifest = loadManifest(files);
  const listed = loadExceptions(files);
  const findings: Finding[] = [...manifest.findings, ...listed.findings];

  if (!/^[0-9a-f]{40}\n$/.test(files.read(PIN_FILE) ?? "")) {
    findings.push({ file: PIN_FILE, message: "holds the pinned commit: 40 hex characters and a newline" });
  }
  const notice = files.read(`${UPSTREAM_ROOT}/${NOTICE_NAME}`);
  if (notice === undefined) findings.push({ file: UPSTREAM_ROOT, message: `has no ${NOTICE_NAME}` });

  const withPort = manifest.rows.filter((row): row is ManifestRow & { ported: string } => row.ported !== undefined);
  const byUpstream = new Map(manifest.rows.map((row) => [row.upstream, row]));

  const copies = files.list(UPSTREAM_ROOT).map((path) => path.slice(UPSTREAM_ROOT.length + 1));
  for (const copy of copies) {
    if (UPSTREAM_OWN_FILES.includes(copy)) continue;
    const row = byUpstream.get(copy);
    if (!row) findings.push({ file: upstreamCopyPath(copy), message: "upstream copy with no manifest row" });
    else if (row.ported === undefined) {
      findings.push({ file: upstreamCopyPath(copy), message: `upstream copy of a ${row.state} row with no ported file` });
    }
  }

  const portedPaths = new Set(withPort.map((row) => row.ported));
  for (const root of PORTED_ROOTS) {
    const held = files.list(root.crew.replace(/\/$/, ""));
    if (held.length === 0) continue;
    const rootNotice = `${root.crew}${NOTICE_NAME}`;
    if (files.read(rootNotice) !== notice) {
      findings.push({ file: rootNotice, message: `is a copy of ${UPSTREAM_ROOT}/${NOTICE_NAME}, Infinitary's MIT notice` });
    }
    for (const path of held) {
      if (path !== rootNotice && !portedPaths.has(path)) {
        findings.push({ file: path, message: "file in a ported root that no manifest row names" });
      }
    }
  }

  for (const exception of listed.exceptions) {
    const row = byUpstream.get(exception.file);
    if (exception.waitsFor !== undefined && row?.ported !== undefined) {
      findings.push({
        file: exception.source,
        message: `${exception.file} is ported now: the exception's "waitsFor" ${exception.waitsFor} goes`,
      });
    }
    if (exception.waitsFor === undefined && row?.ported === undefined) {
      findings.push({
        file: exception.source,
        message: `${exception.file} has no ported file: the exception names the task that ports it in "waitsFor"`,
      });
    }
  }

  for (const row of withPort) {
    if ((row.cut || row.plumbing || row.tools || row.words) && !CODE_FILE.test(row.upstream)) {
      findings.push({ file: row.source, message: `${row.upstream}: a plain file takes no cut, plumbing, tools or words; use the exceptions list` });
      continue;
    }
    const expectedPath = portedPathFor(row.upstream);
    if (row.ported !== expectedPath) {
      findings.push({
        file: row.source,
        message: `${row.upstream} is ported at ${expectedPath ?? "no ported root"}, not ${row.ported}`,
      });
      continue;
    }
    const upstreamText = files.read(upstreamCopyPath(row.upstream));
    const portedText = files.read(row.ported);
    if (upstreamText === undefined) {
      findings.push({ file: row.source, message: `${row.upstream}: the upstream copy ${upstreamCopyPath(row.upstream)} is missing` });
    }
    if (portedText === undefined) {
      findings.push({ file: row.source, message: `${row.upstream}: the ported file ${row.ported} is missing` });
    }
    if (upstreamText === undefined || portedText === undefined) continue;
    const exceptions = listed.exceptions.filter((exception) => exception.file === row.upstream);
    findings.push(...comparePort(row, upstreamText, portedText, exceptions));
  }
  return findings;
}

/** Findings as the test prints them: one block per finding, `file:line message`. */
export function formatFindings(findings: readonly Finding[]): string {
  return findings
    .map((finding) => `${finding.file}${finding.line === undefined ? "" : `:${finding.line}`} ${finding.message}`)
    .join("\n");
}
