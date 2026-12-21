import { expect, test } from "@playwright/test";
import type { FakeHost } from "pomade-kit/fake-host";

import { APP_PORT, HARNESS_PORT } from "./support/ports";

declare global {
  interface Window {
    fakeHost: FakeHost;
  }
}

const APP = `http://localhost:${APP_PORT}/`;

test("the Crew tab connects to its host", async ({ page }) => {
  await page.goto(`http://localhost:${HARNESS_PORT}/harness.html?app=${encodeURIComponent(APP)}`);
  const crew = page.frameLocator("iframe");
  await expect(crew.getByRole("heading", { name: "Crew" })).toBeVisible();
  await expect(crew.getByText("No cards yet.")).toBeVisible();
});

test("the tab says where the skill for agents is until the notice is dismissed", async ({ page }) => {
  await page.goto(`http://localhost:${HARNESS_PORT}/harness.html?app=${encodeURIComponent(APP)}`);
  const crew = page.frameLocator("iframe");
  const notice = crew.getByRole("complementary", { name: "Skill for agents" });
  await expect(notice).toContainText("pomade-crew-cards, at /fake/apps/pomade-crew/skills/pomade-crew-cards.");
  await notice.getByRole("button", { name: "Got it" }).click();
  await expect(notice).toBeHidden();
  await expect.poll(() => page.evaluate(() => window.fakeHost.state.skillNoticeDismissed)).toBe(true);

  await crew.locator("body").evaluate(() => location.reload());
  await expect(crew.getByText("No cards yet.")).toBeVisible();
  await expect(notice).toBeHidden();
});

test("the build ships the skill the manifest names", async ({ request }) => {
  const manifest = (await (await request.get(`${APP}manifest.json`)).json()) as { skills: string[] };
  for (const folder of manifest.skills) {
    const skill = await request.get(`${APP}${folder}/SKILL.md`);
    expect(await skill.text()).toMatch(/^---\nname: pomade-crew-cards\n/);
  }
  expect(manifest.skills).toHaveLength(1);
});

test("a plain browser says that Crew runs inside Pomade", async ({ page }) => {
  await page.goto(APP);
  await expect(page.getByText("Crew runs inside Pomade.")).toBeVisible();
});
