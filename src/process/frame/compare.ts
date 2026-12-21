// The comparison of one ported file with its upstream copy. The upstream text becomes the port's
// expected text in six declared steps, and the ported file must equal it exactly:
//
// 1. the row's cut leaves out whole top-level statements (or string-free member lines of an import
//    or export-from), never part of a declaration;
// 2. the row's plumbing replaces lines at a module boundary or in a type-only declaration, none
//    carrying a string or a comment, on either side;
// 3. the row's tool data, when it has one, is appended: each tool's data fields copied from the
//    upstream copy as they are (`toolData.ts`);
// 4. the row's lifted words, when it has some, are appended: each text upstream writes inline in its
//    mechanism, copied from the upstream copy as it is (`liftedWords.ts`);
// 5. each exception of the exceptions list replaces its upstream text, found exactly once;
// 6. the word map rewrites every line.
//
// Any other difference fails, naming the ported file, its line and the upstream line.

import { applyWordMap } from "../wordMap.ts";
import type { Finding, ManifestRow, ProcessException } from "./records.ts";
import { fileSyntax } from "./syntax.ts";
import { liftedWordLines } from "./liftedWords.ts";
import { toolDataLines } from "./toolData.ts";

type Origin = "upstream" | "plumbing" | "tool-data" | "lifted-words" | "exception";
type Line = { readonly text: string; readonly origin: Origin; readonly upstreamLine?: number };

/** How long an excerpt of a differing line the check prints. */
const EXCERPT = 70;
/** How many differing places one file reports. */
const MAX_HUNKS = 12;

function isBlank(text: string): boolean {
  return text.trim() === "";
}

function cutLines(row: ManifestRow, upstreamText: string, findings: Finding[]): Set<number> {
  const cut = new Set<number>();
  if (!row.cut) return cut;
  const upstreamLines = upstreamText.split("\n");
  let previousEnd = 0;
  for (const [from, to] of row.cut.lines) {
    if (from < 1 || to < from || to > upstreamLines.length || from <= previousEnd) {
      findings.push({
        file: row.source,
        message: `${row.upstream}: cut range [${from}, ${to}] is not inside the file's ${upstreamLines.length} lines in ascending order`,
      });
      continue;
    }
    for (let line = from; line <= to; line += 1) cut.add(line);
    previousEnd = to;
  }
  const syntax = fileSyntax(row.upstream, upstreamText);
  const owned = new Set<number>();
  for (const statement of syntax.statements) {
    const lines: number[] = [];
    for (let line = statement.start; line <= statement.end; line += 1) {
      owned.add(line);
      if (!isBlank(upstreamLines[line - 1] ?? "")) lines.push(line);
    }
    const taken = lines.filter((line) => cut.has(line));
    if (taken.length === 0 || taken.length === lines.length) continue;
    const partialAllowed = statement.moduleBoundary && taken.every((line) => !syntax.textLines.has(line));
    if (!partialAllowed) {
      findings.push({
        file: row.source,
        line: taken[0] ?? statement.start,
        message: `${row.upstream}: the cut takes part of the statement at upstream lines ${statement.start}-${statement.end}; a cut takes whole statements, or string-free member lines of an import or export-from`,
      });
    }
  }
  for (const line of cut) {
    if (!owned.has(line) && !isBlank(upstreamLines[line - 1] ?? "")) {
      findings.push({
        file: row.source,
        line,
        message: `${row.upstream}: the cut takes upstream line ${line}, which belongs to no statement`,
      });
    }
  }
  return cut;
}

function applyPlumbing(row: ManifestRow, upstreamText: string, lines: Line[], findings: Finding[]): Line[] {
  if (!row.plumbing) return lines;
  const syntax = fileSyntax(row.upstream, upstreamText);
  let current = lines;
  for (const entry of row.plumbing) {
    const starts: number[] = [];
    for (let index = 0; index + entry.upstream.length <= current.length; index += 1) {
      if (
        entry.upstream.every((text, offset) => {
          const line = current[index + offset];
          return line?.origin === "upstream" && line.text === text;
        })
      ) {
        starts.push(index);
      }
    }
    if (starts.length !== 1) {
      findings.push({
        file: row.source,
        message: `${row.upstream}: plumbing "${entry.upstream[0] ?? ""}" is found ${starts.length} times, not once`,
      });
      continue;
    }
    const start = starts[0] ?? 0;
    for (const line of current.slice(start, start + entry.upstream.length)) {
      const at = line.upstreamLine ?? 0;
      if (!syntax.boundaryLines.has(at) || syntax.textLines.has(at)) {
        findings.push({
          file: row.source,
          line: at,
          message: `${row.upstream}: plumbing replaces upstream line ${at}, which is not a string-free import, export-from or type-only line: "${line.text.trim()}"`,
        });
      }
    }
    current = [
      ...current.slice(0, start),
      ...entry.ported.map((text): Line => ({ text, origin: "plumbing" })),
      ...current.slice(start + entry.upstream.length),
    ];
  }
  return current;
}

