/** Where the copies lie of what the captain sent with a line under a card, and with the press that answered one. */

import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { initAttachmentsDir } from "@core/attachments";
import { initOverflowDir } from "@core/overflow";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { crewCard, fakeClockEachTest, setup, tick } from "../../tests/helpers/firstmateHarness";
import { sentCopies } from "./sentCopies";

fakeClockEachTest();

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from("the shop"),
]);
const PICTURE = { mimeType: "image/png" as const, data: PNG.toString("base64"), name: "shop.png" };
const FILE = { name: "codes.csv", data: Buffer.from("SPRING\n").toString("base64") };
const TEXT = { name: "notes.md", text: "- One code an order." };

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "sent-copies-"));
  initAttachmentsDir(join(dir, "attachments"));
  initOverflowDir(join(dir, "overflow"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const given = (id = "card-timer-1") => {
  const at = setup({
    seedTasks: [{ id: "timer", title: "Add a timer", status: "idle" }],
    seedCards: [
      {
        ...crewCard(id, "timer", "Which bell?", "<p>Two bells.</p>"),
        actions: [{ id: "loud", label: "The loud one", default: true }],
      },
    ],
  });
  vi.spyOn(at.supervisor.steer, "steerReplyWithFiles").mockResolvedValue(undefined as never);
  return at;
};
const read = (paths: string[]) => paths.map((path) => readFileSync(path));

describe("the copies of what the captain sent", () => {
  it("are found by their line, the picture first, and no view is told where they lie", async () => {
    const { supervisor, db } = given();
    const { messages } = supervisor.cardActions.replyToCard(
      "card-timer-1",
      "Like this",
      [PICTURE],
      undefined,
      undefined,
      [TEXT],
      undefined,
      undefined,
      undefined,
      [FILE],
    );
    await tick();
    const line = messages.at(-1);
    expect(line).toMatchObject({
      words: "Like this",
      sent: { pictures: [{ name: "shop.png" }] },
      files: [
        { name: "notes.md", bytes: 20 },
        { name: "codes.csv", bytes: 7 },
      ],
    });
    expect(JSON.stringify(supervisor.cards.thread("card-timer-1").messages.at(-1)?.files)).not.toContain(dir);
    expect(read(sentCopies(db, "card-timer-1", line?.id))).toEqual([
      PNG,
      Buffer.from(TEXT.text),
      Buffer.from("SPRING\n"),
    ]);
  });

  it("are found by the card for the press that answered it", async () => {
    const { supervisor, db } = given();
    supervisor.cardActions.act("card-timer-1", "loud", "chrome", {
      answers: [],
      images: [PICTURE],
      files: [TEXT],
      attachedFiles: [FILE],
    });
    await tick();
    const past = supervisor.cards.past("card-timer-1");
    expect(past?.carried).toMatchObject({
      sent: { pictures: [{ name: "shop.png" }] },
      files: [{ name: "notes.md" }, { name: "codes.csv" }],
    });
    expect(JSON.stringify(past)).not.toContain(dir);
    expect(read(sentCopies(db, "card-timer-1"))).toEqual([
      PNG,
      Buffer.from(TEXT.text),
      Buffer.from("SPRING\n"),
    ]);
  });

  it("are none for a line without files, one of another card, and a card nobody answered", async () => {
    const { supervisor, db } = given();
    const { messages } = supervisor.cardActions.replyToCard("card-timer-1", "Which one is louder?");
    await tick();
    const line = messages.at(-1)?.id;
    expect(sentCopies(db, "card-timer-1", line)).toEqual([]);
    expect(sentCopies(db, "card-timer-2", line)).toEqual([]);
    expect(sentCopies(db, "card-timer-1")).toEqual([]);
  });
});
