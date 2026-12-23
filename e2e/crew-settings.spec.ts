// The settings of a crew that works in its own sessions.

import { expect, test } from "@playwright/test";

import { type CrewSettings, GOOD_CODE, NORA, REFUSAL, SIGN_IN_PAGE, withCrewSettings } from "./support/crewSettings";
import { aMoment } from "./support/pace";

const signIn = ({ settings }: CrewSettings) => settings.getByRole("region", { name: "The crew’s sign-in" });

test("the crew's sign-in stands in the place of the agents for crewmates, and says who is signed in", async ({ page }) => {
  await withCrewSettings(
    page,
    async (window) => {
      await expect(signIn(window)).toContainText("Signed in as nora@example.com");
      await expect(signIn(window)).toContainText("Claude Max");
      await expect(window.settings.getByRole("group", { name: "Card width" })).toBeVisible();
      await expect(window.settings.getByText("Agents for crewmates")).toHaveCount(0);
      expect(JSON.stringify(window.fake.state)).not.toContain(NORA.email);
    },
    { who: NORA },
  );
});

test("the Owner signs in: Claude's page, then the code it shows", async ({ page }) => {
  await withCrewSettings(page, async (window) => {
    const section = signIn(window);
    await expect(section).toContainText("Not signed in");
    await expect(section).toContainText("The crew waits until you sign in.");
    await section.getByRole("button", { name: "Sign in" }).click();
    const opens = section.getByRole("button", { name: "Open the page" });
    await expect(opens).toBeDisabled();
    window.goOn();
    await opens.click();
    await expect.poll(() => window.fake.openedLinks).toMatchObject([{ url: SIGN_IN_PAGE }]);
    const code = section.getByLabel("The code");
    await expect(section.getByRole("button", { name: "Sign in" })).toBeDisabled();
    await code.fill(` ${GOOD_CODE} `);
    await code.press("Enter");
    await expect(section.getByRole("button", { name: "Signing in…" })).toBeDisabled();
    window.goOn();
    await expect(section).toContainText("Signed in as nora@example.com");
  });
});

test("a refused code stays with the reason until a new one is asked for, whose page then opens", async ({ page }) => {
  await withCrewSettings(page, async (window) => {
    const section = signIn(window);
    await section.getByRole("button", { name: "Sign in" }).click();
    await expect(section.getByRole("button", { name: "Open the page" })).toBeVisible();
    window.goOn();
    await section.getByLabel("The code").fill("old-code");
    await section.getByRole("button", { name: "Sign in" }).click();
    await expect(section.getByRole("button", { name: "Signing in…" })).toBeVisible();
    window.goOn();
    await expect(section.getByRole("alert")).toContainText(`Claude did not take this code. A code works once, for a few minutes.Claude Code says: ${REFUSAL}`);
    await expect(section.getByLabel("The code")).toHaveValue("old-code");
    expect(window.fake.openedLinks).toEqual([]);
    await section.getByRole("button", { name: "Get a new code" }).click();
    await expect(section.getByRole("alert")).toHaveCount(0);
    window.goOn();
    await expect.poll(() => window.fake.openedLinks).toMatchObject([{ url: SIGN_IN_PAGE }]);
    await expect(section.getByLabel("The code")).toHaveValue("");
    await section.getByRole("button", { name: "Cancel" }).click();
    await expect(section).toContainText("Not signed in");
    await expect(section.getByRole("alert")).toHaveCount(0);
  });
});

test("signing out asks first, says who stops, and tells when Claude Code did not do it", async ({ page }) => {
  await withCrewSettings(
    page,
    async (window) => {
      const section = signIn(window);
      await expect(section).toContainText("Signed in as");
      window.claude.crewmates = 5;
      await section.getByRole("button", { name: "Sign out" }).click();
      await expect(section).toContainText("5 crewmates stop at once. Their work is kept.");
      await section.getByRole("button", { name: "Cancel" }).click();
      await expect(section).toContainText("Signed in as nora@example.com");
      window.claude.stuck = true;
      for (const words of ["Claude Code did not sign out. Try again.", "Not signed in"]) {
        await section.getByRole("button", { name: "Sign out" }).click();
        await aMoment(page);
        await section.getByRole("button", { name: "Sign out" }).click();
        await expect(section).toContainText(words);
        window.claude.stuck = false;
        await aMoment(page);
      }
    },
    { who: NORA },
  );
});

test("a sign-in Claude no longer takes and a limit that is used up are said", async ({ page }) => {
  await withCrewSettings(
    page,
    async (window) => {
      const section = signIn(window);
      await expect(section).toContainText("Claude Max");
      window.account.heard({ kind: "reading", about: "five_hour", refused: true, whole: {} });
      await expect(section).toContainText("The 5-hour limit is used up");
      window.account.heard({ kind: "cut-off", about: "signed_out", refused: true, whole: {} });
      await expect(section).toContainText("Sign in again");
      await expect(section).toContainText("Claude no longer takes the sign-in of nora@example.com.");
      await expect(section.getByRole("button", { name: "Sign in" })).toBeEnabled();
    },
    { who: NORA },
  );
});

test("when Claude Code does not say who is signed in, the page says so and asks again at a press", async ({ page }) => {
  await withCrewSettings(
    page,
    async (window) => {
      const section = signIn(window);
      await expect(section).toContainText("Signed in as");
      window.claude.silent = true;
      window.claude.who = undefined;
      await section.getByRole("button", { name: "Sign out" }).click();
      await aMoment(page);
      await section.getByRole("button", { name: "Sign out" }).click();
      await expect(section).toContainText("Nobody can tell who is signed in");
      await expect(section).toContainText("Claude Code did not say who is signed in.");
      window.claude.silent = false;
      await section.getByRole("button", { name: "Try again" }).click();
      await expect(section).toContainText("Not signed in");
    },
    { who: NORA },
  );
});
