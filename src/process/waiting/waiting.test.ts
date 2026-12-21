import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  PRESS_INSTRUCTIONS,
  CALL_SETUP,
  MOVING_CALL_SETUP,
  CALL_INSTRUCTIONS,
  MARKING_INSTRUCTIONS,
  PRESS_TOOL,
  WORK_TOOL,
  movedResult,
  cardInstructions,
} from "../ported/core/prompts/liveVoiceCall.ts";
import { VOICE_CARD_ACTS, VOICE_MOVES } from "../ported/shared/voiceMoves.ts";
import { WAITING_TEXTS } from "./waiting.ts";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const SKILLS = join(ROOT, "resources/process/personal-workspace/skills");

const filesUnder = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? filesUnder(join(dir, entry.name))
      : [join(dir, entry.name)],
  );

/** Where the app is meant: its name as a word, or as a command's prefix. */
const APP_NAME = /\bInfinitary\b|(?<![\w.@-])infinitary-(?=[a-z])/;

describe("the waiting list", () => {
  it("names each body of text once, with its words", () => {
    const names = WAITING_TEXTS.map((text) => text.name);
    expect(new Set(names).size).toBe(names.length);
    for (const text of WAITING_TEXTS) {
      expect(text.what, text.name).not.toBe("");
      expect(text.files.length, text.name).toBeGreaterThan(0);
    }
  });

  it("names files that exist", () => {
    for (const text of WAITING_TEXTS) {
      for (const file of text.files)
        expect(existsSync(join(ROOT, file)), file).toBe(true);
    }
  });

  it("names every file of the personal-workspace skills, and every skill", () => {
    const named = new Set(
      WAITING_TEXTS.filter(
        (t) => t.waitsFor === "the personal workspace",
      ).flatMap((t) => t.files),
    );
    expect(
      filesUnder(SKILLS)
        .map((file) => file.slice(ROOT.length))
        .sort(),
    ).toEqual([...named].sort());
    const skills = readdirSync(SKILLS).sort();
    expect(skills).toEqual([
      "clock-timer-scratchpad",
      "github-prs",
      "personal-panel",
      "quota",
      "runbooks",
      "tasks-and-feed",
      "usage",
    ]);
    for (const skill of skills)
      expect(existsSync(join(SKILLS, skill, "SKILL.md")), skill).toBe(true);
  });
});

describe("the personal-workspace skills", () => {
  it("name the app Crew, never Infinitary or an infinitary- command", () => {
    for (const file of filesUnder(SKILLS))
      expect(readFileSync(file, "utf8"), file).not.toMatch(APP_NAME);
  });
});

describe("the live voice prompt", () => {
  it("builds its setups with the tools it names", () => {
    expect(CALL_SETUP.tools).toEqual([WORK_TOOL]);
    expect(MOVING_CALL_SETUP.tools).toEqual([WORK_TOOL, PRESS_TOOL]);
    expect(MOVING_CALL_SETUP.instructions).toBe(
      `${CALL_INSTRUCTIONS}\n\n${PRESS_INSTRUCTIONS}`,
    );
    expect(CALL_SETUP.marking).toBe(MARKING_INSTRUCTIONS);
  });

  it("lists every move and act in the press tool's description", () => {
    for (const id of [...VOICE_MOVES, ...VOICE_CARD_ACTS])
      expect(PRESS_TOOL.description).toContain(id);
    expect(PRESS_TOOL.parameters.move?.options).toEqual([
      ...VOICE_MOVES,
      ...VOICE_CARD_ACTS,
    ]);
  });

  it("calls the app Crew in every text it serves", () => {
    for (const text of [
      CALL_INSTRUCTIONS,
      MARKING_INSTRUCTIONS,
      PRESS_INSTRUCTIONS,
      PRESS_TOOL.description,
    ]) {
      expect(text).not.toMatch(APP_NAME);
    }
    expect(CALL_INSTRUCTIONS).toContain("You are the first mate of Crew,");
    expect(MARKING_INSTRUCTIONS).toContain("You are the first mate of Crew,");
  });

  it("builds what the voice hears", () => {
    expect(movedResult("cards.next", "Release notes", "aside")).toBe(
      'Done: show the next card. The card in front now: "Release notes". It was put aside; it is back on the stack now. Say where it was. Say what moved in a few words.',
    );
    expect(cardInstructions("Rules.", undefined)).toBe(
      "Rules.\n\nNo card is in front of the captain right now.",
    );
  });
});
