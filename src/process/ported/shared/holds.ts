
/**
 * Where a way names the crewmate's write where the project lives, which
 * `softHoldWords` fills with its reader's name for that write: a crewmate
 * served commands reads it as a command, everyone else as `github_write`.
 */
const WRITE_SLOT = "{write}";

/**
 * Every hold the app places on work, in one list, each with its level
 * (INF-242's plan, moves 2 and 3 of INF-484; docs/delivery-rigor.md, "The
 * holds"). A hold is `fixed` only when no word of the captain's changes
 * what it rests on - a physical limit or a fact outside the app. One that
 * rests on a fact the app holds, on his own consent or on a number the app
 * made up is `soft`: his words, relayed by the first mate as one recorded
 * override (`HoldOverride`), pass it. Which level a hold takes is a
 * judgment its author and reviewer make by the four questions, never a
 * lint; `scripts/holds.ts` in `pnpm check` only keeps this list, its sites
 * and the docs table in step.
 *
 * Each site cites its hold through `overridePasses`, `softHoldWords` or
 * `fixedHoldWords`, so a refusal names its kind and every kind here has a
 * site. A soft hold with `way` is passed by the captain's words another
 * way, which the refusal already names; every other soft hold is passed by
 * the override.
 */
export const HOLDS = {
  "asks-first": {
    level: "soft",
    restsOn: "consent",
    name: "asking first",
  },
  decisions: {
    level: "soft",
    restsOn: "record",
    name: "the open decisions",
  },
  waits: {
    level: "soft",
    restsOn: "record",
    name: "the waits",
  },
  parts: {
    level: "soft",
    restsOn: "record",
    name: "the open parts",
  },
  checks: {
    level: "soft",
    restsOn: "record",
    name: "the checks",
  },
  proof: {
    level: "soft",
    restsOn: "record",
    name: "the delivery proof",
  },
  story: {
    level: "soft",
    restsOn: "consent",
    name: "the saved story",
  },
  escalation: {
    level: "soft",
    restsOn: "made-up number",
    name: "the stronger-model limit",
    way: "the captain names the model",
  },
  "program-bound": {
    level: "soft",
    restsOn: "consent",
    name: "the program's bound",
    way: "on the captain's words the crewmate that started it raises it with start_program, or the first mate with update_task program_bound",
  },
  "start-waits": {
    level: "soft",
    restsOn: "record",
    name: "a start's waits",
    way: "the first mate removes the wait on the captain's words",
  },
  // i18n-exempt: hold words served to the agents in their soft-hold sentence, not shown to a person
  "card-question": {
    level: "soft",
    restsOn: "consent",
    name: "the open question card",
    way: "the first mate has read the captain's answer on that card, the captain types their own words, or the first mate withdraws the card, and the first mate starts the task again",
  },
  "load-line": {
    level: "soft",
    restsOn: "record",
    name: "the heavy-run line",
  },
  "cost-limit": {
    level: "soft",
    restsOn: "consent",
    name: "the cost limit",
  },
  // i18n-exempt: hold words served to the agents in their soft-hold sentence, not shown to a person
  "model-levels": {
    level: "soft",
    restsOn: "record",
    name: "the model levels",
    way: "the captain places a model that can take it on a level in Settings, names one for the task, or adds a sign-in that serves one where it runs",
  },
  // i18n-exempt: hold words served to the agents in their soft-hold sentence, not shown to a person
  "kept-write": {
    level: "soft",
    restsOn: "consent",
    name: "the kept write",
    way: `the captain clicks the button that sends it, or ${WRITE_SLOT} names as its allowance a yes that still stands and covers it: a direction the task's crew is served, heard from the captain, by its d: id, a card on the task's Already allowed list, or standing for the captain's standing override`,
  },
  // i18n-exempt: the merge refusal is served to agents in English
  "draft-review-only": {
    level: "soft",
    restsOn: "consent",
    name: "the review-only merge hold",
    way: "the captain chooses Send for review only if this pull request is still a draft, then clicks Merge on its current merge card; neither words nor an override pass it",
  },
  "host-rules": {
    level: "fixed",
    restsOn: "outside fact",
    name: "the rules where the project lives",
  },
  "nothing-to-merge": {
    level: "fixed",
    restsOn: "physical limit",
    name: "nothing to merge",
  },
  "sign-in": {
    level: "fixed",
    restsOn: "outside fact",
    name: "the sign-in",
  },
  "sent-once": {
    level: "fixed",
    restsOn: "outside fact",
    name: "sending once",
  },
  "recorded-path": {
    level: "fixed",
    restsOn: "physical limit",
    name: "the recorded path",
  },
} as const satisfies Record<
  string,
  {
    level: "soft" | "fixed";
    restsOn: "consent" | "record" | "made-up number" | "outside fact" | "physical limit";
    name: string;
    way?: string;
  }
>;

export type HoldKind = keyof typeof HOLDS;


export const HOLD_KINDS = Object.keys(HOLDS) as HoldKind[];

