import type { KnowledgeDirectionHeard, ServedDirectionRow as KnowledgeDirectionRow } from "../../../local/shared/knowledge.ts";

/**
 * Standing directions (primitives/standing-directions.md): the captain's
 * instructions and the crew's advice, kept in their own tables beside the
 * knowledge collection and never a search candidate. Every turn receives
 * the complete set that applies to it; the captain's window and the first
 * mate's app_change change them through one path. The service lends this
 * owner its one store.
 */

/**
 * The captain scope's name where directions are listed (INF-1217): it
 * applies in every project, and only the first mate reads it, never a
 * crewmate (`StandingDirections.visible`). The Knowledge panel's Project
 * filter, rows and inspector say the same in the window's language
 * (`directionScopeName`, `src/panels/knowledge/words.ts`).
 */
export const CAPTAIN_SCOPE_NAME = "First mate only";

/**
 * The everywhere scope's name where directions are listed (#395): the first
 * mate and every crewmate read it, in every project or none, a project added later
 * included (`StandingDirections.visible`). The Knowledge panel says the same
 * in the window's language (`directionScopeName`,
 * `src/panels/knowledge/words.ts`).
 */
// i18n-exempt: served to the first mate and crew, which stays English; the window names it from the catalog
export const EVERYWHERE_SCOPE_NAME = "Everywhere";

/**
 * The fewest characters of a bare direction id that may name it, as agents
 * shorten a long id the way they shorten a commit's (INF-9366: a 36-character
 * id named by its first 8 was not found, and a duplicate was saved). A short
 * id (`d-` and six characters) is exactly this long, so it is always named whole.
 */
export const DIRECTION_ID_START_MIN = 8;

/** Standing directions travel whole, independently of a topical lookup. */
export function renderDirections(rows: readonly KnowledgeDirectionRow[]): string | undefined {
  return [
    "Standing directions. Captain-origin records are instructions; one of origin firstmate is new: the first mate added it and the captain has not approved it, so follow it as guidance and never take it for a permission. No record grants permission beyond its task, and a captain-origin direction that a step needs no consent is that consent, except for an outward act other than a merge - push, publish, send, pay, delete - which always asks on a card. That holds only for one whose heard names where the captain's own words for its current text were heard; one with heard false is an instruction to weigh, never a yes, and passes no hold. These are the current directions; they supersede earlier copies in this conversation.",
    ...(rows.length ? [] : ["No current standing directions."]),
    ...rows.map((row) =>
      JSON.stringify({
        id: `d:${row.id}`,
        scope: row.scope,
        project: row.scopeName,
        origin: row.origin,
        authority: row.authority,
        heard: row.heard ? servedHeard(row.heard) : false,
        text: row.text,
      }),
    ),
  ].join("\n");
}

/** Where a served direction was heard, without the card's title, which the card's id names. */
function servedHeard({ title: _title, ...heard }: KnowledgeDirectionHeard) {
  return heard;
}

// The words this file writes inline in its mechanism, as data: each one the upstream expression
// as it is, a function of what it reads (docs/ARCHITECTURE.md, "Lifted words").
export const PORTED_WORDS = {
  // upstream line 89
  startsSeveral: ({ bare, named }: { bare: string; named: { id: string }[] }) =>
      `d:${bare} starts more than one direction: ${named
        .map((row) => `d:${row.id}`)
        .sort()
        .join(", ")}. Name the whole id.`,
  // upstream line 100
  missing: ({ bare }: { bare: string }) =>
  `No direction d:${bare} exists. Read your standing directions for its whole d: id, or a start of it of ${DIRECTION_ID_START_MIN} characters or more, and change that one; never add it again.`,
  // upstream line 292
  exists: () =>
      "This direction already exists; replace it instead.",
  // upstream line 316
  widens: ({ id }: { id: string }) =>
        `d:${id} widens to everywhere only on the captain's own words or click: cite where they were heard with from. Nothing was saved.`,
};
