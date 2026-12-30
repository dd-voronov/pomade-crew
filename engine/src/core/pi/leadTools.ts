import { CLASSIFIABLE_KINDS } from "@shared/routingPolicy";
import { Type } from "typebox";
import { LEAD_TOOLS } from "../axi/leadTools";
import { DOCUMENTS_DESCRIPTION } from "../orchestrator/briefDocuments";
import { callWithSignal, crewmateTool, stringEnum } from "../session/tools";

/**
 * A team lead's own tools (`src/core/orchestrator/leadCrew.ts` answers them).
 * They are bound only for a task whose record says it leads, so no other
 * crewmate is served one. What a lead may not decide has no field here: the
 * project, the branch its crew starts from and merges into, the model,
 * another lead.
 */

const TASK = Type.String({ description: "The task of your crew, by its key." });

export const START_CREWMATE_TOOL = crewmateTool({
  name: LEAD_TOOLS.start,
  label: "Start crewmate",
  description:
    "Start a crewmate of your own on one piece of your task, in your project. It finds something out and reports it, or with changes it changes files in a working copy of its own, made from your branch as it stands when the crewmate starts. It knows only what you write here and the documents you name. It starts when a place is free; end your turn, and you are woken when it reports.",
  parameters: Type.Object({
    title: Type.String({ description: "Sentence-case title saying what it does (max 64 chars)." }),
    intent: Type.String({
      description: "What done looks like, and all it must know: what you know already, and what is not its part.",
    }),
    documents: Type.Optional(Type.Array(Type.String(), { description: DOCUMENTS_DESCRIPTION })),
    difficulty: Type.Optional(
      stringEnum(["low", "medium", "high"], { description: "How hard the thinking is; it picks the model." }),
    ),
    kind: Type.Optional(stringEnum([...CLASSIFIABLE_KINDS])),
    changes: Type.Optional(
      Type.Boolean({
        description:
          "It changes files. Commit what it should start from first; you read its change and merge it into your branch. Left out, it only finds out and reports.",
      }),
    ),
    after: Type.Optional(
      Type.Array(Type.String(), { description: "Tasks of your crew that must close first, by key." }),
    ),
  }),
  bind: ({ lead }) =>
    lead &&
    (async (params, signal) => ({
      text: await callWithSignal(
        lead.start,
        [
          {
            title: params.title,
            intent: params.intent,
            ...(params.documents ? { documents: params.documents } : {}),
            ...(params.difficulty ? { difficulty: params.difficulty } : {}),
            ...(params.kind ? { kind: params.kind } : {}),
            ...(params.after ? { after: params.after } : {}),
            ...(params.changes ? { changes: true } : {}),
          },
        ],
        signal,
      ),
    })),
});

export const WRITE_TO_CREWMATE_TOOL = crewmateTool({
  name: LEAD_TOOLS.write,
  label: "Write to crewmate",
  description:
    "Write to a crewmate of yours: an answer, a correction, more work of the same piece. It reads it in the turn it is in, or starts one.",
  parameters: Type.Object({ task: TASK, text: Type.String() }),
  bind: ({ lead }) =>
    lead &&
    (async (params, signal) => ({
      text: await callWithSignal(lead.write, [{ task: params.task, text: params.text }], signal),
    })),
});

export const STOP_CREWMATE_TOOL = crewmateTool({
  name: LEAD_TOOLS.stop,
  label: "Stop crewmate",
  description: "Stop a crewmate of yours in the turn it is in. It keeps what it knows and waits for you.",
  parameters: Type.Object({ task: TASK }),
  bind: ({ lead }) =>
    lead &&
    (async (params, signal) => ({
      text: await callWithSignal(lead.stop, [{ task: params.task }], signal),
    })),
});

export const CLOSE_CREWMATE_TOOL = crewmateTool({
  name: LEAD_TOOLS.close,
  label: "Close crewmate",
  description:
    "Close a task of your crew: its report is all you need, or it is not wanted any more. Close each as soon as you have what you asked for. What it worked on is saved.",
  parameters: Type.Object({
    task: TASK,
    reason: Type.String({ description: "Why, in a few words, for the task's record." }),
    confirm: Type.Optional(
      Type.Boolean({ description: "Close it though it is at work or something of it is open." }),
    ),
  }),
  bind: ({ lead }) =>
    lead &&
    (async (params, signal) => ({
      text: await callWithSignal(
        lead.close,
        [
          {
            task: params.task,
            reason: params.reason,
            ...(params.confirm ? { confirm: true } : {}),
          },
        ],
        signal,
      ),
    })),
});

