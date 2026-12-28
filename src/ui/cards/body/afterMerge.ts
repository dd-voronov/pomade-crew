// What happens after a card's merge, as one strip inside the body, so it scrolls with the body and takes none
// of its room. The markup and the words are Infinitary's (`src/renderer/src/cards/afterMergeStrip.ts` and its
// message catalog, MIT: LICENSE beside this file).

import { type Card, mergeEffectOf } from "pomade-kit/cards";

import { escapeHtml as text } from "./html";

const DOERS = {
  crewmate: "A crewmate does this in a working copy",
  firstmate: "Your Group Leader does this in the app; no crewmate starts",
};

/** Whether the steps wait for this card's merge: it has a merge button, or the risk only a merge card has. */
const merges = (card: Pick<Card, "actions" | "risk">): boolean => card.risk !== undefined || card.actions.some((action) => mergeEffectOf(action));

const section = (lead: string, who: "captain" | "crew", items: string[]): string =>
  items.length === 0 ? "" : `<section aria-label="${text(lead)}"><p data-crew-lead="${who}">${text(lead)}</p><ul>${items.join("")}</ul></section>`;

type Shown = Pick<Card, "body" | "actions" | "risk" | "requiredActions" | "afterMerge">;

/**
 * The strip and its place: it ends a merge card's body, once the change itself has been read, and leads the
 * body of a card that merges nothing, whose steps wait for no merge. Nothing for a card with no steps, nor for a plan in
 * whose body an engine has drawn them.
 */
export function afterMergeStrip(card: Shown): { lead: string; trail: string } {
  if (card.body.includes("data-inf-plan-steps")) return { lead: "", trail: "" };
  const yours = (card.requiredActions ?? []).map((action) => {
    const waits = [
      ...(action.moment === "tag" ? [action.moment_tag ? `a tag matching ${action.moment_tag} holds that work` : "a tag holds that work"] : []),
      ...(action.waits_for ? [`${action.waits_for.why} arrives`] : []),
    ];
    const lines = [action.consequence, ...(action.whyOnlyYou ? [`Why only you: ${action.whyOnlyYou}`] : []), ...waits.map((need) => `Asks you after ${need}`)];
    return `<li><span>${text(`${action.title} · ${action.target}`)}</span>${lines.map((line) => `<p>${text(line)}</p>`).join("")}</li>`;
  });
  const crews = (card.afterMerge ?? []).map((step) => {
    const lines = [
      ...(step.goal ? [step.goal] : []),
      ...(step.waitsFor?.length ? [`Starts once ${new Intl.ListFormat("en").format(step.waitsFor)} ${step.waitsFor.length === 1 ? "merges" : "merge"} too`] : []),
      ...(step.uses ? [`Your own merge click allows it to use: ${step.uses}`] : []),
      DOERS[step.doer ?? "crewmate"],
    ];
    const key = step.key ? `<span class="inf-mono">${text(step.key)}</span> ` : "";
    return `<li><span>${key}${text(step.title)}</span>${lines.map((line) => `<p>${text(line)}</p>`).join("")}</li>`;
  });
  if (yours.length + crews.length === 0) return { lead: "", trail: "" };
  const atEnd = merges(card);
  const strip = `<div data-crew-after-merge="${atEnd ? "end" : "start"}">${section(atEnd ? "After merging, you need to…" : "Steps only you can do", "captain", yours)}${section("After merging, the crew starts", "crew", crews)}</div>`;
  return atEnd ? { lead: "", trail: strip } : { lead: strip, trail: "" };
}
