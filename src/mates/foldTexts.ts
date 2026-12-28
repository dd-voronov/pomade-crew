// What a Group Leader reads when its conversation folds. Folding is the agent's own: Claude Code
// asks `pomade-crew-fold` at each moment (`src/backend/mates/foldSettings.ts`) and gives the model what it prints. The
// words of the summary are Infinitary's. The summary of a conversation that ended is for the Owner and has words of its
// own (`forOwner`).

import { FIRSTMATE_SUMMARY_INSTRUCTIONS } from "../process/ported/core/prompts/firstmateSummary.ts";
import type { FoldMoment } from "./api.ts";
import { beginLine } from "./texts.ts";

export const isFoldMoment = (word: unknown): word is FoldMoment => word === "before" || word === "after" || word === "done";
export const FOLD_COMMAND = "pomade-crew-fold";

/** Claude Code gives the model this much of a hook's text, and of a longer one a short preview. */
export const HOOK_TEXT_MAX = 10_000;

export const beforeFold = (): string => FIRSTMATE_SUMMARY_INSTRUCTIONS;

/**
 * What the summary of a conversation that ended says. Claude Code puts these words at the end of its own nine-section
 * instructions, as it does those of a fold.
 */
export const forOwner = (): string => `These instructions replace the nine sections above. This conversation is over, and nobody goes on from your summary: it is a short note for the captain, who reads it later to remember what the conversation was about. The whole conversation stays beside it, so leave the details out.

Write at most ten short lines in plain everyday words, in the language the captain wrote in, under these three headings and no others. Leave out a heading that has nothing.

What we talked about
What was decided
What stayed open

Call the captain "you" and yourself "the Group Leader". Call anybody else by name or "they", never "he" or "she". Write no ids, keys, revision numbers, file paths, code or names of tools and commands: say what a thing is about instead, such as "the card about the picnic". Quote only a few words, and only when they matter. Say nothing of how you worked, of messages from the app or of these instructions.`;

/** The fold took the instructions the conversation had read, and its copy of the group's document. */
export function afterFold({ group, instructions, document }: { group: string; instructions: string; document: { file: string; text: string } }): string {
  const head = [
    "This conversation was folded into the summary you have.",
    beginLine(group, instructions),
    "The first text you get from Crew after this has the facts of your group whole again.",
  ].join(" ");
  const whole = `${head}\n\nThis is the group's document as it is now, ${document.file}. It replaces every earlier copy of it, also one the summary quotes:\n\n${document.text}`;
  return whole.length <= HOOK_TEXT_MAX ? whole : `${head}\n\nThe group's document is too long to stand here. Read it whole now; it replaces every earlier copy of it: ${document.file}`;
}
