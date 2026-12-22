// What a first mate reads when its conversation folds, or ends for a new one. Folding is the agent's own: Claude Code
// asks `pomade-crew-fold` at each moment (`src/backend/mates/foldSettings.ts`) and gives the model what it prints. The
// words of the summary are Infinitary's.

import { FIRSTMATE_SUMMARY_INSTRUCTIONS } from "../process/ported/core/prompts/firstmateSummary.ts";
import type { FoldMoment } from "./api.ts";
import { beginLine } from "./texts.ts";

export const isFoldMoment = (word: unknown): word is FoldMoment => word === "before" || word === "after" || word === "done";
export const FOLD_COMMAND = "pomade-crew-fold";

/** Claude Code gives the model this much of a hook's text, and of a longer one a short preview. */
export const HOOK_TEXT_MAX = 10_000;

export const beforeFold = (): string => FIRSTMATE_SUMMARY_INSTRUCTIONS;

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

/** Asks an agent whose folding Crew cannot ask for a summary; it writes the same one to a file. */
export const askSummary = (file: string): string =>
  [
    "[fm-op] start fresh",
    "",
    `The captain starts a new conversation with you. Your crew goes on. The new conversation opens with a summary of this one, which you write now, to the file ${file}, whole and in one write. Do nothing else and start nothing: what comes meanwhile goes to the new conversation. End your turn once the file is written.`,
    "",
    'What the summary holds is below. It was written for a conversation that folds: "folds" stands for its end here, and there are no "nine sections above".',
    "",
    FIRSTMATE_SUMMARY_INSTRUCTIONS,
  ].join("\n");
