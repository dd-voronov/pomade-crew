// The cards of the crew's own sessions as Crew's screens read, answer and are told of them, over an engine's answers.

import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { cardSchema } from "pomade-kit/cards";
import type { ApiHandler } from "pomade-kit/sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { type AnswerAnswer, CARD_METHODS, type CardList, type CardRow, type CardsChanged, type CommentAnswer, type OpenPageAnswer, type PictureAnswer, type ReadAnswer, type SentAnswer } from "../../cards/api.ts";
import { planCard } from "../../cards/planCard.fixture.ts";
import { type CardPresses, cardPresses } from "./cardPresses.ts";
import { cardMethods } from "./cardMethods.ts";
import { filesOfCard } from "./cardFileShapes.ts";
import { type EngineCard, type EngineMessage, revisionOf } from "./cardShapes.ts";
import type { EngineTaskRecord } from "../../engine/contract.ts";
import { answerFee, AT, basketCard, ENDED, type FakeEngine, fakeEngine, FEE, FEE_CHANGED, GAME, MERGE, NOT_YET, PLAN, SAID, signInCard, STUCK } from "./engineCards.fixture.ts";
import { HOLDS_NEWS } from "./engines.ts";
import { type GroupCards, groupCards } from "./groupCards.ts";
import { sessionFiles, type SessionFiles } from "./sessionFiles.ts";

const rowOf = (cardId: string, more: object): CardRow => ({ path: `project-p-shop/${cardId}.json`, cardId, owner: { kind: "project", id: "p-shop" }, status: "ok", title: cardId, kind: "decision", state: "open", relatedProjects: [], taskId: null, session: "s", revision: 1, createdAt: AT, revisedAt: AT, closedAt: null, answerButton: null, answerLabel: null, answerWords: null, ...more }) as CardRow;

let tmp: string;
let shop: FakeEngine;
let files: CardRow[];
let told: CardsChanged[];
let cards: GroupCards;
let presses: CardPresses;
let passed: string[];
let sent: SessionFiles;
let handlers: Record<string, ApiHandler>;
const say = (words: string): void => expect.unreachable(words);

beforeEach(() => {
  tmp = mkdtempSync(join(tmpdir(), "crew-own-cards-"));
  shop = fakeEngine();
  files = [];
  told = [];
  passed = [];
  sent = sessionFiles(() => AT);
  cards = groupCards({ running: () => [shop.running], changed: (change) => void told.push(change), say, settlesMs: 1 });
  presses = cardPresses({ file: join(tmp, "presses.json"), say, now: () => AT + 100_000 });
  const ordinary = Object.fromEntries(
    Object.values(CARD_METHODS).map((method): [string, ApiHandler] => [
      method,
      () => {
        passed.push(method);
        return Promise.resolve(method === CARD_METHODS.list ? { count: files.length, cards: files } : { status: "missing" }) as ReturnType<ApiHandler>;
      },
    ]),
  );
  handlers = cardMethods({ ordinary, cards, presses, files: sent, account: { shown: () => undefined, press: () => ({ status: "missing" }) }, workspace: tmp, now: () => AT + 100_000 });
});
afterEach(() => {
  cards.stop();
  rmSync(tmp, { recursive: true });
});

const call = async <Answer>(method: string, params: object): Promise<Answer> => (await handlers[method]?.(params as never, { from: "pomade-crew" } as never)) as Answer;
const list = (params: object = {}): Promise<CardList> => call(CARD_METHODS.list, params);
const read = async (cardId: string): Promise<Extract<ReadAnswer, { status: "ok" }>> => {
  const said = await call<ReadAnswer>(CARD_METHODS.read, { cardId });
  if (said.status !== "ok") throw new Error(said.status);
  return said;
};
const idsOf = ({ cards }: CardList): string[] => cards.map(({ cardId }) => cardId);
const press = (params: object = {}): Promise<AnswerAnswer> => call(CARD_METHODS.answer, { cardId: FEE.id, revision: revisionOf(FEE.offerId), button: "flat", ...params });

