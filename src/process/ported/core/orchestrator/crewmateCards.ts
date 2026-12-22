import { softHoldWords } from "@shared/holds";

// The words this file writes inline in its mechanism, as data: each one the upstream expression
// as it is, a function of what it reads (docs/ARCHITECTURE.md, "Lifted words").
export const PORTED_WORDS = {
  // upstream line 779
  operationHasNoMerge: () =>
        "Card refused: an operation has no change to merge or discard. Show the verified effect on a note, then report its evidence for a finished close.",
  // upstream line 786
  answerHasNoMerge: () =>
        "Card refused: this task's deliverable is an answer, not a change - it commits nothing, pushes nothing, and opens no pull request, so there is nothing to merge or discard. Show the answer on this card without a merge or discard action; the captain's choice on it, or your finished report after they close it, is what closes the task.",
  // upstream line 826
  mergeWaitsOnOpenWork: ({ waiting }: { waiting: { text: string } }) =>
          `Card refused: this task still waits on open work, so the merge would be refused. ${waiting.text} Report under the five headings with report instead; the first mate clears the wait and tells you when to emit the merge card. ${softHoldWords("waits", "crewmate")}`,
};
