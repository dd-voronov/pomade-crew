// What of Infinitary's keeps its name in the engine's tree. What gets Crew's: `src/process/wordMap.test.ts`.

import { expect, it } from "vitest";

import { engineWords } from "../../scripts/engine/engineWords.ts";

it("keeps Infinitary's releases under one name, alone and at the end of an address", () => {
  const named = ['"infinitary-v"', '"infinitary-alpha-v"', "`infinitary-v${version}`", "infinitary-alpha-v0.1.26-alpha.43", "infinitary-v#{version}/Infinitary-#{version}-universal.zip", "infinitary-updates.json", "Infinitary-0.1.25-universal.zip", "`Infinitary-${version}-windows-x64.zip`"];
  for (const name of named) expect(engineWords(name)).toBe(name);
  const address = "https://github.com/infinitary-labs/homebrew-tap/releases/download/infinitary-v0.1.25/Infinitary-0.1.25-universal.zip";
  expect(engineWords(address)).toBe(address);
});

it("gives the app Crew's name beside them", () => {
  expect(engineWords("Quit Infinitary and open Infinitary.app")).toBe("Quit Crew and open Crew.app");
  expect(engineWords("toMatch(/^inf\\//)")).toBe("toMatch(/^crew\\//)");
});