describe("the list", () => {
  it("has the engine's cards and other agents' in one order: by importance, then the oldest", async () => {
    shop.open = [STUCK, FEE, PLAN, NOT_YET];
    files = [rowOf("card-late", { createdAt: AT + 1 }), rowOf("card-early", { createdAt: AT - 1 }), rowOf("card-done", { state: "answered", closedAt: AT })];
    const all = await list();
    expect(idsOf(all)).toEqual([STUCK.id, "card-early", FEE.id, "card-late", PLAN.id, "card-done"]);
    expect(all.count).toBe(6);
    expect(all.cards.map((row) => (row.status === "ok" ? row.own?.order : null))).toEqual([0, 1, 2, 3, 4, undefined]);
  });

  it("gives a card to its task's project, and to the group what is the Group Leader's or of a project that is gone", async () => {
    shop.open = [FEE, PLAN];
    expect(idsOf(await list({ projectId: "p-shop" }))).toEqual([FEE.id]);
    expect(idsOf(await list({ projectId: "group:g-shop" }))).toEqual([PLAN.id]);
    expect(idsOf(await list({ groupId: "g-shop" }))).toEqual([FEE.id, PLAN.id]);
    expect(idsOf(await list({ groupId: "g-other" }))).toEqual([]);
    shop.tasks["9f2c1a7b"] = { key: "OLD-1", title: "Old", project: "r-gone", closed: true, works: false };
    expect(idsOf(await list({ projectId: "group:g-shop" }))).toEqual([FEE.id, PLAN.id]);
  });

  it("tells an answered card with its answer, the newest first, and an ended one among those that wait", async () => {
    shop.open = [ENDED];
    answerFee(shop);
    const [ended, answered] = (await list({ groupId: "g-shop" })).cards;
    expect(ended).toMatchObject({ cardId: ENDED.id, state: "open", own: { order: 0, news: { is: "ended", why: "The crewmate withdrew it: the brand has one." } } });
    expect(answered).toMatchObject({ cardId: FEE.id, state: "answered", answerLabel: "Flat rate", answerWords: "Until spring", closedAt: AT + 120_000 });
  });

  it("leaves an agent that asks for its own cards to the files", async () => {
    shop.open = [FEE];
    expect(idsOf(await list({ caller: { tabId: "t1", projectId: "p-shop" } }))).toEqual([]);
  });
});

describe("one card", () => {
  it("is whole: whose it is, its thread, its picture's bytes", async () => {
    shop.open = [FEE];
    shop.threads[FEE.id] = SAID;
    shop.answers["inf:cards:picture"] = () => ({ contentType: "image/png", data: "AAAA" });
    const { saved, thread, own, pictures } = await read(FEE.id);
    expect(saved).toMatchObject({ state: "open", owner: { kind: "project", id: "p-shop" }, card: { meta: "SHOP-9 Shipping", model: "Claude Opus 5.6", modelEffort: "medium", asked: { text: "Count the shipping once an order" } } });
    expect(saved.card.actions.map(({ id }) => id)).toEqual(["weight", "flat"]);
    expect(thread.map(({ who, text }) => [who, text])).toEqual([["captain", "Is it per order?"], ["crewmate", "Yes, per order."]]);
    expect(own).toEqual({ byCrew: false, news: null, lane: { groupId: "g-shop", lane: "9f2c1a7b" }, replies: true, marks: [] });
    const [picture] = pictures;
    expect(picture).toMatchObject({ path: "Apps/pomade-crew/engine/g-shop/.pomade/data/crewmates/9f2c1a7b/cards/9f2c1a7b-0123456789abcdef0123456789abcdef.png", width: 640, height: 400 });
    expect(await call<PictureAnswer>(CARD_METHODS.picture, { cardId: FEE.id, src: picture?.src })).toEqual({ status: "ok", type: "image/png", base64: "AAAA" });
    expect(await call<PictureAnswer>(CARD_METHODS.picture, { cardId: FEE.id, src: "app-frame://images/other-0123456789abcdef0123456789abcdef.png" })).toEqual({ status: "missing" });
  });

  it("has no empty line in its thread for answers that went with no words", async () => {
    shop.open = [FEE];
    shop.threads[FEE.id] = [...SAID, { cardId: FEE.id, id: 43, who: "captain", text: "", at: AT + 40_000 }];
    expect((await read(FEE.id)).thread.map(({ number }) => number)).toEqual([41, 42]);
  });

  it("names Crew on a card of Crew's own, and the Group Leader on its", async () => {
    shop.open = [STUCK, PLAN];
    expect(await read(STUCK.id)).toMatchObject({ saved: { card: { meta: "Crew · SHOP-9" } }, own: { byCrew: true, lane: { lane: "9f2c1a7b" } } });
    expect(await read(PLAN.id)).toMatchObject({ saved: { card: { meta: "Group Leader" } }, own: { byCrew: false, lane: { lane: "firstmate" } } });
  });

  it("says what changed since the Owner looked, and that they looked", async () => {
    shop.open = [FEE_CHANGED];
    expect((await read(FEE.id)).own).toMatchObject({ news: { is: "changed", at: AT + 60_000, added: 1, removed: 0, rewritten: false }, marks: [48] });
    await call(CARD_METHODS.review, { cardId: FEE.id, view: "v", from: 1, to: 2, over: false });
    expect(shop.asked).toContainEqual(["inf:cards:seen", FEE.id, FEE_CHANGED.offerId]);
  });

  it.each([
    [{ held: undefined }, "Pomade was closed before the crewmate read it."],
    [{ held: "paused" }, "You paused the crewmate before it read it."],
    [{ held: "stopped" }, "You stopped the crewmate before it read it."],
  ] as const)("says that an answer waits for Continue (%o)", async ({ held }, reason) => {
    answerFee(shop, { unheard: true });
    shop.waiting = [{ lane: "9f2c1a7b", crashed: false, ...(held ? { held } : {}) }];
    expect((await read(FEE.id)).own?.news).toEqual({ is: "waits", for: "continue", what: "answer", reason });
    shop.waiting = [];
    expect(await read(FEE.id)).toMatchObject({ own: { news: null }, delivery: { status: "waiting", why: "sending" } });
  });

  it("says what a merge waits for, then its commit", async () => {
    answerFee(shop, { merge: { is: "waiting", on: "checks", checks: ["screen tests"] } });
    expect((await read(FEE.id)).own?.news).toMatchObject({ for: "check", reason: "The check “screen tests” still runs. It merges by itself once that passes." });
    shop.closed = [];
    answerFee(shop, { merge: { is: "merged", sha: "abc1234" } });
    expect(await read(FEE.id)).toMatchObject({ own: { news: null }, landing: { status: "done", kind: "merge", commit: "abc1234" } });
  });

  it("says of a merge on GitHub which pull request it was, so that nobody looks for it on their own main", async () => {
    answerFee(shop, { merge: { is: "merged", sha: "abc1234" } });
    const { records } = shop.running.engine;
    shop.running.engine.records = { ...records, task: (id) => (id === "9f2c1a7b" ? ({ pullRequest: { number: 12, url: "https://github.com/acme/shop/pull/12" } } as EngineTaskRecord) : undefined) };
    expect(await read(FEE.id)).toMatchObject({ landing: { pullRequest: 12, status: "done", kind: "merge", commit: "abc1234" } });
  });

  it("asks the files for a card no engine has", async () => {
    expect(await call(CARD_METHODS.read, { cardId: "card-other" })).toEqual({ status: "missing" });
    expect(passed).toEqual([CARD_METHODS.read]);
  });
});

