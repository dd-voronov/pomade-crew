/**
 * What the captain's press on a card's button comes to for the agent that put
 * the card up, with what Crew leaves out (`src/engine/leftOut.ts`): a button of
 * the agent's own, and one that leads where Crew has no page.
 */

import type { Card, CardAction } from "@shared/cards";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LEFT_OUT } from "../../../src/engine/leftOut";
import { crewCard, fakeClockEachTest, setup, tick } from "../../tests/helpers/firstmateHarness";
import { AcpToolServer } from "../core/antigravity/acpToolServer";
import { signInRefusal } from "../core/forge";
import { nameLeftOut } from "../core/leftOut";
import { threadReplyLead } from "../core/orchestrator/captainWakes";
import { forgeSignInCard } from "../core/orchestrator/hostCards";
import { createEmitCardTool, EMIT_CARD_TOOL } from "../core/pi/cardTool";

fakeClockEachTest();
beforeEach(() => {
  nameLeftOut(LEFT_OUT);
  return () => nameLeftOut(undefined);
});

/** The two buttons of the owner test, as the first mate wrote them. */
const FOLDER: CardAction = {
  id: "folder",
  label: "Choose folder",
  effect: { kind: "open", target: "projects", folder: true },
};
const SIGN_IN: CardAction = {
  id: "sign-in",
  label: "Sign in to GitHub",
  effect: { kind: "open", target: "projects", signIn: "github.com" },
};
const QUESTION = {
  title: "Where is the price-tag project?",
  body: "<p>I need its folder or its place on GitHub.</p>",
};

describe("a press on the first mate's card", () => {
  function asked(actions: CardAction[]) {
    const at = setup({});
    const cardId = at.supervisor.addFirstmateCard({ ...QUESTION, actions });
    // As the first mate's emit_card files the question that belongs to no task.
    const { id: taskId } = at.tasks.capture.fileDecision({
      id: "folder-ask",
      title: QUESTION.title,
      cardId,
      repoId: null,
    });
    expect(at.tasks.get(taskId)?.status).toBe("open");
    return { ...at, cardId, taskId };
  }

  it.each([FOLDER, SIGN_IN])(
    "on $label, which Crew cannot carry out, is its answer, and card and task stay open",
    async (button) => {
      const { supervisor, tasks, session, cardId, taskId } = asked([FOLDER, SIGN_IN]);
      const written = { name: "anything_else", values: [], changed: true, written: "or ask Shop" };
      expect(
        supervisor.cardActions.act(cardId, button.id, "chrome", { answers: [written] }),
      ).toEqual({});
      await tick();
      expect(supervisor.cards.get(cardId)?.status).toBe("ready");
      expect(tasks.get(taskId)?.status).toBe("open");
      expect(supervisor.cards.thread(cardId).messages).toMatchObject([
        { who: "captain", text: `${button.label}\n\nor ask Shop` },
      ]);
      const heard = session.prompts.join("\n");
      expect(heard).toContain(button.label);
      expect(heard).toContain("or ask Shop");
      expect(heard).toContain("Nothing opened and nothing was done");
    },
  );

  it("on a button of its own reaches it with the words written beside it", async () => {
    const { supervisor, session, cardId } = asked([
      { id: "ask-shop", label: "Ask the Shop" },
      { id: "wait", label: "Leave it" },
    ]);
    const written = { name: "anything_else", values: [], changed: true, written: "today" };
    supervisor.cardActions.act(cardId, "ask-shop", "chrome", { answers: [written] });
    await tick();
    expect(session.prompts.join("\n")).toMatch(/Ask the Shop[^]*Where is the price-tag[^]*today/);
    expect(supervisor.cards.get(cardId)).toBeUndefined();
  });
});

