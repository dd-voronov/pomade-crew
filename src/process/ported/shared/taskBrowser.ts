
/**
 * How a crewmate speaks of a payment or submission the site never confirmed
 * (docs/task-browser.md, "A final submission"): it stays unknown until the
 * seller or its payment service shows what happened, and the crewmate never
 * guesses either way. The browser's purchase review and every browser wake
 * that meets an unknown outcome carry these same words.
 */
export const UNKNOWN_OUTCOME_WORDS =
  "Until the seller or its payment service shows the result, say plainly you do not know whether it went through: a missing booking or charge proves nothing, so never guess either way or suggest trying again.";


/** The longest reason, and next step, a crewmate's request for help carries. */
export const TASK_BROWSER_REQUEST_MAX = 200;

/**
 * What a crewmate is told after a saved sign-in was used: how to say on
 * its next request card that the saved sign-in did not sign the page in.
 */
export const SAVED_SIGN_IN_FAILED_WORDS =
  "If the site still asks for a sign-in, the kept one has ended: ask the captain again on a card with browser_handoff carrying saved_failed true and browser_sign_in true, so the next card leads with the captain signing in.";