describe("an answer", () => {
  const acts = (): unknown[][] => shop.asked.filter(([request]) => request === "inf:cards:act");
  beforeEach(() => {
    shop.open = [FEE];
    shop.answers["inf:cards:act"] = () => {
      answerFee(shop);
      return {};
    };
  });

  it("goes to the engine with the words and what was picked, for the version that was seen", async () => {
    const picks = [{ name: "size", values: ["m"], changed: true }];
    expect(await press({ words: " Until spring ", answers: picks })).toMatchObject({ status: "answered", saved: { state: "answered", answered: { button: { id: "flat", label: "Flat rate" }, words: "Until spring" } } });
    expect(acts()).toEqual([["inf:cards:act", FEE.id, "flat", "chrome", { answers: [...picks, { name: "anything_else", values: [], changed: true, written: "Until spring" }] }, { id: expect.stringMatching(/^[\w-]{36}$/) as string, offerId: FEE.offerId, lifecycleId: FEE.lifecycleId }]]);
    expect(passed).toEqual([]);
  });

  it("to a version that is not there any more is refused, and says what is new", async () => {
    shop.open = [FEE_CHANGED];
    expect(await press()).toEqual({ status: "refused", reason: "The card changed while you looked at it (parts: 1 new). Read what is marked, then press again." });
    expect(acts()).toEqual([]);
  });

  it("is refused in the engine's own words, and once it is answered", async () => {
    shop.answers["inf:cards:act"] = () => ({ refusal: "Its checks have not passed." });
    expect(await press()).toEqual({ status: "refused", reason: "Its checks have not passed." });
    answerFee(shop);
    expect(await press()).toEqual({ status: "refused", reason: "The card is already answered." });
  });

  it("closes an ended card, with the words that were in its field", async () => {
    shop.open = [ENDED];
    await press({ cardId: ENDED.id, revision: revisionOf(ENDED.offerId), button: "note-done", words: "Good" });
    expect(shop.asked).toContainEqual(["inf:cards:note-done", ENDED.id, expect.objectContaining({ offerId: ENDED.offerId }) as object, { answers: [{ name: "anything_else", values: [], changed: true, written: "Good" }] }]);
  });

  it("leads to Crew's settings where the button does", async () => {
    shop.answers["inf:cards:act"] = () => ({ effect: { kind: "open", target: "subscriptions" } });
    expect(await press()).toMatchObject({ status: "answered", opens: "settings" });
  });

  it("says that another agent reads the plan now, and the card stays", async () => {
    const plan = planCard() as unknown as EngineCard;
    shop.open = [plan];
    shop.answers["inf:cards:act"] = () => ({});
    const said = await press({ cardId: plan.id, revision: revisionOf(plan.offerId), button: "critique", words: "The emails first" });
    expect(said).toMatchObject({ status: "answered", saved: { state: "open" }, critique: true });
    expect(await press({ cardId: plan.id, revision: revisionOf(plan.offerId), button: "approve" })).not.toHaveProperty("critique");
  });

  it("says that a button leading where Crew has no page went as words, and the card stays", async () => {
    shop.open = [{ ...FEE, actions: [{ id: "sign-in", label: "Sign in to GitHub", effect: { kind: "open", target: "projects", signIn: "github.com" } }] }];
    shop.answers["inf:cards:act"] = () => ({});
    expect(await press({ button: "sign-in" })).toMatchObject({ status: "answered", saved: { state: "open" }, asWords: true });
    expect(acts()).toHaveLength(1);
  });
});

