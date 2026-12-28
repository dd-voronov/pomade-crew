import { cardPaths, type EmitCardParams, MAX_CARD_BODY_LENGTH, type SavedCard } from "pomade-kit/cards";
import { describe, expect, it } from "vitest";

import { GROUP_DOCUMENT_BUTTON } from "../../mates/groupChange.ts";
import { savedCard } from "../cards.fixture.ts";
import { groupDocuments } from "../groupDocuments.ts";
import { tempFolder } from "../tasks.fixture.ts";
import { mateCards } from "./mateCards.ts";

const GROUP = "g-quiz";
const PLACE = { owner: { kind: "group" as const, id: GROUP }, cardId: "card-1" };
const CHANGE = '<figure data-inf-wording><blockquote data-inf-before>Ask Nora.</blockquote><blockquote data-inf-after>Ask nobody.</blockquote></figure>';
const MERGED = [{ taskId: "0a1b2c3d", key: "QUIZ-1", title: "Say how long", direction: "Docs merge without asking." }];
const PROPOSAL: EmitCardParams = { title: "Ask nobody?", body: CHANGE, actions: [{ id: GROUP_DOCUMENT_BUTTON, label: "Change it", default: true }, { id: "leave", label: "Leave it" }] };

function made() {
  const documents = groupDocuments(tempFolder());
  documents.write(GROUP, "# Quiz\n\nAsk Nora.\n", null);
  const answers: { groupId: string; path: string; text: string }[] = [];
  let changes = 0;
  let saved: SavedCard;
  let merged = MERGED;
  const cards = mateCards({
    mates: { groupOf: () => GROUP, answer: (groupId, path, text) => void answers.push({ groupId, path, text }), answerOf: () => null },
    documents,
    store: { files: { read: () => ({ status: "ok", saved }) } } as never,
    documentChanged: () => (changes += 1),
    merges: { of: () => merged, shown: () => void (merged = []) },
  });
  return {
    documents,
    cards,
    answers,
    changes: () => changes,
    press(button: string) {
      const card = savedCard("wording", PROPOSAL, { owner: PLACE.owner });
      saved = { ...card, state: "answered", answered: { button: { id: button, label: button }, at: 1 } } as unknown as SavedCard;
      cards.answer(PLACE, "The Owner chose.");
    },
  };
}

describe("a Group Leader's card that changes the group's document", () => {
  it("writes what it showed on the press of its button, and tells the Group Leader so", () => {
    const at = made();
    expect(at.cards.refusalOf(GROUP, PROPOSAL)).toBeUndefined();
    at.press(GROUP_DOCUMENT_BUTTON);
    expect(at.documents.read(GROUP).text).toBe("# Quiz\n\nAsk nobody.\n");
    expect(at.changes()).toBe(1);
    expect(at.answers).toEqual([{ groupId: GROUP, path: cardPaths(PLACE).card, text: "The Owner chose.\n\nCrew put the wording the card shows into the group's document." }]);
  });

  it("writes nothing on another button, nor over a document that has other words by then", () => {
    const at = made();
    at.press("leave");
    expect(at.answers[0]?.text).toBe("The Owner chose.");
    at.documents.write(GROUP, "# Quiz\n\nAsk Irma.\n", at.documents.read(GROUP).version);
    at.press(GROUP_DOCUMENT_BUTTON);
    expect(at.documents.read(GROUP).text).toBe("# Quiz\n\nAsk Irma.\n");
    expect(at.answers[1]?.text).toContain("Crew did not change the group's document.");
    expect(at.changes()).toBe(0);
  });

  it("is refused when its change does not fit, and so is one with a merge or a discard on it", () => {
    const { cards } = made();
    expect(cards.refusalOf(GROUP, { ...PROPOSAL, body: CHANGE.replace("Ask Nora.", "Ask Bo.") })).toContain("nowhere");
    expect(cards.refusalOf(GROUP, { title: "x", actions: [{ id: "merge", effect: { kind: "merge", after: "close" } }] })).toContain("the crewmate's own card");
    expect(cards.refusalOf(GROUP, { title: "x", body: "<p>Hello.</p>" })).toBeUndefined();
  });
});

describe("what merged without asking", () => {
  it("goes on a note, and waits for one past a card that asks something or has no room", () => {
    const { cards } = made();
    const asks = cards.withMerges(GROUP, "<p>Which?</p>", { isNote: false, before: undefined });
    asks.listed();
    expect(asks.body).toBe("<p>Which?</p>");
    const full = `<p>${"x".repeat(MAX_CARD_BODY_LENGTH - 7)}</p>`;
    const long = cards.withMerges(GROUP, full, { isNote: true, before: undefined });
    long.listed();
    expect(long.body).toBe(full);
    const note = cards.withMerges(GROUP, "<p>Done.</p>", { isNote: true, before: undefined });
    expect(note.body).toContain("QUIZ-1");
    note.listed();
    expect(cards.withMerges(GROUP, "<p>More.</p>", { isNote: true, before: undefined }).body).toBe("<p>More.</p>");
  });
});
