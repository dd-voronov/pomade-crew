/**
 * What the first mate says in the turn a card's answer began, which no
 * message of the captain's has beside it: kept until it says something to a
 * newer message.
 */

import type { Card } from "@shared/cards";
import { describe, expect, it } from "vitest";
import {
  crewCard,
  fakeClockEachTest,
  firstmateCard,
  setup,
  tick,
} from "../../tests/helpers/firstmateHarness";

fakeClockEachTest();

const ACTIONS: Card["actions"] = [
  { id: "save", label: "Save all three", default: true },
  { id: "leave", label: "Leave them" },
];

function crew() {
  const at = setup({
    seedTasks: [{ id: "timer", title: "Add a timer", status: "idle" }],
    seedCards: [
      ...["one", "two"].map((id) => ({
        ...firstmateCard(`card-fm-${id}`, "timer", "Save these directions?", ACTIONS),
        taskId: undefined,
      })),
      { ...crewCard("card-timer-1", "timer", "Which sound?", "<p>Pick.</p>"), actions: ACTIONS },
    ] as Card[],
  });
  /** The running turn ends with these words. */
  const says = async (words: string) => {
    at.session.emitTurnEnd(words);
    at.session.resolveNextPrompt();
    await tick();
  };
  const press = async (card: string, action = "save") => {
    at.supervisor.cardActions.act(card, action, "chrome");
    await tick();
  };
  const line = () => at.settings.getFirstmateAnswerLine();
  return { ...at, says, press, line };
}

describe("the line of an answer on a card", () => {
  it("has the button pressed and the words that closed its turn, once they are there", async () => {
    const { says, press, line, agent, tasks } = crew();
    void agent.converse("what is saved?");
    await tick();
    await says("None saved yet.");
    await press("card-fm-one");
    expect(line()).toBeNull();
    await says("Saved\nall three.");
    expect(line()).toEqual({
      at: expect.any(Number),
      you: "Save all three",
      text: "Saved all three.",
      words: "Saved\nall three.",
    });
    // The message before it keeps its own.
    expect(tasks.capture.lastTurn()?.reply?.text).toBe("None saved yet.");
  });

  it("is the last one's of two answers, each in a turn of its own", async () => {
    const { says, press, line } = crew();
    await press("card-fm-one");
    await press("card-fm-two", "leave");
    await says("Saved.");
    expect(line()).toMatchObject({ you: "Save all three", text: "Saved." });
    await says("Left as they are.");
    expect(line()).toMatchObject({ you: "Leave them", text: "Left as they are." });
  });

  it("goes once a newer message has its reply, and not before", async () => {
    const { says, press, line, agent } = crew();
    await press("card-fm-one");
    await says("Saved.");
    void agent.converse("and now?");
    await tick();
    expect(line()).toMatchObject({ text: "Saved." });
    await says("All done.");
    expect(line()).toBeNull();
  });

  it("is not written when a message is read in the turn too, whose reply the words are", async () => {
    const { says, press, line, agent, tasks } = crew();
    await press("card-fm-one");
    void agent.converse("and be quick");
    await tick();
    await says("Saved, quickly.");
    expect(line()).toBeNull();
    expect(tasks.capture.lastTurn()?.reply?.text).toBe("Saved, quickly.");
  });

  it("stays as it was when the answer starts no turn of the first mate's, or the turn fails", async () => {
    const { says, press, line, session } = crew();
    await press("card-fm-one");
    await says("Saved.");
    await press("card-timer-1");
    expect(session.prompts).toHaveLength(1);
    expect(line()).toMatchObject({ text: "Saved." });
    await press("card-fm-two", "leave");
    session.emitTurnFailed("529 overloaded");
    session.resolveNextPrompt();
    await tick();
    expect(line()).toMatchObject({ text: "Saved." });
  });
});
