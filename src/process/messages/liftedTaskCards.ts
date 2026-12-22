// The index entries of the lifted words of a crewmate's cards: what closing one and replying under one
// answers, the refusals of a merge card, of a press on it and of a task's close, and the refusal of a
// required action that is not filed, each rendered with made-up inputs.

import { PORTED_WORDS as PRESS } from "../ported/core/orchestrator/cardActions.ts";
import { PORTED_WORDS as CLOSE } from "../ported/core/orchestrator/cardService.ts";
import { PORTED_WORDS as REPLY } from "../ported/core/orchestrator/cardThreads.ts";
import { PORTED_WORDS as EMIT } from "../ported/core/orchestrator/crewmateCards.ts";
import { PORTED_WORDS as DELIVERIES } from "../ported/core/tasks/taskDeliveries.ts";
import { PORTED_WORDS as GRAPH } from "../ported/core/tasks/taskGraph.ts";
import type { WordEntry } from "./types.ts";

const SERVICE = "core/orchestrator/cardService.ts";
const THREADS = "core/orchestrator/cardThreads.ts";
const CREWMATE = "core/orchestrator/crewmateCards.ts";
const PRESSES = "core/orchestrator/cardActions.ts";
const TASKS = "core/tasks/taskGraph.ts";
const RECORD = "core/tasks/taskDeliveries.ts";

const CARD = { id: "card-1", title: "The quiz timer is ready to merge" };

export const TASK_CARD_ENTRIES: readonly WordEntry[] = [
  {
    name: "PORTED_WORDS.closeNeedsCardId",
    module: SERVICE,
    receiver: "crewmate",
    occasion: "close is called without a card.",
    step: 4,
    render: () => CLOSE.closeNeedsCardId(),
  },
  {
    name: "PORTED_WORDS.closeAlreadyClosed",
    module: SERVICE,
    receiver: "crewmate",
    occasion: "close names a card that is already closed.",
    step: 4,
    render: () => CLOSE.closeAlreadyClosed({ id: CARD.id }),
  },
  {
    name: "PORTED_WORDS.closeNotOwn",
    module: SERVICE,
    receiver: "crewmate",
    occasion: "close names a card another task's crewmate put up.",
    step: 4,
    render: () => CLOSE.closeNotOwn({ id: CARD.id }),
  },
  {
    name: "PORTED_WORDS.closeUnchosen",
    module: SERVICE,
    receiver: "crewmate",
    occasion: "close took back a card with buttons: the end of its answer.",
    step: 4,
    render: () => CLOSE.closeUnchosen({ card: { actions: [{ id: "merge" }] } }),
  },
  {
    name: "PORTED_WORDS.closed",
    module: SERVICE,
    receiver: "crewmate",
    occasion: "close took a card back: its answer.",
    step: 4,
    render: () => CLOSE.closed({ card: CARD, id: CARD.id, decision: "", kept: false }),
  },
  {
    name: "PORTED_WORDS.replyNeedsCardId",
    module: THREADS,
    receiver: "crewmate",
    occasion: "reply is called without a card.",
    step: 4,
    render: () => REPLY.replyNeedsCardId(),
  },
  {
    name: "PORTED_WORDS.replyUnknownCard",
    module: THREADS,
    receiver: "crewmate",
    occasion: "reply names a card that is not on the record.",
    step: 4,
    render: () => REPLY.replyUnknownCard({ id: CARD.id }),
  },
  {
    name: "PORTED_WORDS.replyPosted",
    module: THREADS,
    receiver: "crewmate",
    occasion: "reply is called with interim while a message of the captain's waits for its answer.",
    step: 4,
    render: () => REPLY.replyPosted({ card: CARD, id: CARD.id, question: { id: 3 }, held: "" }),
  },
  {
    name: "PORTED_WORDS.replied",
    module: THREADS,
    receiver: "crewmate",
    occasion: "reply wrote a line under a card.",
    step: 4,
    render: () => REPLY.replied({ card: CARD, id: CARD.id }),
  },
  {
    name: "PORTED_WORDS.replyAnswers",
    module: THREADS,
    receiver: "crewmate",
    occasion: "The end of reply's answer: which message of the captain's the line answered, or that one still waits.",
    step: 4,
    render: () => REPLY.replyAnswers({ mutation: { answered: 3 }, question: undefined }),
  },
  {
    name: "PORTED_WORDS.replyNeedsWords",
    module: THREADS,
    receiver: "crewmate",
    occasion: "reply is called with no words.",
    step: 4,
    render: () => REPLY.replyNeedsWords(),
  },
  {
    name: "PORTED_WORDS.replyTooLong",
    module: THREADS,
    receiver: "crewmate",
    occasion: "reply is called with more words than a line under a card holds.",
    step: 4,
    render: () => REPLY.replyTooLong(),
  },
  {
    name: "PORTED_WORDS.replyNotCaptainMessage",
    module: THREADS,
    receiver: "crewmate",
    occasion: "reply names a message that is not one of the captain's on that card.",
    step: 4,
    render: () => REPLY.replyNotCaptainMessage({ named: 7 }),
  },
  {
    name: "PORTED_WORDS.operationHasNoMerge",
    module: CREWMATE,
    receiver: "crewmate",
    occasion: "A crewmate on an operation shows a card that merges or discards.",
    step: 4,
    render: () => EMIT.operationHasNoMerge(),
  },
  {
    name: "PORTED_WORDS.answerHasNoMerge",
    module: CREWMATE,
    receiver: "crewmate",
    occasion: "A crewmate whose task asks for an answer shows a card that merges or discards.",
    step: 4,
    render: () => EMIT.answerHasNoMerge(),
  },
  {
    name: "PORTED_WORDS.mergeWaitsOnOpenWork",
    module: CREWMATE,
    receiver: "crewmate",
    occasion: "A crewmate shows a merge card while its task waits on other open work.",
    step: 4,
    render: () => EMIT.mergeWaitsOnOpenWork({ waiting: { text: "Cannot close QL-12 while it waits on: QL-9." } }),
  },
  {
    name: "PORTED_WORDS.choiceUnavailable",
    module: PRESSES,
    receiver: "first mate",
    occasion: "The captain pressed Merge on a card that no longer shows the branch as it is; the settled news carries it.",
    step: 4,
    render: () => PRESS.choiceUnavailable({ reason: "merge-behind", behind: { why: "committed", shown: "abc1234", current: "def5678" } }),
  },
  {
    name: "PORTED_WORDS.closeWaits",
    module: TASKS,
    receiver: "first mate",
    occasion: "A task that waits on open work is asked to close.",
    step: 4,
    render: () => GRAPH.closeWaits({ task: { key: "QL-12" }, names: "QL-9 \"Draw the timer\"", one: true, holding: ["QL-9"], them: "it", blockers: [{ key: "QL-9" }] }),
  },
  {
    name: "PORTED_WORDS.noRequiredAction",
    module: RECORD,
    receiver: "crewmate",
    occasion: "revise_required_action names an action that is not on the record.",
    step: 4,
    render: () => DELIVERIES.noRequiredAction({ ref: "card-1" }),
  },
];
