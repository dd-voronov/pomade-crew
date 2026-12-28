// The documents a task's brief names: which names are taken, and what of the files stands in the brief. A document lies
// in the task's project, or in another of the same group. It is read from the task's working copy, and from the project's
// own folder where the copy lacks it, such as a file git does not keep.
//
// The files are read when the task starts. By then one may be gone or not written yet: that holds up no start, and the
// brief says so.

import { statSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join, resolve } from "node:path";

import type { EngineDocumentPlaces, EngineDocuments, EngineGivenPiece } from "../../engine/contract.ts";
import { givenPaths } from "../../engine/givenText.ts";
import { count, DOCUMENT_MAX, headOf } from "./groupTexts.ts";
import { type Instructions, realOf, textAt, wayInto } from "./instructions.ts";

/** What the texts of one brief take together at most, about 24,000 tokens; the documents after that are named alone. */
export const DOCUMENTS_MAX = 4 * DOCUMENT_MAX;

const NONE = "Documents for this task: none. Whoever wrote the brief says that it needs none.";
const LEAD = "The documents this brief names. You have them here, so do not open them again; what they mention besides is yours to open only when your work needs it.";

export type BriefDocuments = Omit<EngineDocuments, "brief"> & { brief: (...given: Parameters<EngineDocuments["brief"]>) => EngineGivenPiece[] };

type Place = { path: string; there: "text" | "other" | "folder" | "nothing" };

function lookAt(path: string): Place["there"] {
  try {
    const found = statSync(path);
    if (found.isDirectory()) return "folder";
    return textAt(path) === undefined ? "other" : "text";
  } catch {
    return "nothing";
  }
}

const isIn = (folder: string, path: string): boolean => wayInto(folder, path) !== undefined;

/** A name without the marks an agent may write around it: `@`, and the part of the page, after the file's ending. */
const plain = (named: string): string => named.trim().replace(/^@/, "").replace(/(\.\w+)#.*$/, "$1");
const isNone = (named: string): boolean => named === "" || /^none$/i.test(named);

/** A name as a task keeps it: the way in its own project, or the whole path in another one; undefined for what lies in none. */
function keptName(named: string, { project, copy, projects }: EngineDocumentPlaces): string | undefined {
  if (!isAbsolute(named) && !named.startsWith("~/") && project === null) return undefined;
  const path = named.startsWith("~/") ? join(homedir(), named.slice(2)) : resolve(project ?? "/", named);
  for (const own of [copy, project ?? undefined]) {
    const way = own === undefined ? undefined : (wayInto(own, path) ?? wayInto(realOf(own), path));
    if (way !== undefined) return way;
  }
  return projects.some((folder) => isIn(folder, path)) ? path : undefined;
}

/** Where a kept name lies now; `leads out` for a link to what is in no project of the group. */
function placeOf(name: string, { project, copy, projects }: EngineDocumentPlaces): Place | "leads out" {
  const paths = isAbsolute(name) ? [name] : [copy, project ?? undefined].flatMap((folder) => (folder === undefined ? [] : [join(folder, name)]));
  const found = paths.map((path) => ({ path, there: lookAt(path) })).find(({ there }) => there !== "nothing");
  if (!found) return { path: paths.at(-1) ?? name, there: "nothing" };
  const real = realOf(found.path);
  return [copy, project, ...projects].some((folder) => folder != null && isIn(realOf(folder), real)) ? found : "leads out";
}

export function briefDocuments({ instructions }: { instructions: Instructions["forFolder"] }): BriefDocuments {
  return {
    check(named, places, mayCome) {
      const documents: string[] = [];
      const notYet: string[] = [];
      for (const each of named.map(plain)) {
        if (isNone(each)) continue;
        const name = keptName(each, places);
        if (name === undefined)
          return { refused: places.project === null && !isAbsolute(each) ? `This task has no project, so name ${each} in documents by its whole path in one of the group's projects.` : `${each} lies in no project of this group: name in documents only files of the task's project, or another of the group's by its whole path.` };
        const place = placeOf(name, places);
        if (place === "leads out") return { refused: `${each} is a link to a file outside the group's projects, so it cannot be named in documents.` };
        if (place.there === "folder") return { refused: `${each} is a folder: name in documents the files in it that this task needs.` };
        if (documents.includes(name)) continue;
        if (place.there === "nothing") {
          if (!mayCome) return { refused: `${each} is not there: name in documents files that are in the task's project, by their paths in it.` };
          notYet.push(name);
        }
        documents.push(name);
      }
      return { documents, notYet };
    },

    brief(documents, places, nameOnly = false) {
      if (documents.length === 0) return [{ from: { kind: "frame" }, text: NONE }];
      const folder = places.copy ?? places.project;
      const given = new Set(folder === null || nameOnly ? [] : givenPaths(instructions(folder, places.role ?? "crewmate")).map(realOf));
      const pieces: EngineGivenPiece[] = [];
      const aside: string[] = [];
      const seen = new Set<string>();
      let left = DOCUMENTS_MAX;
      for (const named of documents) {
        // A plan's parts are filed as its card named them.
        const name = keptName(plain(named), places);
        const place = name === undefined ? "leads out" : placeOf(name, places);
        if (place === "leads out") {
          aside.push(`${named}: not handed over, for it lies outside the group's projects.`);
          continue;
        }
        const { path, there } = place;
        const real = realOf(path);
        if (seen.has(real)) continue;
        seen.add(real);
        const text = there === "text" ? textAt(path)?.trimEnd() : undefined;
        if (there === "nothing" || there === "folder") aside.push(`${named}: not there now. If your work needs it, look for where it went, and say in your report that it was missing.`);
        else if (given.has(real)) aside.push(`${path}: it is among your instructions already.`);
        else if (nameOnly || text === undefined) aside.push(`${path}: open it when your work needs it.`);
        else if (text === "") aside.push(`${path}: it is empty.`);
        else {
          const shown = headOf(text);
          if (shown.length > left) {
            aside.push(`${path}: ${count(text.length)} characters, not here for the length of all together. Open it when your work needs it.`);
            continue;
          }
          left -= shown.length;
          pieces.push({ from: { kind: "frame" }, text: `${pieces.length === 0 ? LEAD : ""}\n\nContents of ${path}:\n\n` }, { from: { kind: "file", path, inBrief: true }, text: shown });
          if (shown !== text) {
            // The line the cut falls in, or the next one when it falls at a line's end.
            const line = shown.split("\n").length + (text[shown.length] === "\n" ? 1 : 0);
            pieces.push({ from: { kind: "frame", after: true }, text: `\n\n[${path} is cut here: it has ${count(text.length)} characters, and only the first ${count(shown.length)} stand above. The rest begins at line ${count(line)}: read on from there when your work needs it.]` });
          }
        }
      }
      if (aside.length > 0) {
        const lead = pieces.length > 0 ? "\n\nNamed too, and not here in full:" : "The documents this brief names:";
        pieces.push({ from: { kind: "frame", ...(pieces.length > 0 ? { after: true as const } : {}) }, text: `${lead}\n${aside.map((line) => `- ${line}`).join("\n")}` });
      }
      return pieces;
    },
  };
}
