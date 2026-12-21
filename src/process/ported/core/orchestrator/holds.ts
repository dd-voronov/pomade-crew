/**
 * A hold the host placed on a task, and how to get out of it (contract v3.6,
 * captain lock 3 of 2026-09-19 on the visual-density audit, 4.4b rows 7 and
 * 8): the escalation gate a crewmate's own "I am blocked" runs into, a
 * captain gate with no card behind it, and an idle stall. Spelled out as a
 * card to write, in prose, each such hold drifted: the audit found eight
 * cards carrying the same three options under five different labelings,
 * while the host already held every fact and every option.
 *
 * So a hold is an OUTCOME with ways out, the way a close refusal has been
 * since WI-12 (`SettleRefusal`): `text` is the facts in one line, for the
 * wake's prose and the feed, and `ways` is what the Firstmate runs to take
 * each one - a pointing gesture, never a host mutation of its own. The
 * Firstmate turns them into the card's actions; nothing here says "emit a
 * card", because the card rule in its prompt already does.
 */

import type { HoldKind } from "@shared/holds";
import { type RecoveryWay, recoveryConsent } from "@shared/recovery";

/** One way out of a hold: exactly what the Firstmate runs to take it. */
export type HoldWay = {
  hold?: HoldKind;
  approach?: RecoveryWay["approach"];
  label: string;
  tool:
    | "steer_crewmate"
    | "spawn_crewmate"
    | "settle_task"
    | "interrupt_crewmate"
    | "update_task"
    | "link_tasks";
  args: Record<string, unknown>;
};

export type HoldRefusal = {
  held: "escalation-needs-captain" | "idle-stall" | "captain-gate";
  task: { id: string; title?: string };
  ways: HoldWay[];
  text: string;
};


/**
 * A hold as it rides a wake or a tool result: the facts in prose, then the
 * ways as a fenced JSON block - the same shape `wakeOnSettle` uses for a
 * structured close refusal, so the Firstmate reads one format. `text` is
 * deliberately left OUT of the block: the prose above it IS that sentence,
 * and repeating it would put the same claim in the model's context twice.
 */
export function renderHold(hold: HoldRefusal): string {
  const { text, ...structured } = hold;
  structured.ways = hold.ways.map(({ hold, approach, ...way }) => ({
    ...way,
    ...recoveryConsent(hold ?? "asks-first", approach),
  }));
  return `${text}\n\`\`\`json\n${JSON.stringify(structured, null, 2)}\n\`\`\``;
}
