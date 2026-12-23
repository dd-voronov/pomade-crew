import { expect, type Page } from "@playwright/test";
import type { FakeHost } from "pomade-kit/fake-host";

/** Gives the window another size, with Pomade's popups placed anew in it, and waits until nothing moves any more. */
export async function resize(page: Page, fake: FakeHost, size: { width: number; height: number }): Promise<void> {
  fake.popupFrameSize = size;
  await page.setViewportSize(size);
  // Pomade places the popups anew in a window of another size; the fake host does on a change of them.
  const held = fake as unknown as { popupModels: Map<object, object>; setPopups: (frame: object, model: object) => void };
  for (const [frame, model] of [...held.popupModels]) held.setPopups(frame, { ...model });
  // Nothing moves any more.
  let last = "";
  await expect(async () => {
    const seen = (await page.screenshot({ animations: "disabled" })).toString("base64");
    const still = seen === last;
    last = seen;
    expect(still).toBe(true);
  }).toPass();
}
