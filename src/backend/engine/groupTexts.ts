// What the agents of a group read of its `GROUP.md`: the first mate as a section of its context, a crewmate in its
// brief. The file is read each time the engine serves one, so an edit is in the next.

import { join } from "node:path";

import type { EngineTexts } from "../../engine/contract.ts";
import type { GroupDocuments } from "../groupDocuments.ts";

/** The first mate reads the document again after each fold and each edit, so a long one costs often. */
export const DOCUMENT_MAX = 24_000;

const FOR_FIRSTMATE =
  "GROUP.md, the document of the group you run: what it is for, its projects, how they depend on each other, what is agreed for all of them. Every crewmate finds it in its brief. It is the captain's: never have it edited on your own; to change it, show them the new wording. It replaces every earlier copy, also one a summary quotes.";
const FOR_CREWMATE = "GROUP.md, the document of the group your project is in: what the group is for, how its projects depend on each other, what is agreed for all of them. It holds for your work too. It is the captain's: do not change it, and hand back in your report what should change in it.";

const count = (chars: number): string => chars.toLocaleString("en-US");

/** The document as far as `DOCUMENT_MAX`, to the end of a line where there is one near, with a word that says it was cut. */
function cut(text: string, file: string): string {
  if (text.length <= DOCUMENT_MAX) return text;
  const lineEnd = text.lastIndexOf("\n", DOCUMENT_MAX);
  // Never half of a character of two units: the engine refuses a text with one.
  const shown = lineEnd > DOCUMENT_MAX / 2 ? text.slice(0, lineEnd) : text.slice(0, DOCUMENT_MAX).replace(/[\uD800-\uDBFF]$/, "");
  return `${shown}\n\n[GROUP.md is cut here: it has ${count(text.length)} characters, and only the first ${count(shown.length)} stand above. The whole document is ${file}.]`;
}

export type GroupTextsOptions = {
  workspace: string;
  documents: Pick<GroupDocuments, "read">;
  groupId: string;
  say: (words: string) => void;
};

export function groupTexts({ workspace, documents, groupId, say }: GroupTextsOptions): EngineTexts {
  let unread = "";
  const document = (): string | undefined => {
    try {
      const { path, text } = documents.read(groupId);
      unread = "";
      return text === null || text.trim() === "" ? undefined : cut(text, join(workspace, path));
    } catch (error) {
      // Not as if there were none: the agent is told, and works on.
      const reason = error instanceof Error ? error.message : String(error);
      if (reason !== unread) say(`the GROUP.md of ${groupId} cannot be read: ${reason}`);
      unread = reason;
      return "[GROUP.md is there and cannot be read now. A copy you read earlier may be out of date.]";
    }
  };
  const under = (words: string): string | undefined => {
    const text = document();
    return text === undefined ? undefined : `${words}\n\n${text}`;
  };
  return { firstmate: () => ({ group_document: under(FOR_FIRSTMATE) }), crewmate: () => under(FOR_CREWMATE) };
}
