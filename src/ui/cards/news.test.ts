import { expect, it } from "vitest";

import { setMacHours } from "../core/macClock";
import { newsLook, withMarks } from "./news";

// These sentences are read with 24 hours; `src/ui/core/time.test.ts` holds both.
setMacHours("h23");

it("counts what is new and what is gone", () => {
  const changed = (added: number, removed: number) => newsLook({ is: "changed", at: 0, added, removed, rewritten: false }, 0).text;
  expect([changed(2, 1), changed(1, 0), changed(0, 1), changed(0, 3), changed(0, 0)]).toEqual(["2 parts new, 1 removed.", "1 part new.", "1 part removed.", "3 parts removed.", "Its buttons or facts are new."]);
});

it("says when it changed, today or before", () => {
  const now = new Date(2026, 5, 10, 18, 0).getTime();
  const lead = (at: Date) => newsLook({ is: "changed", at: at.getTime(), added: 1, removed: 0, rewritten: true }, now).lead;
  expect([lead(new Date(2026, 5, 10, 14, 2)), lead(new Date(2026, 5, 9, 14, 2)), lead(new Date(2026, 5, 1, 14, 2))]).toEqual(["Rewritten at 14:02.", "Rewritten yesterday.", "Rewritten on 1 Jun."]);
});

it("marks the tags the engine names, and nothing where no tag starts", () => {
  const body = "<p>Old</p><p class=\"a\">New</p><ul><li>One</li></ul>";
  expect(withMarks(body, [10, body.indexOf("<li>")])).toBe('<p>Old</p><p data-crew-new class="a">New</p><ul><li data-crew-new>One</li></ul>');
  expect(withMarks(body, [3, 7, 900])).toBe(body);
});
