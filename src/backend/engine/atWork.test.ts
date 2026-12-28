// What Pomade hears of the engines' work, with the kit's fake host: no test holds the real Mac.

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";

import type { FakeHost } from "pomade-kit/fake-host";
import { serveFakeHost } from "pomade-kit/fake-host/node";
import { connectSocket } from "pomade-kit/node";
import type { HostClient } from "pomade-kit/sdk";

import type { Group } from "../../groups/api.ts";
import { testPomade } from "../cards.fixture.ts";
import { type AtWork, atWork } from "./atWork.ts";

const QUIZ: Group = { id: "g-quiz", name: "Quiz", projects: [{ id: "p-quizlab", name: "QuizLab", root: "Projects/quizlab" }] };
const SHOP: Group = { id: "g-shop", name: "Shop", projects: [] };
const IDLE = { turns: [], background: false };
const crewmate = { lane: "t-1", project: "/work/Projects/quizlab" };

let said: string[] = [];
afterEach(() => void (said = []));

/** A Pomade with this test as Crew's backend on its socket, the only client these calls are open to. */
async function pomade(): Promise<{ fake: FakeHost; host: HostClient }> {
  const { fake } = await testPomade();
  const userData = mkdtempSync(join(tmpdir(), "crew-work-"));
  const served = await serveFakeHost(fake, { userData });
  const connected = await connectSocket({ role: "backend", env: served.env("backend") });
  if (connected.status !== "connected") throw new Error(connected.status);
  onTestFinished(async () => {
    connected.host.close();
    await served.close();
    rmSync(userData, { recursive: true, force: true });
  });
  return { fake, host: connected.host };
}
async function connected(keepAwake = (): boolean => true): Promise<{ work: AtWork; fake: FakeHost }> {
  const work = atWork({ workspace: "/work", keepAwake, say: (words) => void said.push(words) });
  const { fake, host } = await pomade();
  work.connected(host);
  return { work, fake };
}

it("names who is in mid-turn, each where it works, and holds the Mac until nobody works", async () => {
  const { work, fake } = await connected();
  work.heard(() => QUIZ, { turns: [{ lane: "firstmate" }, crewmate], background: false });
  work.heard(() => SHOP, { turns: [{ lane: "t-2", project: "/work/elsewhere" }], background: false });
  await vi.waitFor(() =>
    expect(fake.workingAgents).toEqual([
      { place: { group: "g-quiz" }, label: "Group Leader", labelMany: "Group Leaders" },
      { place: { project: "p-quizlab" }, label: "crewmate", labelMany: "crewmates" },
      { place: { group: "g-shop" }, label: "crewmate", labelMany: "crewmates" },
    ]),
  );
  await vi.waitFor(() => expect(fake.powerHold).toBe("The crew is working"));
  work.heard(() => QUIZ, IDLE);
  await vi.waitFor(() => expect(fake.workingAgents).toHaveLength(1));
  expect(fake.powerHold).not.toBeNull();
  work.heard(() => SHOP, undefined);
  await vi.waitFor(() => expect(fake.powerHold).toBeNull());
  expect(fake.workingAgents).toEqual([]);
});

it("keeps the Mac awake for a command that goes on between turns, with nobody in mid-turn", async () => {
  const { work, fake } = await connected();
  work.heard(() => QUIZ, { turns: [], background: true });
  await vi.waitFor(() => expect(fake.powerHold).not.toBeNull());
  expect(fake.workingAgents).toEqual([]);
});

it("tells each new connection again", async () => {
  const { work, fake } = await connected();
  work.heard(() => QUIZ, { turns: [crewmate], background: false });
  await vi.waitFor(() => expect(fake.powerHold).not.toBeNull());
  work.connected(undefined);
  const next = await pomade();
  work.connected(next.host);
  await vi.waitFor(() => expect(next.fake.powerHold).not.toBeNull());
  expect(next.fake.workingAgents).toHaveLength(1);
});

it("says a refusal once, and asks again when the work changes", async () => {
  const { work, fake } = await connected();
  fake.refusePowerHold(true);
  work.heard(() => QUIZ, { turns: [crewmate], background: false });
  await vi.waitFor(() => expect(said).toHaveLength(1));
  expect(said[0]).toContain("the Mac is not kept awake");
  work.heard(() => QUIZ, { turns: [crewmate, { lane: "firstmate" }], background: false });
  await vi.waitFor(() => expect(fake.workingAgents).toHaveLength(2));
  fake.refusePowerHold(false);
  work.heard(() => QUIZ, { turns: [{ lane: "firstmate" }], background: false });
  await vi.waitFor(() => expect(fake.powerHold).not.toBeNull());
  expect(said).toHaveLength(1);
});

it("lets the Mac go at once when the Owner turns that off, and holds it at once when they turn it on", async () => {
  let keep = true;
  const { work, fake } = await connected(() => keep);
  work.heard(() => QUIZ, { turns: [crewmate], background: false });
  await vi.waitFor(() => expect(fake.powerHold).toBe("The crew is working"));
  keep = false;
  work.awakeTurned();
  await vi.waitFor(() => expect(fake.powerHold).toBeNull());
  work.heard(() => SHOP, { turns: [crewmate], background: true });
  await vi.waitFor(() => expect(fake.workingAgents).toHaveLength(2));
  expect(fake.powerHold).toBeNull();
  keep = true;
  work.awakeTurned();
  await vi.waitFor(() => expect(fake.powerHold).toBe("The crew is working"));
  work.heard(() => QUIZ, IDLE);
  work.heard(() => SHOP, IDLE);
  await vi.waitFor(() => expect(fake.powerHold).toBeNull());
});

it("counts the crewmates in mid-turn, and no Group Leader", async () => {
  const { work } = await connected();
  work.heard(() => QUIZ, { turns: [crewmate, { lane: "firstmate" }], background: false });
  work.heard(() => SHOP, { turns: [crewmate], background: true });
  expect(work.crewmates()).toBe(2);
  work.heard(() => SHOP, undefined);
  expect(work.crewmates()).toBe(1);
});