function countOccurrences(text: string, part: string): number {
  let count = 0;
  for (let at = text.indexOf(part); at !== -1; at = text.indexOf(part, at + 1)) count += 1;
  return count;
}

function applyException(exception: ProcessException, lines: Line[], findings: Finding[]): Line[] {
  const joined = lines.map((line) => line.text).join("\n");
  const count = countOccurrences(joined, exception.upstream);
  if (count !== 1) {
    findings.push({
      file: exception.source,
      message: `${exception.file}: the exception's upstream text is found ${count} times, not once: "${exception.upstream.slice(0, EXCERPT)}"`,
    });
    return lines;
  }
  const offset = joined.indexOf(exception.upstream);
  const end = offset + exception.upstream.length;
  let first = 0;
  let firstColumn = 0;
  let last = 0;
  let lastColumn = 0;
  let position = 0;
  lines.forEach((line, index) => {
    const lineEnd = position + line.text.length;
    if (position <= offset && offset <= lineEnd) {
      first = index;
      firstColumn = offset - position;
    }
    if (position <= end && end <= lineEnd) {
      last = index;
      lastColumn = end - position;
    }
    position = lineEnd + 1;
  });
  const before = lines[first]?.text.slice(0, firstColumn) ?? "";
  const after = lines[last]?.text.slice(lastColumn) ?? "";
  const replaced = `${before}${exception.crew}${after}`
    .split("\n")
    .map((text): Line => ({ text, origin: "exception" }));
  return [...lines.slice(0, first), ...replaced, ...lines.slice(last + 1)];
}

/** The port's expected text, line by line, with what is wrong in the row's declarations. */
export function expectedPort(
  row: ManifestRow,
  upstreamText: string,
  exceptions: readonly ProcessException[],
): { lines: Line[]; findings: Finding[] } {
  const findings: Finding[] = [];
  const cut = cutLines(row, upstreamText, findings);
  let lines = upstreamText
    .split("\n")
    .map((text, index): Line => ({ text, origin: "upstream", upstreamLine: index + 1 }))
    .filter((line) => !cut.has(line.upstreamLine ?? 0));
  lines = applyPlumbing(row, upstreamText, lines, findings);
  const appended = [
    ...toolDataLines(row, upstreamText, cut, findings).map(
      ({ text, upstreamLine }): Line => ({ text, origin: "tool-data", ...(upstreamLine !== undefined ? { upstreamLine } : {}) }),
    ),
    ...liftedWordLines(row, upstreamText, cut, findings).map(
      ({ text, upstreamLine }): Line => ({ text, origin: "lifted-words", ...(upstreamLine !== undefined ? { upstreamLine } : {}) }),
    ),
  ];
  if (appended.length > 0) {
    // Before the file's last newline, so the file still ends with one.
    const end = lines.at(-1)?.text === "" ? lines.length - 1 : lines.length;
    lines = [...lines.slice(0, end), ...appended, ...lines.slice(end)];
  }
  for (const exception of exceptions) lines = applyException(exception, lines, findings);
  lines = lines.map((line) => ({ ...line, text: applyWordMap(line.text) }));
  return { lines, findings };
}

/** The expected text of a port, for writing a ported file from its row. */
export function renderPort(
  row: ManifestRow,
  upstreamText: string,
  exceptions: readonly ProcessException[],
): { text: string; findings: Finding[] } {
  const { lines, findings } = expectedPort(row, upstreamText, exceptions);
  return { text: lines.map((line) => line.text).join("\n"), findings };
}

type Op = { readonly kind: "same" | "expected" | "ported"; readonly expected: number; readonly ported: number };

