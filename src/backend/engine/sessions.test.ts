// Which way the crew works at the start of Crew, over a workspace's files.

import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { taskRecord } from "../../tasks/record.fixture.ts";
import { taskFileText, taskFolderOf } from "../../tasks/record.ts";
import { cardsFolderOf } from "../cardFiles.ts";
import { tasksFolderOf } from "../taskFiles.ts";
import { APP_SETTINGS, sessionsAtStart } from "./sessions.ts";

let workspace: string;
let said: string[];
const start = () => sessionsAtStart(workspace, (words) => void said.push(words));
const put = (path: string, text = ""): void => {
  mkdirSync(dirname(join(workspace, path)), { recursive: true });
  writeFileSync(join(workspace, path), text);
};
const settings = (): string => readFileSync(join(workspace, APP_SETTINGS), "utf8");
const FOLDER = dirname(APP_SETTINGS);

/** What each start makes before it does anything else, with the version 0.1.0 as well. */
const makesItsFolders = (): void => [cardsFolderOf(workspace), tasksFolderOf(workspace)].forEach((folder) => mkdirSync(folder, { recursive: true }));
/** The files of a workspace that the version 0.1.0 worked in. */
const usedBefore = (): void => {
  makesItsFolders();
  put(`${FOLDER}/tasks/${taskFolderOf(taskRecord({}))}/task.json`, taskFileText(taskRecord({})));
  put(`${FOLDER}/cards/project-quizlab/card-1.card.json`, "{}");
  put(`${FOLDER}/groups/g-quiz/GROUP.md`, "# Quiz\n");
  put(`${FOLDER}/access/quizlab.json`, '{ "access": "open" }\n');
  put(`${FOLDER}/directions.json`, "[]\n");
};

beforeEach(() => {
  workspace = mkdtempSync(join(tmpdir(), "crew-way-"));
  said = [];
});
afterEach(() => rmSync(workspace, { recursive: true, force: true }));

describe("a workspace in which Crew was never used", () => {
  for (const [name, before] of [
    ["has no folder of Crew's", () => {}],
    ["has the folder that Pomade made", () => mkdirSync(join(workspace, FOLDER), { recursive: true })],
    ["has the folder with what the Finder leaves in one", () => put(`${FOLDER}/.DS_Store`)],
  ] as const)
    it(`starts on own sessions, and again after this start has made its folders: it ${name}`, () => {
      before();
      expect(start()).toBe("own");
      expect(JSON.parse(settings())).toEqual({ sessions: "own" });
      const written = settings();
      makesItsFolders();
      expect(start()).toBe("own");
      expect(settings()).toBe(written);
    });

  it("stays on terminals when the choice cannot be written down, as the next start would not know it", () => {
    mkdirSync(join(workspace, FOLDER), { recursive: true });
    chmodSync(join(workspace, FOLDER), 0o555);
    expect(start()).toBe("terminals");
    chmodSync(join(workspace, FOLDER), 0o755);
    expect(readdirSync(join(workspace, FOLDER))).toEqual([]);
    expect(said.join("\n")).toContain("cannot be written");
  });
});

describe("a workspace with data of Crew and no value stays on Pomade's terminals", () => {
  it("that the version 0.1.0 worked in, at each start", () => {
    usedBefore();
    expect(start()).toBe("terminals");
    expect(JSON.parse(settings())).toEqual({ sessions: "terminals" });
    const written = settings();
    expect(start()).toBe("terminals");
    expect(settings()).toBe(written);
  });

  it("that the version 0.1.0 only started in", () => {
    makesItsFolders();
    expect([start(), start()]).toEqual(["terminals", "terminals"]);
  });

  it("whose settings have other keys, which stay as they were written", () => {
    usedBefore();
    put(APP_SETTINGS, '{\n  "crewmates": 3, "mine": [1, 2]\n}\n');
    expect(start()).toBe("terminals");
    expect(settings()).toBe('{\n  "crewmates": 3, "mine": [1, 2],\n  "sessions": "terminals"\n}\n');
    expect(start()).toBe("terminals");
  });

  it("that has nothing but such settings", () => {
    put(APP_SETTINGS, "{}");
    expect([start(), start()]).toEqual(["terminals", "terminals"]);
    expect(JSON.parse(settings())).toEqual({ sessions: "terminals" });
  });
});

describe("in doubt the crew works in Pomade's terminals", () => {
  for (const text of ['{"sessions": "own"', "", "[]", '{"sessions":"both"}', '{"sessions":null}', '{"sessions":true}'])
    it(`with the settings ${JSON.stringify(text)}, which are left as they are at each start`, () => {
      put(APP_SETTINGS, text);
      for (const _start of [1, 2]) {
        said = [];
        expect(start()).toBe("terminals");
        expect(settings()).toBe(text);
        expect(said).toEqual([expect.stringMatching(/^Apps\/pomade-crew\/settings\.json: .+; the crew works in terminals$/)]);
      }
    });

  it("with a folder that cannot be read", () => {
    usedBefore();
    chmodSync(join(workspace, FOLDER), 0o000);
    const ways = [start(), start()];
    chmodSync(join(workspace, FOLDER), 0o755);
    expect(ways).toEqual(["terminals", "terminals"]);
    expect(existsSync(join(workspace, APP_SETTINGS))).toBe(false);
  });

  it("with a folder that can be searched and not listed", () => {
    usedBefore();
    chmodSync(join(workspace, FOLDER), 0o333);
    const way = start();
    chmodSync(join(workspace, FOLDER), 0o755);
    expect(way).toBe("terminals");
    expect(JSON.parse(settings())).toEqual({ sessions: "terminals" });
  });

  for (const link of ["Apps", FOLDER])
    it(`with ${link} a link to a disk that is not there now`, () => {
      mkdirSync(dirname(join(workspace, link)), { recursive: true });
      symlinkSync(join(workspace, "away"), join(workspace, link));
      expect([start(), start()]).toEqual(["terminals", "terminals"]);
      expect(existsSync(join(workspace, "away"))).toBe(false);
    });

  it("with a file in the folder's place", () => {
    put(FOLDER, "");
    expect(start()).toBe("terminals");
  });

  it("with no workspace there", () => {
    rmSync(workspace, { recursive: true });
    expect(start()).toBe("terminals");
    expect(existsSync(workspace)).toBe(false);
  });
});

describe("a value in the settings holds", () => {
  for (const sessions of ["own", "terminals"] as const)
    it(`${sessions}, also in a workspace that was ${sessions === "own" ? "used before" : "not"}`, () => {
      if (sessions === "own") usedBefore();
      const text = `{"sessions":"${sessions}"}`;
      put(APP_SETTINGS, text);
      expect(start()).toBe(sessions);
      expect(settings()).toBe(text);
      expect(said).toEqual([]);
    });
});
