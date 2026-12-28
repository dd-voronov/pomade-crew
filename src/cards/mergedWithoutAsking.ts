// The list Crew puts on a Group Leader's result card: what merged without asking the Owner, and the words of the standing
// direction each merge was under. It is Crew's, so that no such merge goes unsaid.

import { escapeCardText } from "../process/ported/core/orchestrator/cardText.ts";

/** A merge under a standing direction; `direction` is the line's words. */
export type MergedUnder = { taskId: string; key: string; title: string; direction: string };

const MARK = "data-crew-merged";
const BLOCK = new RegExp(`<section ${MARK}="">.*?</section>`, "gs");
const ITEM = new RegExp(`<li ${MARK}="([^"]+)">.*?</li>`, "gs");

const itemOf = ({ taskId, key, title, direction }: MergedUnder): string =>
  `<li ${MARK}="${escapeCardText(taskId)}"><strong>${escapeCardText(key)}</strong> ${escapeCardText(title)}: under “${escapeCardText(direction)}”</li>`;

/** The body with the list at its end: what the card's version before listed, then these. */
export function withMergedList(body: string, merges: readonly MergedUnder[], before = ""): string {
  const items = new Map([...before.matchAll(BLOCK)].flatMap(([block]) => [...block.matchAll(ITEM)].map(([item, id = ""]) => [id, item] as const)));
  for (const merge of merges) items.set(merge.taskId, itemOf(merge));
  // An agent that revises its card may send the last list back with it.
  const own = body.replace(BLOCK, "");
  return items.size === 0 ? own : `${own}<section ${MARK}=""><h3>Merged without asking</h3><ul>${[...items.values()].join("")}</ul></section>`;
}
