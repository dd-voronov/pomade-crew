import type { MergeAuthorization } from "../../../local/core/storage/taskRecords.ts";

// Autonomy can also take a merge card already on screen. Its issuer proves no captain click,
// not that the captain never saw a card; only a held story note was kept off the stack.
// i18n-exempt: issuer guidance shared by both agents
const AUTONOMY_APPROVAL =
  "Autonomy approved the merge, not the captain. A story note held off the stack has not shown the captain this version.";

// i18n-exempt: kept-approval guidance served to the first mate
export const KEPT_APPROVAL_WORDS = {
  direction:
    "The app approved the offered version under one heard standing direction. It merges only while that direction and version still stand, after every hold clears.",
  captain:
    "The captain's merge approval is KEPT: the host merges by itself once the gates pass, so do not ask the captain to merge again or to put up a new card.",
  autonomy: `${AUTONOMY_APPROVAL} The approval is kept: the host merges by itself once the gates pass.`,
} satisfies Record<MergeAuthorization["issuer"], string>;

