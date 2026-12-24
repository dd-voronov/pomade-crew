/**
 * The host's own words for the agents (`HostAgentTexts`): sections of the
 * first mate's context, served as the app's own saved facts are, and a
 * section of each fresh crewmate's brief. Real files stand behind them here,
 * read each time as a host reads them.
 */
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  fakeCrewmate,
  intentOf,
  setup as setupCrew,
  tick as crewTick,
} from "../../../tests/helpers/crewHarness";
import {
  decodeContext,
  type FakeSession,
  fakeClockEachTest,
  setup,
  tick,
} from "../../../tests/helpers/firstmateHarness";
import { scratchDir } from "../../../tests/helpers/scratchDirs";
import { decode } from "@toon-format/toon";
import { frame, type GivenPiece, givenText } from "../session/given";
import type { SessionGiven, Told } from "../session/givenRecord";
import { DELIVERY_CHANGES, DELIVERY_COMPLETE } from "./contextDelivery";
import type { FirstmateAgent } from "./firstmateAgent";

// What the product spawns runs at this run's own priority (tests/helpers/unclampedQos.ts).
vi.mock("../utilityQos", async (importOriginal) =>
  (await import("../../../tests/helpers/unclampedQos")).unclampedQos(importOriginal),
);

fakeClockEachTest();

const FIRST = '# Quiz\n\nThe site reads the "questions" package: change it first.\n[user]\n— Привет 👋\n';

/** A document on disk, and the host's reading of it. */
function document(text?: string) {
  const file = join(scratchDir("host-texts-"), "GROUP.md");
  if (text !== undefined) writeFileSync(file, text);
  return { file, read: () => (existsSync(file) ? readFileSync(file, "utf8") : undefined) };
}

async function turn(
  { agent, session }: { agent: FirstmateAgent; session: FakeSession },
  words: string,
): Promise<Record<string, unknown>> {
  await agent.converse(words);
  const context = decodeContext(session.prompts.at(-1) as string);
  session.emitTurnEnd("Noted.");
  session.resolveNextPrompt();
  await tick();
  return context as unknown as Record<string, unknown>;
}

describe("the host's sections of the first mate's context", () => {
  it("are served whole once, then only after the file changes, and named when they are gone", async () => {
    const { file, read } = document(FIRST);
    const fixture = setup({ hostSections: () => ({ group_document: read() }) });
    const first = await turn(fixture, "hello");
    expect(first.delivery).toBe(DELIVERY_COMPLETE);
    expect(first.group_document).toBe(FIRST);

    const second = await turn(fixture, "and now?");
    expect(second.delivery).toBe(DELIVERY_CHANGES);
    expect(second).not.toHaveProperty("group_document");

    writeFileSync(file, `${FIRST}\nShip on Fridays.\n`);
    const third = await turn(fixture, "anything new?");
    expect(third.delivery).toBe(DELIVERY_CHANGES);
    expect(third.group_document).toBe(`${FIRST}\nShip on Fridays.\n`);
    expect(await turn(fixture, "and now?")).not.toHaveProperty("group_document");

    rmSync(file);
    expect((await turn(fixture, "still there?")).removed_sections).toContain("group_document");
  });

  it("are served whole again after a fold, as the file is by then", async () => {
    const { file, read } = document(FIRST);
    const fixture = setup({ hostSections: () => ({ group_document: read() }) });
    await turn(fixture, "hello");
    fixture.session.emit({ type: "context_compacted" });
    const folded = await turn(fixture, "after the fold");
    expect(folded.delivery).toBe(DELIVERY_COMPLETE);
    expect(folded.group_document).toBe(FIRST);

    writeFileSync(file, "# Quiz\n");
    fixture.session.emit({ type: "context_compacted" });
    expect((await turn(fixture, "after another")).group_document).toBe("# Quiz\n");
  });

  it("are steered into a turn that a fold interrupts", async () => {
    const { read } = document(FIRST);
    const { agent, session } = setup({ hostSections: () => ({ group_document: read() }) });
    await agent.converse("hello");
    session.emit({ type: "context_compacted", turn: "goes-on" });
    await tick();
    const steered = decodeContext(session.steers.at(-1) as string);
    expect(steered).toHaveProperty("group_document", FIRST);
    session.emitTurnEnd("Noted.");
    session.resolveNextPrompt();
    await tick();
  });

  it("never stand in for one of the app's own, and add nothing when the host gives none", async () => {
    const taken = await turn(setup({ hostSections: () => ({ quota: "none left" }) }), "hello");
    expect(taken.quota).toBe("codex 62% weekly on_pace");

    const names = async (options: Parameters<typeof setup>[0]) =>
      Object.keys(await turn(setup(options), "hello"));
    expect(await names({ hostSections: () => ({ group_document: undefined }) })).toEqual(
      await names({}),
    );
  });
});

