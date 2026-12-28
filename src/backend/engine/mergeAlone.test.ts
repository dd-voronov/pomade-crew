// What the Owner chose for a group to merge without them, over real files: only a choice made in Crew counts.

import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { JsonValue } from "pomade-kit/protocol";

import { MERGE_ALONE_METHODS } from "../../engine/mergeAlone.ts";
import { groupSettingsPathOf, mergeAloneChoice } from "./mergeAlone.ts";

const GROUP = "g-quiz";
let root = "";
let said: string[] = [];
let told = 0;
beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "crew-merge-alone-")));
  [said, told] = [[], 0];
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const crew = (workspace = join(root, "workspace")) => {
  const { of, files, handlers } = mergeAloneChoice({ workspace, state: join(root, "state"), hasGroup: (id) => Promise.resolve(id === GROUP || id === "g-shop"), changed: () => void (told += 1), say: (words) => void said.push(words) });
  const ask = async (method: string, params: JsonValue): Promise<JsonValue | undefined> => handlers[method]?.(params, { from: "" } as never);
  const file = join(workspace, groupSettingsPathOf(GROUP));
  return {
    of,
    files,
    file,
    read: () => ask(MERGE_ALONE_METHODS.read, { groupId: GROUP }),
    choose: (choice: JsonValue, groupId: JsonValue = GROUP) => ask(MERGE_ALONE_METHODS.write, { groupId, choice }),
    write(text: string) {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, text);
    },
  };
};

describe("what a group merges without the Owner", () => {
  it("is nothing until they choose, and what they chose in Crew from then on, for that group alone", async () => {
    const { of, read, choose, file } = crew();
    expect(of(GROUP)).toBe("nothing");
    expect(await read()).toEqual({ choice: "nothing", problem: null });
    expect(existsSync(file)).toBe(false);
    expect(await choose("low")).toEqual({ choice: "low", problem: null });
    expect(await choose("everything", "g-shop")).toEqual({ choice: "everything", problem: null });
    expect([of(GROUP), of("g-shop"), told]).toEqual(["low", "everything", 2]);
    expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({ mergeAlone: "low" });
    // A later start of Crew.
    expect(crew().of(GROUP)).toBe("low");
    expect(await choose("nothing")).toEqual({ choice: "nothing", problem: null });
    expect(of(GROUP)).toBe("nothing");
    expect(said).toEqual([]);
  });

  it("is nothing for a value the file has and the Owner did not choose in Crew, and says so once", async () => {
    const { of, read, choose, write } = crew();
    write('{ "mergeAlone": "everything" }');
    expect([of(GROUP), of(GROUP)]).toEqual(["nothing", "nothing"]);
    expect(said).toEqual([expect.stringContaining("was not chosen in Crew on this Mac")]);
    expect(await read()).toMatchObject({ choice: "nothing", problem: expect.stringContaining('says "everything"') });
    await choose("low");
    write('{ "mergeAlone": "everything" }');
    expect(of(GROUP)).toBe("nothing");
    // Less than they chose is no more theirs than more.
    await choose("everything");
    write('{ "mergeAlone": "low" }');
    expect(of(GROUP)).toBe("nothing");
  });

  it.each(['{ "mergeAlone": "all" }', '{ "mergeAlone": true }', '{ "mergeAlone": ["low"] }', "{ half", "[]", '"everything"'])("is nothing for %s", async (text) => {
    const { of, choose, write } = crew();
    await choose("everything");
    write(text);
    expect(of(GROUP)).toBe("nothing");
    expect(said).toHaveLength(1);
  });

  it("is nothing while a file cannot be read, and without the record", async () => {
    const { of, choose, file, files } = crew();
    await choose("everything");
    chmodSync(file, 0);
    expect(of(GROUP)).toBe("nothing");
    chmodSync(file, 0o600);
    expect(of(GROUP)).toBe("everything");
    const record = files(GROUP).find((each) => each !== file) ?? "";
    const kept = readFileSync(record, "utf8");
    writeFileSync(record, "{ half");
    expect(of(GROUP)).toBe("nothing");
    rmSync(record);
    expect(of(GROUP)).toBe("nothing");
    writeFileSync(record, kept);
    expect(of(GROUP)).toBe("everything");
    writeFileSync(record, "{ half");
    expect(await choose("low")).toEqual({ choice: "low", problem: null });
  });

  it("is nothing in a copy of the workspace, and never throws for a group's id that is no folder's name", async () => {
    const { choose } = crew();
    await choose("everything");
    const copy = crew(join(root, "copy"));
    copy.write('{ "mergeAlone": "everything" }');
    expect(copy.of(GROUP)).toBe("nothing");
    expect(copy.of("../g-quiz")).toBe("nothing");
  });

  it("refuses what is no choice, a group that is not there, and a file it would have to replace", async () => {
    const { of, choose, write, file } = crew();
    await expect(choose("all")).rejects.toMatchObject({ code: "invalid-params" });
    await expect(choose("low", "g-gone")).rejects.toMatchObject({ code: "not-found" });
    await expect(choose("low", null)).rejects.toMatchObject({ code: "invalid-params" });
    write("{ half");
    await expect(choose("low")).rejects.toMatchObject({ code: "io-error" });
    expect(readFileSync(file, "utf8")).toBe("{ half");
    expect([of(GROUP), told]).toEqual(["nothing", 0]);
  });
});
