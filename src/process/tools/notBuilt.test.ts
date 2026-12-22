import { expect, it } from "vitest";

import { notBuiltAnswer } from "./notBuilt.ts";

it.each(["app_command", "pomade-crew-card close"])("answers a call of %s in the same words, naming it", (called) => {
  expect(notBuiltAnswer(called)).toBe(
    `Crew has not built ${called}. Nothing was done; do not call it again. Go on without it, and say what that leaves open.`,
  );
});
