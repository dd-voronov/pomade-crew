import type { SavedCard } from "pomade-kit/cards";
import { expect, it } from "vitest";

import type { CardLine } from "../../cards/api";
import { type CardNote, notesText, saidPieces } from "../../cards/notes";
import { withAnswer } from "./answerLine";

const AT = 1_000;
const answered = (words: string): SavedCard => ({ state: "answered", answered: { button: { id: "go", label: "Go" }, at: AT, revision: 1, words } }) as unknown as SavedCard;
const line = (number: number, at: number, text: string): CardLine => ({ number, who: "captain", text, at });

it("puts the words of an answer before the comments that came with it, with no line that reads as a quote", () => {
  const thread = [line(1, 10, "Which one?"), line(2, AT, "> [1] row\n> 3 hours\nToo long.")];
  expect(withAnswer(thread, answered("> as you said"), undefined).map(({ text }) => text)).toEqual(["Which one?", " > as you said", "> [1] row\n> 3 hours\nToo long."]);
});

it("leaves the comments of an answer in the crew's own sessions quoted, and says nothing twice", () => {
  const note: CardNote = { id: "n", kind: "row", label: "", heading: "", path: "", quote: "3 hours", comment: "Too long." } as unknown as CardNote;
  const words = notesText("The small one", [note]);
  const lines = withAnswer([], answered(words), {});
  expect(saidPieces(lines[0]?.text ?? "")).toEqual([{ quoted: false, text: "The small one" }, { quoted: true, place: "row", text: "3 hours" }, { quoted: false, text: "Too long." }]);
  const thread = [line(1, AT, words)];
  expect(withAnswer(thread, answered(words), {})).toBe(thread);
});

it("shows the files that went with an answer, also when no word did", () => {
  const sent = [{ name: "shop.png", bytes: 5, picture: true as const }];
  expect(withAnswer([], answered("Like this"), { sent })).toEqual([{ ...line(0, AT, "Like this"), files: sent }]);
  expect(withAnswer([], answered(""), { sent })).toEqual([{ ...line(0, AT, ""), files: sent }]);
  expect(withAnswer([], answered(""), {})).toEqual([]);
});