describe("the private files a merge leaves out", () => {
  const file = { path: "docs/plan.md", hash: "abc", original: "Projects/shop/private/plan.md", same: true, back: false, waits: false };
  const merge = (button = "merge"): Promise<AnswerAnswer> => press({ cardId: MERGE.id, revision: revisionOf(MERGE.offerId), button });

  it("are on the card with the Merge alone, and each choice about them is told", async () => {
    shop.open = [MERGE, FEE];
    shop.leftOut = [file];
    expect([(await read(MERGE.id)).leftOut, (await read(FEE.id)).leftOut]).toEqual([[file], []]);
    await cards.look();
    shop.leftOut = [{ ...file, back: true, waits: true }];
    cards.heard("g-shop", "inf:cards", null);
    await vi.waitFor(() => expect(told).toHaveLength(2));
    expect(told[1]?.cards.map(({ cardId }) => cardId)).toEqual([MERGE.id]);
  });

  it("hold a Merge of the version from before the choice, and nothing else", async () => {
    shop.open = [MERGE];
    shop.answers["inf:cards:act"] = () => ({});
    shop.leftOut = [{ ...file, back: true, waits: true }];
    expect(await merge()).toMatchObject({ status: "refused", reason: expect.stringContaining("next version") as string });
    expect(await merge("discard")).toMatchObject({ status: "answered" });
    shop.leftOut = [{ ...file, back: true }];
    expect(await merge()).toMatchObject({ status: "answered" });
  });
});

