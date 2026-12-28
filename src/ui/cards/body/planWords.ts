// The parts of a plan that an engine draws, in the words and the order Crew shows them. The engine names each run of its
// own words by a fact in `data-inf-said` (`engine/src/shared/i18n/said.ts`), so whoever draws the card may word it.

import { escapeHtml } from "./html";

const SAID = /<([a-z]+)([^>]*) data-inf-said="([^"]*)"([^>]*)>[^<]*<\/\1>/g;
const CRITIQUE = /<p class="inf-plan-critique"[^>]*>[^<]*<\/p>/;
const CHART = /<section class="inf-plan-parts"/;
const TICK_HINT = "A second crewmate reads this part’s change before you merge it";

/** Crew's words for a fact, as markup; undefined where the engine's own stay. */
function wordsFor(fact: string): string | undefined {
  try {
    const { m, a } = JSON.parse(fact.replaceAll("&quot;", '"').replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&")) as { m?: unknown; a?: { part?: unknown } };
    // The row says which part it is, but to a screen reader the ticks would all be the same.
    if (m === "planPartCareful") return `Careful review<span class="crew-unseen"> of part ${escapeHtml(String(a?.part))}</span>`;
    if (m === "planPartsBarsNote") return "A bar shows the order, not how long it takes";
  } catch {
    // No fact of the engine's.
  }
  return undefined;
}

/** What became of a critique stands before the chart, which may be longer than what is seen. */
export function withPlanWords(markup: string): string {
  const worded = markup
    .replace(SAID, (whole, tag: string, before: string, fact: string, after: string) => {
      const words = wordsFor(fact);
      return words === undefined ? whole : `<${tag}${before}${after}>${words}</${tag}>`;
    })
    .replaceAll('<label class="inf-plan-careful">', `<label class="inf-plan-careful" title="${TICK_HINT}">`);
  const [line] = CRITIQUE.exec(worded) ?? [];
  if (line === undefined || !CHART.test(worded)) return worded;
  return worded.replace(line, () => "").replace(CHART, (chart) => line + chart);
}

export const hasCritique = (body: string): boolean => CRITIQUE.test(body);
