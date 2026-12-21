// The manifest and the exceptions list as the frame reads them: one JSON file per ported area in
// each folder, collected by listing it, so parallel ports each add a file instead of editing one.

import { EXCEPTIONS_DIR, MANIFEST_DIR } from "./layout.ts";

/** What the frame reads files through: the repo on disk, or an in-memory set in tests. */
export type FileSource = {
  /** The file's text, or `undefined` when there is none. */
  read(path: string): string | undefined;
  /** Every file under `dir`, recursively, as repo-relative paths; `[]` for a missing folder. */
  list(dir: string): string[];
};

/** A problem the check reports: where it is and what is wrong. */
export type Finding = { readonly file: string; readonly line?: number; readonly message: string };

export type PortState = "ported" | "waiting" | "not-ported";

/** Upstream lines left out of a port, as inclusive 1-based ranges of the upstream file. */
export type Cut = { readonly lines: readonly (readonly [number, number])[]; readonly why: string };

/**
 * Lines replaced at a module boundary: `upstream` lines, found together once in the cut upstream
 * file, become `ported` lines. Only import and export-from lines and type-only declarations
 * qualify, and none may carry a string or a comment (`plumbing.ts`).
 */
export type Plumbing = {
  readonly upstream: readonly string[];
  readonly ported: readonly string[];
  readonly why: string;
};

/**
 * The tool data a ported file ends with (`toolData.ts`): every tool the upstream file declares,
 * but those `leave` names by the upstream line their declaring call starts on, each with why.
 */
export type ToolData = {
  readonly why: string;
  readonly leave?: readonly { readonly line: number; readonly why: string }[];
};

/** One text a row lifts (`liftedWords.ts`): its name, the upstream line its expression starts on, its inputs. */
export type LiftedWord = {
  readonly name: string;
  readonly line: number;
  /** What the expression reads from the code around it, each as `name: Type`. */
  readonly inputs: readonly string[];
};

/**
 * The lifted words a ported file ends with (`liftedWords.ts`): texts an agent reads that upstream
 * writes inline in its mechanism, and the ones `leave` names by upstream line, each with why.
 */
export type LiftedWords = {
  readonly why: string;
  readonly lift: readonly LiftedWord[];
  readonly leave?: readonly { readonly line: number; readonly why: string }[];
};

export type ManifestRow = {
  readonly upstream: string;
  readonly state: PortState;
  /** The ported file, for `ported` rows and `waiting` rows already ported but locked. */
  readonly ported?: string;
  /** Why a row is waiting or not ported. */
  readonly reason?: string;
  readonly cut?: Cut;
  readonly plumbing?: readonly Plumbing[];
  readonly tools?: ToolData;
  readonly words?: LiftedWords;
  /** The manifest file that holds the row. */
  readonly source: string;
};

export type ProcessException = {
  /** The upstream path of the file the exception applies to. */
  readonly file: string;
  /** Upstream text, found exactly once in the file after its cut and plumbing. */
  readonly upstream: string;
  /** What Crew holds in its place. */
  readonly crew: string;
  readonly reason: string;
  /** The task that ports the file, while it is not ported yet. */
  readonly waitsFor?: string;
  readonly source: string;
};