describe("a card with a web page", () => {
  const HELP = signInCard("run-1", { kept: "shop.example" });
  const open = (cardId: string = GAME.id): Promise<OpenPageAnswer> => call(CARD_METHODS.openPage, { cardId });

  it.each([HELP, basketCard("run-1"), GAME])("is one that Crew's kit knows: $title", (card) => {
    expect(cardSchema.safeParse(JSON.parse(JSON.stringify(card))).error?.message).toBeUndefined();
  });

  it("says whose page it is, which browser it was, and whether the Owner is asked to take it", async () => {
    shop.open = [HELP, basketCard("run-1"), GAME, FEE];
    const page = { groupId: "g-shop", task: "9f2c1a7b" };
    const { saved, own } = await read(HELP.id);
    expect(own?.page).toEqual({ of: "task", label: "Open browser", page, handle: { session: "run-1", generation: 1 }, asks: true });
    expect(saved.card.actions.map(({ effect }) => effect)).toEqual([undefined, { kind: "open", target: "browser" }, { kind: "open", target: "browser", savedSignIn: true }]);
    expect((await read("card-9f2c1a7b-basket")).own?.page).toMatchObject({ of: "task", label: "View basket", page, asks: false });
    expect((await read(GAME.id)).own?.page).toEqual({ of: "file", label: "Play", path: "game/index.html" });
    expect((await read(FEE.id)).own).not.toHaveProperty("page");
  });

  it("hands nothing over once its request ended", async () => {
    shop.open = [{ ...HELP, ended: ENDED.ended } as never];
    expect((await read(HELP.id)).own).not.toHaveProperty("page");
  });

  it.each([
    [undefined, { state: "answered", answered: { button: { label: "Open browser and sign in" } } }],
    ["shop.example", { state: "withdrawn", withdrawn: { reason: "you gave the page back" } }],
  ])("is answered once the Owner gave the page back, though the engine takes it down; kept sign-in: %s", async (kept, saved) => {
    const card = signInCard("run-1", kept === undefined ? {} : { kept });
    const past = { title: card.title, body: card.body, ending: { how: "host-withdrawal" as const, at: AT, by: "host" }, answers: [], messages: [] };
    shop.closed = [{ id: card.id, at: AT, unheard: false, pageReturned: true, card, past }];
    expect(await read(card.id)).toMatchObject({ saved });
    expect(idsOf(await list())).toEqual([card.id]);
  });

  it("is not among the answered once it asked to sign in and was taken back, and is still read by its id", async () => {
    const account = { ...FEE, id: "card-fm-auth", author: "host", actions: [{ id: "sign-in", label: "Sign in" }] } as unknown as EngineCard;
    const closed = (card: EngineCard, ending: object, at = AT) => ({ id: card.id, at, unheard: false, card, past: { title: card.title, body: card.body, answers: [], messages: [], ending: { at, ...ending } as never } });
    const TAKEN_BACK = { how: "author-withdrawal", by: "crewmate" };
    shop.closed = [closed(HELP, TAKEN_BACK), closed(account, { how: "host-withdrawal", by: "host" }), closed(FEE, TAKEN_BACK)];
    // Any other card that was taken back is listed.
    expect(idsOf(await list())).toEqual([FEE.id]);
    expect(await read(HELP.id)).toMatchObject({ saved: { state: "withdrawn" } });
    shop.closed = [closed(HELP, { how: "chose", actionId: "leave", by: "captain" }, AT + 1)];
    expect(idsOf(await list())).toEqual([HELP.id]);
  });

  it("leads to the project's file as Pomade names it, and answers nothing on the card", async () => {
    shop.open = [GAME];
    shop.answers["inf:cards:open-page"] = () => ({ file: join(tmp, "Projects/shop/game/index.html") });
    expect(await open()).toEqual({ status: "file", path: "Projects/shop/game/index.html", projectId: "p-shop" });
    expect(shop.asked.map(([request]) => request).filter((request) => /act|note-done/.test(request))).toEqual([]);
  });

  it("says why there is none to open", async () => {
    shop.open = [GAME];
    shop.answers["inf:cards:open-page"] = () => ({ refusal: "There is no game/index.html in the project folder yet." });
    expect(await open()).toEqual({ status: "refused", reason: "There is no game/index.html in the project folder yet." });
    shop.answers["inf:cards:open-page"] = () => ({ file: "/elsewhere/game/index.html" });
    expect(await open()).toEqual({ status: "refused", reason: "The page is outside the workspace, so Pomade cannot show it." });
    expect(await open("card-other")).toEqual({ status: "missing" });
  });
});

describe("words under a card", () => {
  const say = (words: string): Promise<CommentAnswer> => call(CARD_METHODS.comment, { cardId: FEE.id, revision: revisionOf(FEE.offerId), words });
  beforeEach(() => (shop.open = [FEE]));

  it("go to the engine once, also when they are sent again at once", async () => {
    shop.answers["inf:cards:reply"] = (_card, text) => ({ messages: (shop.threads[FEE.id] = [{ id: 7, who: "captain", text: String(text), at: AT + 99_000 }]) });
    expect(await say("Is it per order?")).toEqual({ status: "sent", number: 7 });
    expect(await say("Is it per order?")).toEqual({ status: "sent", number: 7 });
    expect(shop.asked.filter(([request]) => request === "inf:cards:reply")).toHaveLength(1);
  });

  it("are refused where nobody reads them", async () => {
    shop.open = [{ ...STUCK, id: FEE.id, answeredBy: undefined } as never];
    expect(await say("Hello")).toEqual({ status: "refused", reason: "Nobody reads words under this card. Use its button." });
  });
});

