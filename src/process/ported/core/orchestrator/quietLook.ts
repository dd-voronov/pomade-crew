import type { KindWords } from "./wakes";


/** The wake a crewmate waits for that the app times, read off its record. */
export type QuietLookWait =
  /** Its change's checks, which the check watch reads (`delivery.ciWatch`). */
  | { kind: "checks" }
  /** A workflow run the app watches for it (`delivery.runWatches`). */
  | { kind: "run"; name: string; runId: number }
  /** Its own check-back, whose time the at-time gate keeps. */
  | { kind: "check-back"; waitingFor: string; until: number }
  /** The first mate's hold on it until a time. */
  | { kind: "hold"; reason?: string; until: number };


export type QuietLookFactsKind = {
  /** A quiet look (`quietLook.ts`): the wait it names, and how long until a timed one is due. */
  kind: "quiet-look";
  wait: QuietLookWait;
  /** For a check-back or hold, how long from the look until it is due. */
  dueMs?: number;
};

/**
 * The look's opening words, which only the host writes: the task's kept
 * session tells a look's prompt by them (`CrewActions`).
 */
// i18n-exempt: served to the crewmate's model, never shown to a person
export const QUIET_LOOK_OPENING =
  "Nothing new has arrived; this message only keeps your conversation ready.";

/**
 * The look's words, the ones the try-quiet-look check found a real Claude
 * crewmate answers in one request with no tool call (INF-11333): what it
 * still waits for and when the app wakes it.
 */
export const QUIET_LOOK_WORDS: KindWords<QuietLookFactsKind> = {
  "quiet-look": (facts) => {
    const { what, when } = lookFills(facts);
    // i18n-exempt: served to the crewmate's model
    return `${QUIET_LOOK_OPENING} You still wait for ${what}, and the app wakes you ${when}. End this turn now with no tool call.`;
  },
};

function lookFills(facts: QuietLookFactsKind): { what: string; when: string } {
  const minutes = Math.max(1, Math.round((facts.dueMs ?? 0) / 60_000));
  const wait = facts.wait;
  // i18n-exempt: served to the crewmate's model, as the look's words are
  switch (wait.kind) {
    case "checks":
      return { what: "the checks on your change, which the app watches", when: "when they finish" };
    case "run":
      return {
        what: `${wait.name} (run ${wait.runId}), which the app watches`,
        when: "when that run ends",
      };
    case "check-back":
      return {
        what: `your check-back: "${wait.waitingFor}"`,
        when: `in about ${minutes} minutes, when your check-back is due`,
      };
    case "hold":
      return {
        what: `the first mate's hold${wait.reason ? `: "${wait.reason}"` : ""}`,
        when: `in about ${minutes} minutes, when the hold ends`,
      };
  }
}

