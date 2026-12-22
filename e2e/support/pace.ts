import type { Page } from "@playwright/test";

/** What the Owner takes at the least before a press that is meant: one that follows sooner goes on from the last, and does nothing. */
export async function aMoment(page: Page, ms = 750): Promise<void> {
  // eslint-disable-next-line playwright/no-wait-for-timeout -- the time between two presses is what counts, and nothing shows it
  await page.waitForTimeout(ms);
}

/** For what a landing ends in: one that finds something in its way looks again after 10 seconds. */
export const LANDS = { timeout: 30_000 };