describe("files under a card", () => {
  const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("the shop")]);
  const CSV = Buffer.from("SPRING,10\n");
  const PICKS = [{ name: "per", values: ["order"], labels: ["Order"], changed: true }];
  /** Handed over, as a frame does it before the words. */
  const handed = (): { id: string; name: string }[] => {
    sent.part({ id: "a", at: 0, data: PNG.toString("base64") });
    sent.part({ id: "b", at: 0, data: CSV.toString("base64") });
    return [{ id: "a", name: "shop.png" }, { id: "b", name: "codes.csv" }];
  };
  const IMAGES = [{ mimeType: "image/png", data: PNG.toString("base64"), name: "shop.png" }];
  /** As the engine tells the line: its `text` is for the reader. */
  const LINE: EngineMessage = { id: 44, who: "captain", text: "Like this\n[attached 1 image: shop.png]", words: "Like this", at: AT + 99_000, sent: { pictures: [{ name: "shop.png", bytes: PNG.length }] }, files: [{ name: "codes.csv", bytes: CSV.length }], answers: [...PICKS, { name: "note", values: [], changed: false }] };
  const comment = (params: object): Promise<CommentAnswer> => call(CARD_METHODS.comment, { cardId: FEE.id, revision: revisionOf(FEE.offerId), ...params });
  const repliesOf = (): unknown[] => shop.asked.filter(([request]) => request === "inf:cards:reply").map(([, , said]) => said);
  beforeEach(() => {
    shop.open = [FEE];
    shop.answers["inf:cards:reply"] = () => ({ messages: (shop.threads[FEE.id] = [LINE]) });
  });

  it("go with words and with how the questions stand, once", async () => {
    const files = handed();
    expect(await comment({ words: "Like this", files, answers: PICKS })).toEqual({ status: "sent", number: 44 });
    expect(repliesOf()).toEqual([{ text: "Like this", answers: PICKS, images: IMAGES, attachedFiles: [{ name: "codes.csv", data: CSV.toString("base64") }] }]);
    expect(await comment({ words: "Like this", files, answers: PICKS })).toEqual({ status: "sent", number: 44 });
    expect(repliesOf()).toHaveLength(1);
    await expect(comment({ words: "Like this", files, answers: [{ ...PICKS[0], values: ["weight"] }] })).resolves.toMatchObject({ status: "refused", reason: "shop.png did not arrive whole. Send it again." });
  });

  it("go without words, and to a Group Leader with a text's own words", async () => {
    shop.open = [PLAN];
    await call(CARD_METHODS.comment, { cardId: PLAN.id, revision: revisionOf(PLAN.offerId), files: handed() });
    expect(repliesOf()).toEqual([{ text: "", images: IMAGES, files: [{ name: "codes.csv", text: "SPRING,10\n" }] }]);
    shop.open = [{ ...STUCK, answeredBy: "firstmate" }];
    await call(CARD_METHODS.comment, { cardId: STUCK.id, revision: revisionOf(STUCK.offerId), files: handed() });
    expect(repliesOf()[1]).toMatchObject({ files: [{ name: "codes.csv" }] });
  });

  it("go with a button, and stay for the next press when the engine refuses it", async () => {
    const files = handed();
    shop.answers["inf:cards:act"] = () => ({ refusal: "Not now." });
    expect(await press({ files })).toEqual({ status: "refused", reason: "Not now." });
    delete shop.answers["inf:cards:act"];
    expect(await press({ files })).toMatchObject({ status: "answered" });
    expect(shop.asked.filter(([request]) => request === "inf:cards:act").at(-1)?.[4]).toEqual({ answers: [], images: IMAGES, attachedFiles: [{ name: "codes.csv", data: CSV.toString("base64") }] });
  });

  it("are shown with the words alone and the answers there were", async () => {
    shop.threads[FEE.id] = [LINE, { id: 45, who: "captain", text: "[attached 1 image: shop.png]", words: "", at: AT + 99_500, sent: { pictures: [{ name: "shop.png", bytes: 5 }] } }];
    expect((await read(FEE.id)).thread).toEqual([
      { number: 44, who: "captain", text: "Like this", at: AT + 99_000, files: [{ name: "shop.png", bytes: PNG.length, picture: true }, { name: "codes.csv", bytes: CSV.length }], picks: PICKS },
      { number: 45, who: "captain", text: "", at: AT + 99_500, files: [{ name: "shop.png", bytes: 5, picture: true }] },
    ]);
  });

  it("are opened by where their copies lie, and one that is gone is none", async () => {
    const copy = join(tmp, "Apps/kept/a.png");
    mkdirSync(join(tmp, "Apps/kept"), { recursive: true });
    writeFileSync(copy, PNG);
    shop.sent = { [`${FEE.id}/44`]: [copy, join(tmp, "Apps/kept/gone.csv"), tmpdir()], [FEE.id]: [copy] };
    const where = (line: unknown, cardId: string = FEE.id): Promise<SentAnswer> => call(CARD_METHODS.sent, { cardId, line });
    expect(await where(44)).toEqual({ status: "ok", paths: ["Apps/kept/a.png", null, null] });
    expect(await where(0)).toEqual({ status: "ok", paths: ["Apps/kept/a.png"] });
    expect(await where(44, "card-other")).toEqual({ status: "missing" });
    await expect(where("44")).rejects.toThrow("line is not a number");
  });

  it("named as what a team lead's closing work changes open from its copy, and later from the project", async () => {
    const strip = "<section data-crew-documents><p>Documents this changes:</p><ul><li><code>docs/fees &amp; taxes.md</code></li><li><code>README.md</code></li></ul></section>";
    shop.open = [{ ...MERGE, taskId: "t-1", body: `<p>See <code>src/a.ts</code>.</p>${strip}` }];
    shop.tasks["t-1"] = { key: "SHOP-1", title: "Fees", project: "r-shop", closed: false, works: false };
    shop.running.engine.records = { ...shop.running.engine.records, task: () => ({ repoDir: join(tmp, "shop"), worktreeDir: join(tmp, "Apps/copies/t-1") }) as EngineTaskRecord };
    const own = join(tmp, "Apps/copies/t-1/docs");
    mkdirSync(own, { recursive: true });
    mkdirSync(join(tmp, "shop"));
    writeFileSync(join(own, "fees & taxes.md"), "Fees\n");
    writeFileSync(join(tmp, "shop/README.md"), "Shop\n");
    expect((await read(MERGE.id)).links).toEqual([
      { name: "docs/fees & taxes.md", paths: ["Apps/copies/t-1/docs/fees & taxes.md"] },
      { name: "README.md", paths: ["shop/README.md"] },
    ]);
    const open = (link: number, at = 0) => call(CARD_METHODS.file, { cardId: MERGE.id, link, at });
    expect(await open(0)).toEqual({ status: "ok", path: "Apps/copies/t-1/docs/fees & taxes.md", projectId: "p-shop" });
    expect(await open(1)).toEqual({ status: "ok", path: "shop/README.md", projectId: "p-shop" });
    rmSync(join(tmp, "Apps"), { recursive: true });
    expect(await open(0)).toEqual({ status: "missing" });
    expect(await open(2)).toEqual({ status: "missing" });
    expect(await open(0, 1)).toEqual({ status: "missing" });
  });

  it("that went with an answer stand on the closed card", async () => {
    answerFee(shop);
    const [closed] = shop.closed;
    if (closed) closed.past = { ...closed.past, carried: { sent: { pictures: [{ name: "shop.png", bytes: 5 }] } } };
    expect((await read(FEE.id)).own?.sent).toEqual([{ name: "shop.png", bytes: 5, picture: true }]);
  });

  it("leave only their names in the card files, which are under git", async () => {
    const { group, shown } = (await cards.one(FEE.id)) ?? {};
    expect(group).toBeDefined();
    if (!shown) return;
    const { thread } = filesOfCard(shown, [{ ...LINE, text: "Like this\n\n<file name=\"codes.csv\">SPRING,10</file>" }]);
    expect(thread).toContain("Like this\\n[attached shop.png, codes.csv]");
    expect(thread).not.toContain("SPRING");
  });
});

