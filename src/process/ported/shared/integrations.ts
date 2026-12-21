
/**
 * The app's approval card buttons in English: an unsafe data reader's card
 * (`forgeApprovalCard.ts`) draws them as they are, the crew's click wake
 * names `task` from here, and keyboard journeys press them. `task` is the
 * allowance for the rest of the asking task (INF-2993), offered only on a
 * crewmate's ask; an integration approval card draws each in the reader's
 * language instead (`integrationApprovalLabel`).
 */
export const INTEGRATION_APPROVAL_WORDS = {
  always: "Always allow",
  task: "Allow for this task",
  once: "Only this time",
  deny: "Not now",
} as const;
