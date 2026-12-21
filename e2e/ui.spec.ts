import { expect, test } from "@playwright/test";

import { APP_PORT, HARNESS_PORT } from "./support/ports";

const APP = `http://localhost:${APP_PORT}/`;

test("the Crew tab connects to its host", async ({ page }) => {
  await page.goto(`http://localhost:${HARNESS_PORT}/harness.html?app=${encodeURIComponent(APP)}`);
  const crew = page.frameLocator("iframe");
  await expect(crew.getByRole("heading", { name: "Crew" })).toBeVisible();
  await expect(crew.getByText("No cards yet.")).toBeVisible();
});

test("a plain browser says that Crew runs inside Pomade", async ({ page }) => {
  await page.goto(APP);
  await expect(page.getByText("Crew runs inside Pomade.")).toBeVisible();
});