describe("a stop of Crew in the middle of a press", () => {
  const file = (): string => readFileSync(join(tmp, "presses.json"), "utf8");
  /** The press as it is on disk while the engine has not answered, in the backend that comes next. */
  const cutShort = async (go: () => Promise<unknown>, request: string): Promise<CardPresses> => {
    shop.answers[request] = () => new Promise(() => {});
    void go();
    await vi.waitFor(() => expect(shop.asked.some(([asked]) => asked === request)).toBe(true));
    delete shop.answers[request];
    shop.asked = [];
    return cardPresses({ file: join(tmp, "presses.json"), say });
  };

  it("sends it once more when the engine never had it, as the same gesture", async () => {
    shop.open = [FEE];
    const next = await cutShort(() => press(), "inf:cards:act");
    const { id } = (JSON.parse(file()) as { presses: { id: string }[] }).presses[0] ?? {};
    await next.resume("g-other", shop.running.engine);
    expect(shop.asked).toEqual([]);
    await next.resume("g-shop", shop.running.engine);
    await next.resume("g-shop", shop.running.engine);
    expect(shop.asked.filter(([request]) => request === "inf:cards:act")).toEqual([["inf:cards:act", FEE.id, "flat", "chrome", null, expect.objectContaining({ id }) as object]]);
    expect(file()).toBe('{"presses":[]}\n');
  });

  it("sends nothing when the card was answered, or is another version now", async () => {
    shop.open = [FEE];
    const next = await cutShort(() => press(), "inf:cards:act");
    shop.open = [FEE_CHANGED];
    await next.resume("g-shop", shop.running.engine);
    expect(shop.asked.map(([request]) => request)).toEqual(["inf:cards:list"]);
  });

  it("sends words again only when they are not under the card", async () => {
    shop.open = [FEE];
    const next = await cutShort(() => call(CARD_METHODS.comment, { cardId: FEE.id, revision: 1, words: "Hello" }), "inf:cards:reply");
    shop.threads[FEE.id] = [{ id: 8, who: "captain", text: "Hello", at: AT + 100_001 }];
    await next.resume("g-shop", shop.running.engine);
    expect(shop.asked.map(([request]) => request)).toEqual(["inf:cards:thread"]);
  });

  it("knows words by themselves that went with files, and sends the files again too", async () => {
    shop.open = [FEE];
    sent.part({ id: "a", at: 0, data: "AAAA" });
    const next = await cutShort(() => call(CARD_METHODS.comment, { cardId: FEE.id, revision: 1, words: "Hello", files: [{ id: "a", name: "a.bin" }] }), "inf:cards:reply");
    const again = cardPresses({ file: join(tmp, "presses.json"), say });
    await next.resume("g-shop", shop.running.engine);
    expect(shop.asked.find(([request]) => request === "inf:cards:reply")?.[2]).toEqual({ text: "Hello", attachedFiles: [{ name: "a.bin", data: "AAAA" }] });
    shop.asked = [];
    shop.threads[FEE.id] = [{ id: 8, who: "captain", text: "Hello\n[attached a.bin]", words: "Hello", at: AT + 100_001 }];
    await again.resume("g-shop", shop.running.engine);
    expect(shop.asked.map(([request]) => request)).toEqual(["inf:cards:thread"]);
  });
});

