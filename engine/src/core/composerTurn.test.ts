import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { scratchDir } from "../../tests/helpers/scratchDirs";
import { prepareComposerTurn, WHOLE_FILE_CHARS } from "./composerTurn";
import {
  CUT_FILE_FIRSTMATE_HINT,
  initOverflowDir,
  WHOLE_FILE_FIRSTMATE_HINT,
  withoutFirstmateHint,
} from "./overflow";

beforeEach(() => initOverflowDir(scratchDir("crew-composer-turn-")));

const LINE = "- Lead with the answer.\n";
const of = (text: string, fileChars?: number) =>
  prepareComposerTurn({ text: "Make directions of it", files: [{ name: "me.md", text }] }, undefined, fileChars);

describe("a text file the captain sends the first mate", () => {
  it("reaches it whole up to a length, and is no word of the captain's", () => {
    const text = `${LINE.repeat(700)}The last line.`;
    const turn = of(text, WHOLE_FILE_CHARS);
    expect(turn.text).toContain(`[attached file: me.md]\n${text}`);
    expect(turn.text).toContain(WHOLE_FILE_FIRSTMATE_HINT);
    expect(turn.captainText).toBe("Make directions of it");
    expect(turn.receipt).toBe("Make directions of it");
    // A crewmate started from it gets the file, and no word that was the first mate's.
    expect(readFileSync(turn.messageFiles[0]?.path ?? "", "utf8")).toBe(text);
    expect(withoutFirstmateHint(turn.text)).not.toContain("[First mate:");
  });

  it("is cut past it, or past a preview where no length is given, and says so", () => {
    const long = LINE.repeat(WHOLE_FILE_CHARS / 20);
    for (const turn of [of(long, WHOLE_FILE_CHARS), of(LINE.repeat(200))]) {
      expect(turn.text).toContain(CUT_FILE_FIRSTMATE_HINT);
      expect(turn.text).not.toContain(WHOLE_FILE_FIRSTMATE_HINT);
    }
  });
});
