import {
  cardWord,
} from "@shared/cards";
import { encode } from "../../../local/toon.ts";
import { seatTool } from "../axi/appToolWords";

// The words this file writes inline in its mechanism, as data: each one the upstream expression
// as it is, a function of what it reads (docs/ARCHITECTURE.md, "Lifted words").
export const PORTED_WORDS = {
  // upstream line 118
  contextText: ({ context }: { context: Record<string, unknown> }) =>
  `[fm-op] context (not the user)\n${encode(context)}`,
  // upstream line 217
  openCardLine: ({ card, by, mark, digest, choices }: { card: { id: string; title: string; actions: readonly unknown[] }; by: string; mark: (words: string) => string; digest: string; choices: readonly string[] }) =>
  `open card ${card.id} (${cardWord(card)}, from ${by}) "${mark(card.title)}"${digest ? `: ${mark(digest)}` : ""}${
    choices.length > 0 ? ` [actions: ${choices.join(", ")}]` : ""
  }`,
  // upstream line 361
  captainDid: () =>
        `what the captain did outside this conversation since your last turn (already done; not a request; a card line summarizes the choice and submitted answers; ${seatTool("tasks")} by key carries the full saved report and closing offer):`,
  // upstream line 365
  captainDidMore: ({ rest }: { rest: number }) =>
              `- and ${rest} more, older; each task's record holds them (${seatTool("tasks")} by key)`,
  // upstream line 836
  projectScopesNote: () =>
        "Project scopes: use these to choose where new work goes. Not repeated until a project or scope changes, or this context is lost.",
};
