// What the engine tells the Owner names the group's leader as Crew's screens do. Its sources stay as they are, so this
// is done to a module while it is bundled: the Owner's messages (`src/shared/i18n/messages/en`), and the texts written in
// the code itself. Agents read of "the first mate", and no text of theirs is changed.

import { inOwnersWords } from "../../src/engine/leaderWords.ts";

const MESSAGES = "src/shared/i18n/messages.generated.ts";

/** Only to the Owner does the engine say "your first mate"; here an agent reads it. */
export const FOR_AGENTS: Readonly<Record<string, string>> = {
  "src/core/axi/captainCommands.ts": "Commands an agent of the Owner's own runs.",
  "src/core/orchestrator/cardMutationText.ts": "A receipt for the agent that wrote on a card.",
  "src/core/orchestrator/cardThreads.ts": "The writer's name on a line of a card, for the crewmate that reads it.",
  "src/core/orchestrator/crewSession.ts": "Why a crewmate was started again, told to it.",
  "src/core/orchestrator/feedbackFromApp.ts": "What the app tells the crewmate that looks into a fault.",
  "src/core/orchestrator/noticeWakes.ts": "News for a crewmate.",
  "src/core/prompts/cardContract.ts": "How an agent writes a card.",
  "src/shared/deviceAbilityActions.ts": "What a tool does with other computers, which Crew has none of.",
  "src/shared/deviceInvite.ts": "The same.",
  "src/shared/handoverActions.ts": "The same.",
  "src/shared/settingsActs.ts": "The same.",
};

/** The Owner's texts that say it without "your", each as the code has it. */
export const ALSO: Readonly<Record<string, readonly string[]>> = {
  "src/core/orchestrator/doneClose.ts": ["Release named by the first mate: ", "Result named by the first mate: "],
  "src/core/orchestrator/requestStrips.ts": ["Tell the first mate to take it back."],
  "src/core/orchestrator/switchLines.ts": ['"the captain" : "the first mate"'],
  "src/core/tasks/ownToolLines.ts": ["Wrote to the first mate"],
  "src/core/tasks/queueWait.ts": ["Waiting for the first mate’s go"],
  "src/crewHost/passed.ts": ["The first mate did not take the message."],
  "src/shared/cards.ts": ['=== FIRSTMATE_CARD_META ? "first mate"'],
};

/** `path` is from the engine's folder. */
export function leaderWords(path: string, code: string): string {
  if (path === MESSAGES) return inOwnersWords(code);
  if (!/^src\/(core|shared|crewHost)\/.*\.ts$/.test(path)) return code;
  let changed = path in FOR_AGENTS ? code : code.replace(/\b[Yy]our first mate\b/g, inOwnersWords);
  for (const text of ALSO[path] ?? []) {
    if (!changed.includes(text)) throw new Error(`${path} has no text "${text}" any more: put scripts/engine/leaderWords.ts right`);
    changed = changed.replace(text, inOwnersWords);
  }
  return changed;
}
