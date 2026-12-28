// The typed index of the app-to-agent messages ported from the source app: for each message, who
// reads it, what occasions it, and the step of the plan that will send it. Crew's own code.

import type { HoldWay } from "../ported/core/orchestrator/holds.ts";
import type { WakeFacts } from "../ported/core/orchestrator/wakes.ts";

/**
 * Who reads a message: the Group Leader's session, a crewmate's, or either, by the lane it goes to; or
 * the decision model, which judges a question the app puts to it outside any session.
 */
export type Receiver = "first mate" | "crewmate" | "first mate or crewmate" | "decision model";

/**
 * The step of plan pomade:P-038 that will send a message: 2, cards (the card command); 4, the Crew command (start a worker, its
 * report, refusals of incomplete work); 5, Group Leaders (their commands on tasks); 8, own agent sessions (the queue, delivery into a running
 * turn, waits and wakes, steering); 9, strict steps (rigor, Careful review, merge cards and checks,
 * idle handling); `none` when no step of the plan sends it.
 */
export type PlanStep = 2 | 4 | 5 | 8 | 9 | "none";

/** What the index says of every message. */
export type MessageFacts = {
  receiver: Receiver;
  /** What occasions the message, in one line. */
  occasion: string;
  step: PlanStep;
};

/** A wake kind: its facts, and made-up facts it renders from. */
export type WakeEntry<F extends WakeFacts> = MessageFacts & {
  sample: F;
  /** The ways the wake offers, for a kind whose words name them. */
  ways?: HoldWay[];
};

/** One family's wake kinds, each with its entry. */
export type FamilyIndex<F extends WakeFacts> = {
  [K in F["kind"]]: WakeEntry<Extract<F, { kind: K }>>;
};

/** Every wake kind the ported wakes word, each with its entry. */
export type WakeIndex = FamilyIndex<WakeFacts>;

/** A message that is not a wake: a constant, or a function rendered with made-up facts. */
export type WordEntry = MessageFacts & {
  /** The exported name the words have upstream. */
  name: string;
  /** The ported module that holds them, under `src/`. */
  module: string;
  /** The message's text, or its texts where one function words several cases. */
  render: () => string | readonly string[];
};
