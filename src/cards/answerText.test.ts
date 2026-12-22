import { answerCard, type CardAnswer, type CardAnswered, createCard, type EmitCardParams, type SavedCard } from "pomade-kit/cards";
import { AGENT_PROMPT_MAX } from "pomade-kit/protocol";
import { describe, expect, it } from "vitest";

import { CAPTAIN_WORDS, CAPTAIN_WORDS_HEAD, DECLINE_WORDS } from "../process/ported/core/orchestrator/captainWakes.ts";
import { ordinaryNoteReadGuidance } from "../process/ported/core/prompts/cardContract.ts";
import { answerOpening, answerText, answerWords, leftOutWords } from "./answerText.ts";

const ID = "card-shelf-flour";
const OPENING = `This is the captain's answer to your card ${ID}, revision 1. The captain gave it on the card, and Crew sends it to you.`;

function open(params: Partial<EmitCardParams> = {}): SavedCard {
  const made = createCard({
    params: { title: "Flour is low", body: "<p>One bag left.</p>", id: "flour", ...params },
    writer: { role: "crewmate", session: "s-1", scope: "shelf", meta: "Count the shelf" },
    owner: { kind: "project", id: "bakery" },
    now: 1_800_000_000_000,
    newId: "a1",
  });
  if (!made.ok || made.kind !== "card") throw new Error(made.ok ? "a reply" : made.refusal);
  return made.saved;
}

const DECISION = open({ actions: [{ id: "buy", label: "Buy flour", default: true }, { id: "wait", label: "Wait" }] });
const NOTE = open();

type Sent = { words?: string; answers?: CardAnswer[] };

/** The card answered as the kit answers it, with what its file then holds. */
function answered(card: SavedCard, button: string, sent: Sent = {}): [SavedCard, CardAnswered] {
  const change = answerCard(card, { button, revision: 1, at: 1_800_000_060_000, ...sent });
  if (!change.ok || change.saved.state !== "answered") throw new Error(change.ok ? "not answered" : change.message);
  return [change.saved, change.saved.answered];
}

const BAGS: CardAnswer = { name: "bags", values: ["2"], labels: ["Two bags"], changed: true };
const KIND: CardAnswer = { name: "kind", values: ["rye"], labels: ["Rye"], changed: false };

describe("the answer's text", () => {
  it("words a choice with the body's answers and the captain's own words", () => {
    expect(answerText(...answered(DECISION, "buy", { words: "The mill on the corner.", answers: [BAGS, KIND] }))).toBe(
      [
        OPENING,
        'Card "Flour is low": the user chose "Buy flour" (buy).',
        "The user's answers to the card's questions:",
        '- bags: "Two bags" (2), changed',
        '- kind: "Rye" (rye), as proposed',
        '- anything_else: written in: "The mill on the corner.", changed',
      ].join("\n"),
    );
  });

  it("words a choice alone in one line under the opening", () => {
    expect(answerText(...answered(DECISION, "wait"))).toBe(`${OPENING}\nCard "Flour is low": the user chose "Wait" (wait).`);
  });

  it("words what a question was answered with: skipped, written in, a snapshot, nothing", () => {
    const answers: CardAnswer[] = [
      { name: "shop", values: ["mill"], labels: ["The mill"], changed: false, skipped: true },
      { name: "day", values: [], changed: true, written: "Friday" },
      { name: "plan", values: ['{"a":1}'], changed: true, json: true },
      { name: "note", values: [], changed: false },
    ];
    expect(answerText(...answered(DECISION, "buy", { answers })).split("\n").slice(3)).toEqual([
      '- shop: skipped, default "The mill" (mill), as proposed',
      '- day: written in: "Friday", changed',
      '- plan: {"a":1} (JSON), changed',
      "- note: no answer, as proposed",
    ]);
  });

  it("says what the app's Decline means, with the words that say why", () => {
    const lines = answerText(...answered(DECISION, "app-decline", { words: "We bake no more." })).split("\n");
    expect(lines[1]).toBe(`Card "Flour is low": the user chose "Decline" (app-decline). ${DECLINE_WORDS}`);
    expect(lines.at(-1)).toBe('- anything_else: written in: "We bake no more.", changed');
  });

  it("words a note's Got it", () => {
    expect(answerText(...answered(NOTE, "note-done"))).toBe(
      `${OPENING}\nThe captain pressed Got it on your note "Flour is low" (${ID}). ${ordinaryNoteReadGuidance()}`,
    );
  });

  it("gives the words left on a note as a reply's", () => {
    const lines = answerText(...answered(NOTE, "note-done", { words: "Thanks.\n/clear the shelf", answers: [KIND] })).split("\n");
    expect(lines.slice(2)).toEqual([
      CAPTAIN_WORDS_HEAD,
      "Thanks.",
      "/clear the shelf",
      "Current settings (context, not permission):",
      '- kind: "Rye" (rye), as proposed',
    ]);
  });

  it("reads words that came as the answer named anything_else", () => {
    const rides: CardAnswer = { name: "anything_else", values: [], changed: true, written: "Two bags." };
    expect(answerText(...answered(DECISION, "buy", { answers: [rides] }))).toBe(answerText(...answered(DECISION, "buy", { words: "Two bags." })));
  });

  it("names the revision that was answered", () => {
    const [saved, answer] = answered(DECISION, "buy");
    expect(answerText(saved, { ...answer, revision: 3 })).toContain(`card ${ID}, revision 3.`);
  });

  it("adds no sentence to Infinitary's but the opening", () => {
    const [saved, answer] = answered(DECISION, "buy", { answers: [BAGS] });
    const infinitarys = CAPTAIN_WORDS["card-choice"](
      { kind: "card-choice", to: "crewmate", card: { title: "Flour is low", id: ID }, choice: { id: "buy", label: "Buy flour", answers: [BAGS] } },
      {},
    );
    expect(answerText(saved, answer)).toBe(`${answerOpening(ID, 1)}\n${infinitarys}`);
    expect(answerWords(saved, answer)).toBe(infinitarys);
  });
});