describe("a press on a crewmate's card", () => {
  const pressed = async (action: CardAction) => {
    const card = crewCard("card-meter-1", "meter", "Which meter?", "<p>There are two.</p>");
    const at = setup({
      seedTasks: [{ id: "meter", title: "Steady the meter", status: "running" }],
      seedCards: [{ ...card, actions: [action] }],
    });
    const steered = vi
      .spyOn(at.supervisor.steer, "steerCrewmate")
      .mockResolvedValue(undefined as never);
    at.supervisor.cardActions.act(card.id, action.id);
    await tick();
    return { ...at, card, steered };
  };

  it("on a button Crew cannot carry out is its answer, and card and task stay open", async () => {
    const { supervisor, tasks, card, steered } = await pressed(SIGN_IN);
    expect(supervisor.cards.get(card.id)?.status).toBe("ready");
    expect(tasks.get("meter")?.status).toBe("active");
    expect(steered).toHaveBeenCalledOnce();
    const [to, wake] = steered.mock.calls[0] ?? [];
    expect(to).toBe("meter");
    expect(wake).toMatchObject({
      facts: { kind: "thread-reply", words: SIGN_IN.label, opensNothing: true },
    });
    const { facts } = wake as { facts: Parameters<typeof threadReplyLead>[0] };
    expect(threadReplyLead(facts)).toContain("Nothing opened and nothing was done");
  });

  it("on a button of its own reaches it", async () => {
    const { steered } = await pressed({ id: "left", label: "The left one" });
    expect(steered.mock.calls[0]).toMatchObject([
      "meter",
      { facts: { kind: "card-choice", choice: { id: "left", label: "The left one" } } },
      "captain",
      expect.anything(),
    ]);
  });
});

it("a press on the app's own card for a sign-in wakes the first mate, and the card stays", async () => {
  const card: Card = {
    ...forgeSignInCard("card-forge-github.com", "github.com", "GitHub", 1, { cli: true }),
    createdAt: Date.now(),
  };
  const { supervisor, session } = setup({ seedCards: [card] });
  supervisor.cardActions.act(card.id, "sign-in");
  await tick();
  expect(supervisor.cards.get(card.id)?.status).toBe("ready");
  expect(session.prompts.join("\n")).toContain("Nothing opened and nothing was done");
});

describe("emit_card", () => {
  const card = (effect: object) => ({
    ...QUESTION,
    actions: [
      { id: "go", label: "Go", default: true, effect },
      { id: "no", label: "Not now" },
    ],
  });
  const INSTEAD = /Ask for that in the card's words, and give each choice as an action without an effect/;
  const effects = [
    { kind: "open", target: "projects", folder: true },
    { kind: "open", target: "projects", sign_in: "github.com" },
    { kind: "open", target: "settings" },
  ];
  const onCard = vi.fn(() => "card-1");
  const bind = (browser: boolean) =>
    EMIT_CARD_TOOL.bind({ onCard, ...(browser ? { browser: {} } : {}) } as never);

  it.each([
    ["the first mate", createEmitCardTool(onCard, undefined, { role: "firstmate" })],
    ["a crewmate", bind(false)],
    ["a crewmate with a browser", bind(true)],
  ] as const)("offers %s no button that opens the app, and says what to do instead", async (_, tool) => {
    if (!tool) throw new Error("no emit_card");
    const served = `${tool.description}\n${JSON.stringify(tool.parameters)}`;
    expect(served).not.toMatch(/(?<!_)sign_in|Choose folder|"projects"|"folder"/);
    const server = new AcpToolServer([tool]);
    for (const effect of effects) {
      const said = await server.call("emit_card", card(effect));
      expect(said.isError).toBe(true);
      expect(JSON.stringify(said.content)).toMatch(INSTEAD);
    }
    expect(onCard).not.toHaveBeenCalled();
  });
});

it("a host nobody is signed in to is told in words, with no button to carry", () => {
  const { ways } = signInRefusal({ host: "github.com", name: "GitHub", repoId: "r1" });
  expect(ways[0]).toEqual({
    label: "Sign in to GitHub",
    words: expect.stringContaining("gh auth login"),
  });
  expect(ways[1]).toMatchObject({ tool: "app_change" });
});