describe("what is told", () => {
  it("is each card that is another than before, once", async () => {
    shop.open = [FEE, PLAN];
    await cards.look();
    expect(told).toEqual([{ cards: [{ cardId: FEE.id, owner: { kind: "project", id: "p-shop" } }, { cardId: PLAN.id, owner: { kind: "group", id: "g-shop" } }] }]);
    await cards.look();
    expect(told).toHaveLength(1);
    answerFee(shop, { unheard: true });
    cards.heard("g-shop", "inf:cards", null);
    await vi.waitFor(() => expect(told).toHaveLength(2));
    shop.waiting = [{ lane: "9f2c1a7b", crashed: false }];
    cards.heard("g-shop", HOLDS_NEWS, undefined);
    await vi.waitFor(() => expect(told).toHaveLength(3));
    expect(told.slice(1).flatMap(({ cards }) => cards.map(({ cardId }) => cardId))).toEqual([FEE.id, FEE.id]);
    cards.heard("g-shop", "inf:quota", null);
    cards.heard("g-shop", "inf:cards:thread", { cardId: PLAN.id });
    expect(told.at(-1)?.cards.map(({ cardId }) => cardId)).toEqual([PLAN.id]);
  });

  it("is that an answer has reached the one who asked", async () => {
    answerFee(shop, { unheard: true });
    await cards.look();
    shop.closed = shop.closed.map((each) => ({ ...each, unheard: false }));
    cards.heard("g-shop", "inf:tasks", null);
    await vi.waitFor(() => expect(told).toHaveLength(2));
    expect(told[1]?.cards.map(({ cardId }) => cardId)).toEqual([FEE.id]);
  });

  it("has no card that the Group Leader waits for the account while Crew's own says it", async () => {
    let speaks = true;
    const both = groupCards({ running: () => [shop.running], changed: () => {}, say, accountSpeaks: () => speaks });
    shop.open = [{ ...PLAN, id: "card-fm-no-headroom", author: "host" } as typeof PLAN, FEE];
    const ids = async (): Promise<string[]> => (await both.all()).map(({ row }) => row.cardId);
    expect(await ids()).toEqual([FEE.id]);
    speaks = false;
    expect(await ids()).toEqual(["card-fm-no-headroom", FEE.id]);
  });

  it("keeps the rows of a group that could not be read", async () => {
    const words: string[] = [];
    const careful = groupCards({ running: () => [shop.running], changed: () => {}, say: (said) => void words.push(said) });
    shop.open = [FEE];
    await careful.all();
    shop.answers["inf:cards:list"] = () => {
      throw new Error("busy");
    };
    expect((await careful.all()).map(({ row }) => row.cardId)).toEqual([FEE.id]);
    expect(words).toEqual(["Shop: its cards were not read: Error: busy"]);
  });
});
