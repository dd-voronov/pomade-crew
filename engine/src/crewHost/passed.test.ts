import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { initAttachmentsDir } from "@core/attachments";
import { initOverflowDir } from "@core/overflow";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { drained, fakeClockEachTest, setup, tick, toolsOf } from "../../tests/helpers/firstmateHarness";
import { passedMessages } from "./passed";

fakeClockEachTest();

const ID = "7a1c0f3e-0000-4000-8000-000000000001";
const LATER = "7a1c0f3e-0000-4000-8000-000000000002";
const WORDS = "Fix the shipping price.\n\nIt is 0 for every order.";

function world(options: Parameters<typeof setup>[0] = {}) {
  const f = setup({ silent: true, passedRequests: { state: () => "open", sendBack: () => {} }, ...options });
  const say = vi.fn();
  const passed = passedMessages(
    {
      firstmate: f.agent,
      tasks: f.tasks,
      recordDatabase: f.db,
      supervisor: f.supervisor,
      captainPlaces: { sourceComputer: () => undefined },
    } as unknown as Parameters<typeof passedMessages>[0],
    say,
  );
  return { f, passed, say };
}
const create = (f: ReturnType<typeof setup>, askId: string) =>
  toolsOf(f.specs).get("create_task")?.execute("t", { title: "Fix the price", goal: "It is right.", ask_id: askId });

describe("the captain's messages that Crew brings", () => {
  it("are taken once, and tell how far each got and what came of it", async () => {
    const { f, passed } = world();
    expect(passed.request(ID)).toBeUndefined();
    await passed.take({ id: ID, text: WORDS });
    await passed.take({ id: ID, text: WORDS });
    await drained(f.session, 1);
    expect(f.tasks.capture.listAsks().map(({ id, text }) => [id, text])).toEqual([[ID, WORDS]]);
    expect(f.tasks.capture.captainAskText(ID)).toBe(WORDS);
    expect(passed.request(ID)).toEqual({ state: "heard", tasks: [], cards: [] });
    f.session.holdSteers();
    await passed.take({ id: LATER, text: "And the tax." });
    await tick();
    expect(passed.request(LATER)).toEqual({ state: "waiting", tasks: [], cards: [] });
    await create(f, ID);
    const [task] = f.tasks.list().filter(({ kind }) => kind === "work");
    expect(passed.request(ID)?.tasks).toEqual([
      { id: task?.id, key: task?.key, title: "Fix the price", status: "open", began: true },
    ]);
    // Cancelled in the group's own screen, nothing is left of it.
    expect(await f.agent.cancelMessage(LATER)).toBe("cancelled");
    expect(passed.request(LATER)).toBeUndefined();
    f.session.emitTurnEnd("Filed.");
    f.session.resolveNextPrompt();
    await tick();
    expect(passed.request(ID)?.state).toBe("ended");
  });

  it("are refused when nothing of them was saved, and only then", async () => {
    const { f, passed, say } = world();
    await expect(passed.take({ id: ID, text: "  " })).rejects.toThrow("did not take");
    vi.spyOn(f.tasks.capture, "openAsk").mockImplementationOnce(() => {
      throw new Error("The disk is full.");
    });
    await expect(passed.take({ id: ID, text: WORDS })).rejects.toThrow("The disk is full.");
    expect(passed.request(ID)).toBeUndefined();
    await passed.take({ id: ID, text: WORDS });
    expect(passed.request(ID)).toBeDefined();
    await drained(f.session, 1);
    expect(say).not.toHaveBeenCalled();
  });

  it("bring their files as a message typed to the first mate does", async () => {
    const dir = mkdtempSync(join(tmpdir(), "passed-files-"));
    initAttachmentsDir(join(dir, "attachments"));
    initOverflowDir(join(dir, "overflow"));
    onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
    const { f, passed } = world();
    const data = Buffer.from("\x89PNG\r\n\x1a\nshop", "latin1").toString("base64");
    const files = {
      images: [{ mimeType: "image/png" as const, data, name: "shop.png" }],
      files: [{ name: "prices.csv", text: "bread,3" }],
      attachedFiles: [{ name: "old.zip", data: Buffer.from("PK").toString("base64") }],
    };
    await passed.take({ id: ID, text: WORDS, ...files });
    await passed.take({ id: ID, text: WORDS, ...files });
    await drained(f.session, 1);
    const [ask, ...others] = f.tasks.capture.listAsks();
    expect(others).toEqual([]);
    expect(f.tasks.capture.captainAskText(ID)).toBe(WORDS);
    expect(ask?.attachments).toMatchObject([{ name: "shop.png", mimeType: "image/png" }]);
    expect(ask?.messageFiles).toMatchObject([
      { kind: "text", name: "prices.csv" },
      { kind: "file", name: "old.zip" },
    ]);
    expect(ask?.text).toContain("[attached file: prices.csv]\nbread,3");
    expect(ask?.text).toContain("[attached file: old.zip, ");
    // Files are enough without a word.
    await passed.take({ id: LATER, text: "", images: files.images });
    expect(passed.request(LATER)).toBeDefined();
  });

  const show = async (f: ReturnType<typeof setup>, title: string, params: object = {}): Promise<string> => {
    const answer = await toolsOf(f.specs)
      .get("emit_card")
      ?.execute("t", { title, body: `<p>${title}</p>`, actions: [{ id: "yes", label: "Yes", default: true }, { id: "no", label: "No" }], ...params });
    return /\((card-fm-[^)]+)\)/.exec(answer?.content[0]?.text ?? "")?.[1] ?? "";
  };

  it("tell which open cards are about them, by the message a card names", async () => {
    const { f, passed } = world();
    await passed.take({ id: ID, text: WORDS });
    await drained(f.session, 1);
    await passed.take({ id: LATER, text: "And the tax." });
    await tick();
    const mine = await show(f, "Which price?", { ask_id: ID });
    await show(f, "Something else", { ask_id: "" });
    expect(mine).not.toBe("");
    expect([passed.request(ID)?.cards, passed.request(LATER)?.cards]).toEqual([[mine], []]);
  });

  it("tell of the card that came of the captain's choice on one of theirs", async () => {
    const { f, passed } = world();
    await passed.take({ id: ID, text: WORDS });
    await drained(f.session, 1);
    const first = await show(f, "Which price?");
    f.session.emitTurnEnd("Asked.");
    f.session.resolveNextPrompt();
    await tick();
    expect(passed.request(ID)).toEqual({ state: "ended", tasks: [], cards: [first] });
    f.supervisor.cardActions.act(first, "yes");
    await tick();
    expect(passed.request(ID)?.cards).toEqual([]);
    const second = await show(f, "From when on?");
    expect(second).not.toBe("");
    expect(f.tasks.capture.savedOrigin(f.tasks.capture.taskForCard(second)?.id ?? "")).toMatchObject({ kind: "chose", cardId: first });
    expect(passed.request(ID)?.cards).toEqual([second]);
  });
});
