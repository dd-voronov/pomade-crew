import { expect, it } from "vitest";

import { carryWords } from "./carryWords";

it.each([
  [{ typed: true, files: 0, comments: 0 }, ""],
  [{ typed: false, files: 1, comments: 0 }, "1 file goes with any button"],
  [{ typed: false, files: 2, comments: 0 }, "2 files go with any button"],
  [{ typed: true, files: 0, comments: 2 }, "Your message and 2 comments go with any button"],
  [{ typed: true, files: 1, comments: 0 }, "Your message and 1 file go with any button"],
  [{ typed: true, files: 2, comments: 1 }, "Your message, 2 files and 1 comment go with any button"],
])("%o goes along as: %s", (what, words) => {
  expect(carryWords(what)).toBe(words);
});
