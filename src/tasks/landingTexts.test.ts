import { expect, it } from "vitest";

import { notLandedText } from "./landingTexts.ts";

it("tells a crewmate whose merge failed to leave the files the Owner put back where they are", () => {
  const task = { id: "0000000a", key: "QUIZ-1", title: "Add a timer", branch: "crew/timer" };
  const text = (putBack: string[]): string => notLandedText(task, { cardId: "card-1", why: "The branch and main changed the same lines.", drop: false, putBack });
  expect(text(["docs/plan.md"])).toContain("Crew has put docs/plan.md back on your branch in a commit of its own: leave it there.");
  expect(text([])).not.toContain("commit of its own");
});
