import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { JsonValue } from "pomade-kit/protocol";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { APP_ID } from "../../app.ts";
import type { DirectionsAnswer } from "../../directions/api.ts";
import { gitOf } from "../git.ts";
import { groupDocuments } from "../groupDocuments.ts";
import { ownersFiles } from "./ownersFiles.ts";

const CALLER = { from: APP_ID };
const GROUP = { id: "g-quiz", name: "Quiz", projects: [{ id: "p-notes", name: "Notes", root: "notes" }] };
let workspace = "";
let files: ReturnType<typeof ownersFiles> | undefined;
const reread = vi.fn();
const accessChanged = vi.fn(() => Promise.resolve());
const publish = vi.fn(() => Promise.resolve());
beforeEach(() => {
  workspace = mkdtempSync(join(tmpdir(), "crew-owners-files-"));
  mkdirSync(join(workspace, "Apps/pomade-crew/groups/g-quiz"), { recursive: true });
  reread.mockClear();
  publish.mockClear();
  files = ownersFiles({ workspace, git: gitOf(), documents: groupDocuments(workspace), groups: () => Promise.resolve({ groups: [GROUP], ungrouped: [] }), reread, accessChanged, say: () => {} });
  files.connected({ events: { publish } } as never);
});
afterEach(() => {
  files?.stop();
  rmSync(workspace, { recursive: true, force: true });
});
const at = (name: string): string => join(workspace, "Apps/pomade-crew/groups/g-quiz", name);
const write = (name: string, text: string): void => {
  mkdirSync(dirname(at(name)), { recursive: true });
  writeFileSync(at(name), text);
};
const call = async <Answer>(method: string, params: JsonValue): Promise<Answer> => (await files?.handlers[method]?.(params, CALLER as never)) as Answer;

describe("the Owner's hand on what the agents read", () => {
  it("lists the directions, keeps one that was suggested, dismisses another, and has the engines read again", async () => {
    write("DIRECTIONS.md", "- Merge typos without asking. [new]\n- Always squash. [new]\n");
    const list = (): Promise<DirectionsAnswer> => call("directions.list", { groupId: "g-quiz" });
    const first = await list();
    if (first.status !== "ok") throw new Error(first.status);
    expect(first.lines.map(({ text, isNew }) => [text, isNew])).toEqual([["Merge typos without asking.", true], ["Always squash.", true]]);
    expect(await call("directions.keep", { groupId: "g-quiz", id: first.lines[0]?.id ?? "" })).toEqual({ status: "done" });
    expect(await call("directions.dismiss", { groupId: "g-quiz", id: first.lines[1]?.id ?? "" })).toEqual({ status: "done" });
    expect(reread).toHaveBeenCalledTimes(2);
    const now = await list();
    expect(now.status === "ok" && now.lines.map(({ text, isNew }) => [text, isNew])).toEqual([["Merge typos without asking.", false]]);
    files?.directionsChanged();
    expect(publish).toHaveBeenCalledWith("directions.changed", {});
  });

  it("serves no method of a terminal's Group Leader", () => {
    expect(Object.keys(files?.handlers ?? {}).filter((name) => name.startsWith("directions."))).toEqual(["directions.list", "directions.keep", "directions.dismiss", "directions.delete", "directions.edit", "directions.move"]);
  });

  it("reads and writes a group's document", async () => {
    write("GROUP.md", "# Quiz\n");
    const read = await call<{ version: string }>("groups.document", { groupId: "g-quiz" });
    expect(await call("groups.writeDocument", { groupId: "g-quiz", text: "# Quizzes\n", version: read.version })).toMatchObject({ status: "ok", text: "# Quizzes\n" });
    expect(await call("groups.writeDocument", { groupId: "g-quiz", text: "# Lost\n", version: read.version })).toMatchObject({ status: "changed" });
    expect(readFileSync(at("GROUP.md"), "utf8")).toBe("# Quizzes\n");
    expect(publish).toHaveBeenCalledWith("groups.changed", {});
  });

  it("changes the document on the press of a card that showed the change, and refuses one that cannot be made", () => {
    write("GROUP.md", "# Quiz\n\nShip on Fridays.\n");
    const cards = files?.cardsOf("g-quiz");
    const body = (before: string): string => `<figure data-inf-wording><blockquote data-inf-before>${before}</blockquote><blockquote data-inf-after>Ship on Mondays.</blockquote></figure>`;
    expect(cards?.refusal(["change-group-document"], body("Ship on Sundays."))).toContain("nowhere");
    expect(cards?.refusal(["change-group-document"], body("Ship on Fridays."))).toBeUndefined();
    expect(cards?.refusal(["keep"], "")).toBeUndefined();
    expect(cards?.chosen("keep", body("Ship on Fridays."))).toBeUndefined();
    expect(cards?.chosen("change-group-document", body("Ship on Fridays."))).toContain("Crew put the wording");
    expect(readFileSync(at("GROUP.md"), "utf8")).toBe("# Quiz\n\nShip on Mondays.\n");
    expect(cards?.chosen("change-group-document", body("Ship on Fridays."))).toContain("Crew did not change");
  });
});

describe("the Owner's choice of what the crew may do in a project", () => {
  it("is answered once the crew works by it", async () => {
    let hold = (): void => {};
    accessChanged.mockImplementationOnce(() => new Promise<void>((done) => (hold = done)));
    let answered = false;
    const choosing = call("groups.setAccess", { projectId: "p-notes", access: "open" }).finally(() => (answered = true));
    await vi.waitFor(() => expect(accessChanged).toHaveBeenCalledTimes(1));
    expect(answered).toBe(false);
    hold();
    expect(await choosing).toMatchObject({ status: "ok", projects: [{ id: "p-notes", access: "open", worksIn: "folder" }] });
  });
});