export const MERGE_CREWMATE_TOOL = crewmateTool({
  name: LEAD_TOOLS.merge,
  label: "Merge crewmate",
  description:
    "Merge a crewmate's change into your branch, as its merge card shows it. Read the diff first. It lands in your working copy as a merge commit, so commit your own changes before. Its task closes with it, unless its card says the task goes on. On a conflict nothing changes. Nothing reaches the captain's main branch by it.",
  parameters: Type.Object({ task: TASK }),
  bind: ({ lead }) =>
    lead &&
    (async (params, signal) => ({
      text: await callWithSignal(lead.merge, [{ task: params.task }], signal),
    })),
});

const CARD = Type.String({ description: "The card, by the id you were told." });

export const ANSWER_CARD_TOOL = crewmateTool({
  name: LEAD_TOOLS.answerCard,
  label: "Answer card",
  description:
    "Answer a card of your crew that waits for you, with one of its choices, in words, or both. The crewmate goes on with your answer, and the card is closed. It is your word, never the captain's.",
  parameters: Type.Object({
    card: CARD,
    choice: Type.Optional(Type.String({ description: "One of its choices, by its id." })),
    words: Type.Optional(
      Type.String({ description: "What the crewmate should know beside the choice, or your whole answer." }),
    ),
  }),
  bind: ({ lead }) =>
    lead &&
    (async (params, signal) => ({
      text: await callWithSignal(
        lead.answerCard,
        [
          {
            card: params.card,
            ...(params.choice !== undefined ? { choice: params.choice } : {}),
            ...(params.words !== undefined ? { words: params.words } : {}),
          },
        ],
        signal,
      ),
    })),
});

export const RAISE_CARD_TOOL = crewmateTool({
  name: LEAD_TOOLS.raiseCard,
  label: "Raise card",
  description:
    "Put a card of your crew before the captain, when only they can answer it: the product, its look, the scope, money, anything that can't be undone. It stays the crewmate's card: the captain's answer goes to the crewmate, and you hear it too. It can't be taken back.",
  parameters: Type.Object({
    card: CARD,
    note: Type.String({
      description: "What the captain should know to decide, in plain words: what it is part of, and what you would choose.",
    }),
  }),
  bind: ({ lead }) =>
    lead &&
    (async (params, signal) => ({
      text: await callWithSignal(lead.raiseCard, [{ card: params.card, note: params.note }], signal),
    })),
});

export const MY_CREW_TOOL = crewmateTool({
  name: LEAD_TOOLS.crew,
  label: "My crew",
  description: "Your crew as it stands now: each task's key, title, state, what it waits for, its merge card and its last report.",
  parameters: Type.Object({}),
  bind: ({ lead }) =>
    lead && (async (_params, signal) => ({ text: await callWithSignal(lead.crew, [], signal) })),
});

export const TELL_FIRST_MATE_TOOL = crewmateTool({
  name: LEAD_TOOLS.tellFirstmate,
  label: "Tell first mate",
  description:
    "Write to the first mate in the middle of your work: a question about the group, work outside your task, a piece too big for you. Your result goes in a report, and a question to the captain on a card.",
  parameters: Type.Object({ text: Type.String() }),
  bind: ({ lead }) =>
    lead &&
    (async (params, signal) => ({
      text: await callWithSignal(lead.tellFirstmate, [{ text: params.text }], signal),
    })),
});

export const SHOW_TEST_CARD_TOOL = crewmateTool({
  name: LEAD_TOOLS.showTestCard,
  label: "Show test card",
  description:
    "Ask the captain to test what you merged, once it is on the main branch and your crew is closed. The app adds the one button, which says that it is tested and done. Words under the card are a fault to repair: answer them, merge the repair, and show the card again. A task with nothing to merge gets it once you reported it finished.",
  parameters: Type.Object({
    title: Type.String({ description: "What to test, in a few words." }),
    body: Type.String({
      description:
        "The card's HTML, as emit_card's body: what is new, the steps to try it and what should happen at each, and what you could not test yourself.",
    }),
    leave_out_notes: Type.Optional(
      Type.Boolean({ description: "True when the captain does not want kept the notes that this card offered them." }),
    ),
  }),
  bind: ({ lead }) =>
    lead &&
    (async (params, signal) => ({
      text: await callWithSignal(lead.showTestCard, [{ title: params.title, body: params.body, ...(params.leave_out_notes ? { leaveOutNotes: true } : {}) }], signal),
    })),
});

export const FINISH_WORK_TOOL = crewmateTool({
  name: LEAD_TOOLS.finish,
  label: "Finish work",
  description:
    "End your own task: the captain pressed that it is tested, the project's closing work is done and merged, and your crew is closed. The task closes as this turn ends, and your conversation with it.",
  parameters: Type.Object({
    summary: Type.String({ description: "What came of the task, in two or three sentences, for the first mate and the record." }),
  }),
  bind: ({ lead }) =>
    lead &&
    (async (params, signal) => ({
      text: await callWithSignal(lead.finish, [{ summary: params.summary }], signal),
    })),
});
