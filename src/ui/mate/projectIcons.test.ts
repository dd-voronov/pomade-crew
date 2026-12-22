import { expect, it } from "vitest";

import { iconsOf } from "./projectIcons";

it("has the projects with an icon, and neither one with none chosen nor one of a Pomade that sends none", () => {
  const rocket = { kind: "emoji", text: "🚀" } as const;
  expect([...iconsOf([{ id: "quizlab", icon: rocket }, { id: "bakery", icon: null }, { id: "mill" }])]).toEqual([["quizlab", rocket]]);
});
