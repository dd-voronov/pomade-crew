// A change of a group's document through a card of its Group Leader's (`GROUP_DOCUMENT_BUTTON`): a card whose change
// cannot be made is not shown, and on the Owner's press the wording it showed is put into the document.

import { GROUP_DOCUMENT_BUTTON, withShownChanges } from "../mates/groupChange.ts";
import type { GroupDocuments } from "./groupDocuments.ts";

export type GroupDocumentCard = {
  /** Why such a card cannot be shown; undefined for any other, and for one whose change can be made. */
  refusal: (groupId: string, actionIds: readonly string[], body: string) => string | undefined;
  /** Makes the change the card shows. What came of it, for the Group Leader. */
  change: (groupId: string, body: string) => string;
};

export function groupDocumentCard({ documents, changed }: { documents: Pick<GroupDocuments, "read" | "write">; changed: () => void }): GroupDocumentCard {
  return {
    refusal(groupId, actionIds, body) {
      if (!actionIds.includes(GROUP_DOCUMENT_BUTTON)) return undefined;
      const made = withShownChanges(documents.read(groupId).text ?? "", body);
      return made.ok ? undefined : `Card refused: ${GROUP_DOCUMENT_BUTTON} puts the shown wording into the group's document. ${made.why} Nothing was shown.`;
    },
    change(groupId, body) {
      const { text, version } = documents.read(groupId);
      const made = withShownChanges(text ?? "", body);
      if (!made.ok) return `Crew did not change the group's document. ${made.why} It may have changed since the card was made.`;
      if (!documents.write(groupId, made.text, version)) return "Crew did not change the group's document: somebody changed it just now.";
      changed();
      return "Crew put the wording the card shows into the group's document.";
    },
  };
}