/** Parts a host gives of one text. */
const parts = (text: string): GivenPiece[] => [
  frame("The group's document.\n\n"),
  { from: { kind: "group", path: "/ws/GROUP.md" }, text },
];
/** Has a session keep what it is told, for the test to read. */
const keeping = (session: object) => {
  const told: Told[] = [];
  const whenRead = new Map<string, readonly Told[]>();
  Object.assign(session, {
    givenKept: {
      told: (each: readonly Told[]) => told.push(...each),
      toldWhenRead: (message: string, each: readonly Told[]) => whenRead.set(message, each),
      directions: () => undefined,
      usage: async () => undefined,
    } satisfies SessionGiven,
  });
  return { told, whenRead };
};

describe("what the first mate's session keeps of a context", () => {
  it("is each section as it read it, in its parts, and its facts without the account", async () => {
    let text: string | undefined = FIRST;
    const fixture = setup({
      hostSections: () => ({ group_document: text === undefined ? undefined : parts(text) }),
    });
    const { told } = keeping(fixture.session);
    const first = await turn(fixture, "hello");
    expect(told.map(({ section }) => section)).toEqual(["group_document", "directions", "state"]);
    expect(told[0]?.pieces).toEqual(parts(FIRST));
    expect(first.group_document).toBe(givenText(told[0]?.pieces ?? []));
    const { delivery: _delivery, group_document: _document, quota, ...facts } = first;
    expect(quota).toBeDefined();
    expect(told[2]?.without).toEqual(["quota"]);
    expect(facts).toMatchObject(decode(givenText(told[2]?.pieces ?? [])) as object);

    text = "Ship on Fridays.";
    await turn(fixture, "and now?");
    text = undefined;
    await turn(fixture, "and then?");
    expect(told.slice(3)).toEqual([
      { section: "group_document", pieces: parts("Ship on Fridays.") },
      { section: "group_document", pieces: [] },
    ]);
  });
});

describe("what a crewmate's session keeps of its first message", () => {
  it("is the brief to the letter, the host's section in its parts", async () => {
    const crewmate = fakeCrewmate();
    const { whenRead } = keeping(crewmate);
    const { supervisor } = setupCrew(crewmate, { hostBriefSection: () => parts(FIRST) });
    await supervisor.intake.commission({
      title: "Compare two laptops",
      intent: intentOf("Compare two laptops for the captain."),
    });
    await crewTick();
    const [message = ""] = crewmate.promptCalls;
    const pieces = whenRead.get(message)?.flatMap((each) => each.pieces) ?? [];
    expect(givenText(pieces)).toBe(message);
    expect(pieces).toContainEqual(parts(FIRST)[1]);
    expect(pieces[0]?.from).toEqual({ kind: "brief" });
  });
});

describe("the host's section of a crewmate's brief", () => {
  const briefOf = async (hostBriefSection?: () => string | undefined): Promise<string> => {
    const crewmate = fakeCrewmate();
    const { supervisor } = setupCrew(crewmate, hostBriefSection ? { hostBriefSection } : {});
    await supervisor.intake.commission({
      title: "Compare two laptops",
      intent: intentOf("Compare two laptops for the captain."),
    });
    await crewTick();
    return crewmate.promptCalls[0] ?? "";
  };

  it("stands in it once, below the task's own words, as the file is at the start", async () => {
    const { file, read } = document("# Old\n");
    writeFileSync(file, FIRST);
    const brief = await briefOf(read);
    expect(brief.split(FIRST)).toHaveLength(2);
    expect(brief.indexOf("Compare two laptops for the captain.")).toBeLessThan(
      brief.indexOf(FIRST),
    );
  });

  it("is absent when the host gives none", async () => {
    expect(await briefOf(() => undefined)).toBe(await briefOf());
  });
});
