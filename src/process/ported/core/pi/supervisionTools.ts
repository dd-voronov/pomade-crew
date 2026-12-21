import { Type } from "../../../local/typebox.ts";

// The tools this file declares, as data: each one's name, label, description and parameters as
// upstream writes them, without the code that runs it (docs/ARCHITECTURE.md, "Tool data").
export const PORTED_TOOLS = [
  // upstream line 21
  {
    name: "supervision_log",
    label: "Fleet outcome log",
    description:
      "Read triaged routine fleet events: task, verdict and summary, newest first. Use when asked what happened in the fleet.",
    parameters: Type.Object({
      recent: Type.Optional(
        Type.Number({ description: "How many most-recent outcomes to read (default 20)" }),
      ),
    }),
  },
  // upstream line 84
  {
    name: "flag_duplicate",
    label: "Flag duplicate card",
    description: [
      "Record and close a repeated card. Only when the user says it is a duplicate,",
      "pass the duplicate's card id and the id of the earlier card it repeats from context or the on-screen hint.",
      "Never call on your own or to tidy the stack - use close_card. It tells a crewmate card's author.",
    ].join(" "),
    parameters: Type.Object({
      // The description names both ids (the duplicate's card id and the earlier card it repeats).
      card_id: Type.String(),
      duplicate_of: Type.String(),
      note: Type.String({ description: "The user's words on why it is a duplicate" }),
    }),
  },
  // upstream line 154
  {
    name: "flag_missed_escalation",
    label: "Flag missed escalation",
    description: [
      "Record a routine fleet event that should have reached the user. Only when they say it",
      "was missed AND supervision_log confirms routine handling; never on a hunch or for an event",
      "that reached them. It only labels: no card, message or task change.",
    ].join(" "),
    parameters: Type.Object({
      task_id: Type.String({ description: "The task whose routine outcome was the miss" }),
      what_was_missed: Type.String({
        description: "In the user's own terms, what should have been raised and why",
      }),
      outcome_id: Type.Optional(
        Type.Number({
          description:
            "The supervision_log outcome id (#N) when a specific one is meant; " +
            "otherwise the task's most recent routine outcome is labelled",
        }),
      ),
    }),
  },
];
