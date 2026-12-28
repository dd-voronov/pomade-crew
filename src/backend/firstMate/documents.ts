// The First Mate's two documents, beside `groups.json`: `WORKSPACE.md` on the workspace and its main folders,
// `CAPTAIN.md` on the Owner. They are the Owner's texts and go with the workspace. One that is missing is simply missing.

import type { MateDocument } from "../../firstMate/api.ts";
import { type VersionedText, versionedFiles } from "../versionedFiles.ts";

/** Relative to the workspace. */
export const MATE_FOLDER = "Apps/pomade-crew/first-mate";
export const mateDocumentPath = (name: MateDocument): string => `${MATE_FOLDER}/${name}`;

export type MateDocuments = {
  read: (name: MateDocument) => VersionedText;
  /** Writes over the version named; undefined when the document is at another one. */
  write: (name: MateDocument, text: string, version: string | null) => VersionedText | undefined;
};

export function mateDocuments(workspace: string): MateDocuments {
  const files = versionedFiles(workspace);
  return { read: (name) => files.read(mateDocumentPath(name)), write: (name, text, version) => files.write(mateDocumentPath(name), text, version) };
}