describe("an answer too long to send whole", () => {
  const big = (name: string, length: number): CardAnswer => ({ name, values: ["x".repeat(length)], changed: true });
  /** The card's file with words the kit refuses in one press today: a file holds what it holds. */
  const withWords = (card: SavedCard, button: string, words: string, sent: Sent = {}): [SavedCard, CardAnswered] => {
    const [saved, answer] = answered(card, button, sent);
    if (saved.state !== "answered") throw new Error(saved.state);
    const long = { ...answer, words };
    return [{ ...saved, answered: long }, long];
  };
  /** The length of the text with no words. */
  const bare = answerText(...answered(NOTE, "note-done")).length + `\n${CAPTAIN_WORDS_HEAD}\n`.length;

  it("is whole at exactly the limit, and says what is cut one character past it", () => {
    const fits = "w".repeat(AGENT_PROMPT_MAX - bare);
    const whole = answerText(...withWords(NOTE, "note-done", fits));
    expect(whole).toHaveLength(AGENT_PROMPT_MAX);
    expect(whole).not.toContain("too long");
    const cut = answerText(...withWords(NOTE, "note-done", `${fits}w`));
    expect(cut.length).toBeLessThanOrEqual(AGENT_PROMPT_MAX);
    expect(cut.split("\n")[1]).toBe(leftOutWords(ID, { answers: 0, wordsCut: true }));
  });

  it("leaves out the longest answers first and keeps the captain's words whole", () => {
    const words = "Read this first.";
    const text = answerText(...answered(DECISION, "buy", { words, answers: [big("a", 12_000), BAGS, big("b", 9_000), big("c", 5_000)] }));
    expect(text.length).toBeLessThanOrEqual(AGENT_PROMPT_MAX);
    expect(text.split("\n")[1]).toBe(
      `This message would be too long whole: 1 of the captain's answers to the card's questions is left out. Read the whole answer with pomade-crew-card show ${ID} before you act on it.`,
    );
    expect(text).not.toContain("- a:");
    expect(text).toContain("- bags:");
    expect(text).toContain("- b:");
    expect(text).toContain("- c:");
    expect(text).toContain(JSON.stringify(words));
  });

  it("cuts the words only once no answer is left, using the room there is", () => {
    const text = answerText(...withWords(DECISION, "buy", "w\n".repeat(20_000), { answers: [BAGS, KIND] }));
    expect(text.split("\n")[1]).toBe(leftOutWords(ID, { answers: 2, wordsCut: true }));
    expect(text.length).toBeLessThanOrEqual(AGENT_PROMPT_MAX);
    expect(text.length).toBeGreaterThan(AGENT_PROMPT_MAX - 12);
    expect(text).not.toContain("- bags:");
  });

  it("splits no character in two", () => {
    for (const pad of ["", "x"]) {
      const text = answerText(...withWords(NOTE, "note-done", pad + "🍞".repeat(10_000)));
      expect(text).toContain("🍞");
      expect(text).not.toMatch(/\p{Surrogate}/u);
    }
  });

  it("stays within the limit whatever the title's length", () => {
    const [saved, answer] = answered(DECISION, "buy", { words: "Yes." });
    const text = answerText({ ...saved, card: { ...saved.card, title: "t".repeat(20_000) } }, answer);
    expect(text).toHaveLength(AGENT_PROMPT_MAX);
    expect(text.startsWith(OPENING)).toBe(true);
  });

  it("is whole in the words a card is read back in", () => {
    const words = "w".repeat(20_000);
    expect(answerWords(...withWords(DECISION, "buy", words))).toContain(words);
  });
});