const STATES: readonly PortState[] = ["ported", "waiting", "not-ported"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function jsonFiles(files: FileSource, dir: string): string[] {
  return files.list(dir).filter((path) => path.endsWith(".json")).sort();
}

function parseJson(files: FileSource, path: string, findings: Finding[]): unknown {
  try {
    return JSON.parse(files.read(path) ?? "") as unknown;
  } catch (error) {
    findings.push({ file: path, message: `not valid JSON: ${(error as Error).message}` });
    return undefined;
  }
}

function readCut(value: unknown): Cut | undefined {
  if (!isRecord(value) || typeof value.why !== "string" || value.why.trim() === "") return undefined;
  const lines = value.lines;
  if (!Array.isArray(lines) || lines.length === 0) return undefined;
  const ranges: [number, number][] = [];
  for (const range of lines) {
    if (!Array.isArray(range) || range.length !== 2) return undefined;
    const [from, to] = range as unknown[];
    if (!Number.isInteger(from) || !Number.isInteger(to)) return undefined;
    ranges.push([from as number, to as number]);
  }
  return { lines: ranges, why: value.why };
}

function readPlumbing(value: unknown): Plumbing[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const entries: Plumbing[] = [];
  for (const entry of value) {
    if (!isRecord(entry) || !isStringArray(entry.upstream) || !isStringArray(entry.ported)) return undefined;
    if (typeof entry.why !== "string" || entry.why.trim() === "" || entry.upstream.length === 0) return undefined;
    entries.push({ upstream: entry.upstream, ported: entry.ported, why: entry.why });
  }
  return entries;
}

function readTools(value: unknown): ToolData | undefined {
  if (!isRecord(value) || typeof value.why !== "string" || value.why.trim() === "") return undefined;
  if (value.leave === undefined) return { why: value.why };
  if (!Array.isArray(value.leave)) return undefined;
  const leave: { line: number; why: string }[] = [];
  for (const entry of value.leave) {
    if (!isRecord(entry) || !Number.isInteger(entry.line) || typeof entry.why !== "string" || entry.why.trim() === "") return undefined;
    leave.push({ line: entry.line as number, why: entry.why });
  }
  return { why: value.why, leave };
}

function readWords(value: unknown): LiftedWords | undefined {
  if (!isRecord(value) || typeof value.why !== "string" || value.why.trim() === "" || !Array.isArray(value.lift)) return undefined;
  const lift: LiftedWord[] = [];
  for (const entry of value.lift) {
    if (!isRecord(entry) || typeof entry.name !== "string" || !Number.isInteger(entry.line)) return undefined;
    const inputs = entry.inputs ?? [];
    if (!isStringArray(inputs)) return undefined;
    lift.push({ name: entry.name, line: entry.line as number, inputs });
  }
  if (lift.length === 0) return undefined;
  if (value.leave === undefined) return { why: value.why, lift };
  if (!Array.isArray(value.leave)) return undefined;
  const leave: { line: number; why: string }[] = [];
  for (const entry of value.leave) {
    if (!isRecord(entry) || !Number.isInteger(entry.line) || typeof entry.why !== "string" || entry.why.trim() === "") return undefined;
    leave.push({ line: entry.line as number, why: entry.why });
  }
  return { why: value.why, lift, leave };
}

/** Every manifest row, with what is malformed in the manifest's files. */
export function loadManifest(files: FileSource): { rows: ManifestRow[]; findings: Finding[] } {
  const rows: ManifestRow[] = [];
  const findings: Finding[] = [];
  for (const source of jsonFiles(files, MANIFEST_DIR)) {
    const parsed = parseJson(files, source, findings);
    if (parsed === undefined) continue;
    if (!isRecord(parsed) || !Array.isArray(parsed.rows)) {
      findings.push({ file: source, message: 'a manifest file is an object with a "rows" array' });
      continue;
    }
    parsed.rows.forEach((raw, index) => {
      const at = `row ${index + 1}`;
      if (!isRecord(raw) || typeof raw.upstream !== "string" || !STATES.includes(raw.state as PortState)) {
        findings.push({ file: source, message: `${at}: needs "upstream" and a "state" of ${STATES.join(", ")}` });
        return;
      }
      const state = raw.state as PortState;
      const row: { -readonly [K in keyof ManifestRow]: ManifestRow[K] } = { upstream: raw.upstream, state, source };
      for (const key of Object.keys(raw)) {
        if (!["upstream", "state", "ported", "reason", "cut", "plumbing", "tools", "words"].includes(key)) {
          findings.push({ file: source, message: `${at} (${raw.upstream}): unknown field "${key}"` });
        }
      }
      if (raw.ported !== undefined) {
        if (typeof raw.ported !== "string") findings.push({ file: source, message: `${at}: "ported" is a path` });
        else row.ported = raw.ported;
      }
      if (raw.reason !== undefined) {
        if (typeof raw.reason !== "string" || raw.reason.trim() === "") {
          findings.push({ file: source, message: `${at}: "reason" is a sentence` });
        } else row.reason = raw.reason;
      }
      if (raw.cut !== undefined) {
        const cut = readCut(raw.cut);
        if (cut) row.cut = cut;
        else findings.push({ file: source, message: `${at}: "cut" is { lines: [[from, to], ...], why }` });
      }
      if (raw.plumbing !== undefined) {
        const plumbing = readPlumbing(raw.plumbing);
        if (plumbing) row.plumbing = plumbing;
        else {
          findings.push({
            file: source,
            message: `${at}: "plumbing" is [{ upstream: [lines], ported: [lines], why }], each upstream non-empty`,
          });
        }
      }
      if (raw.tools !== undefined) {
        const tools = readTools(raw.tools);
        if (tools) row.tools = tools;
        else findings.push({ file: source, message: `${at}: "tools" is { why, leave?: [{ line, why }] }` });
      }
      if (raw.words !== undefined) {
        const words = readWords(raw.words);
        if (words) row.words = words;
        else {
          findings.push({
            file: source,
            message: `${at}: "words" is { why, lift: [{ name, line, inputs?: ["name: Type"] }], leave?: [{ line, why }] }`,
          });
        }
      }
      if (state === "ported" && row.ported === undefined) {
        findings.push({ file: source, message: `${at} (${row.upstream}): a ported row names its ported file` });
      }
      if (state !== "ported" && row.reason === undefined) {
        findings.push({ file: source, message: `${at} (${row.upstream}): a ${state} row gives its reason` });
      }
      if (state === "not-ported" && (row.ported !== undefined || row.cut || row.plumbing || row.tools || row.words)) {
        findings.push({ file: source, message: `${at} (${row.upstream}): a not-ported row has no ported file` });
        delete row.ported;
      }
      if (row.ported === undefined && (row.cut || row.plumbing || row.tools || row.words)) {
        findings.push({ file: source, message: `${at} (${row.upstream}): cut, plumbing, tools and words need a ported file` });
      }
      rows.push(row);
    });
  }
  const seen = new Map<string, string>();
  for (const row of rows) {
    const first = seen.get(row.upstream);
    if (first !== undefined) {
      findings.push({ file: row.source, message: `${row.upstream} has a row here and in ${first}` });
    } else seen.set(row.upstream, row.source);
  }
  return { rows, findings };
}

/** Every exception, with what is malformed in the exceptions list's files. */
export function loadExceptions(files: FileSource): { exceptions: ProcessException[]; findings: Finding[] } {
  const exceptions: ProcessException[] = [];
  const findings: Finding[] = [];
  for (const source of jsonFiles(files, EXCEPTIONS_DIR)) {
    const parsed = parseJson(files, source, findings);
    if (parsed === undefined) continue;
    if (!isRecord(parsed) || !Array.isArray(parsed.exceptions)) {
      findings.push({ file: source, message: 'an exceptions file is an object with an "exceptions" array' });
      continue;
    }
    parsed.exceptions.forEach((raw, index) => {
      const fields = ["file", "upstream", "crew", "reason"] as const;
      if (
        !isRecord(raw) ||
        fields.some((field) => typeof raw[field] !== "string") ||
        (raw.waitsFor !== undefined && typeof raw.waitsFor !== "string")
      ) {
        findings.push({
          file: source,
          message: `exception ${index + 1}: needs "file", "upstream", "crew", "reason" (and an optional "waitsFor")`,
        });
        return;
      }
      const exception: ProcessException = {
        file: raw.file as string,
        upstream: raw.upstream as string,
        crew: raw.crew as string,
        reason: raw.reason as string,
        ...(typeof raw.waitsFor === "string" ? { waitsFor: raw.waitsFor } : {}),
        source,
      };
      if (exception.upstream === "" || exception.reason.trim() === "" || exception.upstream === exception.crew) {
        findings.push({
          file: source,
          message: `exception ${index + 1} (${exception.file}): needs upstream text, a reason and a different Crew text`,
        });
        return;
      }
      exceptions.push(exception);
    });
  }
  return { exceptions, findings };
}