/** A line diff: the longest common subsequence, after the common head and tail are set aside. */
function diffLines(expected: readonly string[], ported: readonly string[]): Op[] {
  let head = 0;
  while (head < expected.length && head < ported.length && expected[head] === ported[head]) head += 1;
  let tail = 0;
  while (
    tail < expected.length - head &&
    tail < ported.length - head &&
    expected[expected.length - 1 - tail] === ported[ported.length - 1 - tail]
  ) {
    tail += 1;
  }
  const a = expected.slice(head, expected.length - tail);
  const b = ported.slice(head, ported.length - tail);
  const width = b.length + 1;
  const table = new Uint32Array((a.length + 1) * width);
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      table[i * width + j] =
        a[i] === b[j]
          ? (table[(i + 1) * width + j + 1] ?? 0) + 1
          : Math.max(table[(i + 1) * width + j] ?? 0, table[i * width + j + 1] ?? 0);
    }
  }
  const ops: Op[] = [];
  for (let k = 0; k < head; k += 1) ops.push({ kind: "same", expected: k, ported: k });
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      ops.push({ kind: "same", expected: head + i, ported: head + j });
      i += 1;
      j += 1;
    } else if (j < b.length && (i >= a.length || (table[i * width + j + 1] ?? 0) >= (table[(i + 1) * width + j] ?? 0))) {
      ops.push({ kind: "ported", expected: head + i, ported: head + j });
      j += 1;
    } else {
      ops.push({ kind: "expected", expected: head + i, ported: head + j });
      i += 1;
    }
  }
  for (let k = 0; k < tail; k += 1) {
    ops.push({ kind: "same", expected: expected.length - tail + k, ported: ported.length - tail + k });
  }
  return ops;
}

/** Both lines around where they first differ. */
function excerpts(expected: string, ported: string): { expected: string; ported: string } {
  let at = 0;
  while (at < expected.length && at < ported.length && expected[at] === ported[at]) at += 1;
  const from = Math.max(0, at - Math.floor(EXCERPT / 3));
  const cut = (text: string): string =>
    `${from > 0 ? "…" : ""}${text.slice(from, from + EXCERPT)}${text.length > from + EXCERPT ? "…" : ""}`;
  return { expected: cut(expected), ported: cut(ported) };
}

/**
 * Every difference between a ported file and its upstream copy that the row's cut and plumbing,
 * the file's exceptions and the word map do not account for.
 */
export function comparePort(
  row: ManifestRow & { readonly ported: string },
  upstreamText: string,
  portedText: string,
  exceptions: readonly ProcessException[],
): Finding[] {
  const expected = expectedPort(row, upstreamText, exceptions);
  if (expected.findings.length > 0) return expected.findings;
  const expectedTexts = expected.lines.map((line) => line.text);
  const portedTexts = portedText.split("\n");
  const findings: Finding[] = [];
  const ops = diffLines(expectedTexts, portedTexts);
  let index = 0;
  while (index < ops.length && findings.length < MAX_HUNKS) {
    if (ops[index]?.kind === "same") {
      index += 1;
      continue;
    }
    const hunk: Op[] = [];
    while (index < ops.length && ops[index]?.kind !== "same") {
      const op = ops[index];
      if (op) hunk.push(op);
      index += 1;
    }
    const missing = hunk.filter((op) => op.kind === "expected");
    const extra = hunk.filter((op) => op.kind === "ported");
    const firstMissing = missing[0];
    const firstExtra = extra[0];
    const portedLine = (firstExtra ?? firstMissing)?.ported ?? 0;
    const upstreamLine = firstMissing ? expected.lines[firstMissing.expected]?.upstreamLine : undefined;
    const where = upstreamLine === undefined ? "" : ` (upstream ${row.upstream}:${upstreamLine})`;
    let detail: string;
    if (firstMissing && firstExtra) {
      const shown = excerpts(expectedTexts[firstMissing.expected] ?? "", portedTexts[firstExtra.ported] ?? "");
      detail = `changed beyond the word map, plumbing and exceptions${where}\n  expected: ${shown.expected}\n  ported:   ${shown.ported}`;
    } else if (firstMissing) {
      detail = `${missing.length} upstream line(s) missing${where}\n  expected: ${(expectedTexts[firstMissing.expected] ?? "").slice(0, EXCERPT)}`;
    } else {
      detail = `${extra.length} line(s) not in upstream\n  ported:   ${(portedTexts[firstExtra?.ported ?? 0] ?? "").slice(0, EXCERPT)}`;
    }
    findings.push({ file: row.ported, line: portedLine + 1, message: detail });
  }
  if (findings.length > 0) return findings;

  const portedSyntax = fileSyntax(row.ported, portedText);
  expected.lines.forEach((line, lineIndex) => {
    const at = lineIndex + 1;
    if (line.origin === "plumbing" && (!portedSyntax.boundaryLines.has(at) || portedSyntax.textLines.has(at))) {
      findings.push({
        file: row.ported,
        line: at,
        message: `plumbing line is not a string-free import, export-from or type-only line: "${line.text.trim()}"`,
      });
    }
  });
  return findings;
}
