import { HostError } from "pomade-kit/sdk";
import { expect, it, vi } from "vitest";

import { testPomade } from "../cards.fixture.ts";
import type { AskedOwner, OnRow } from "./lines.ts";
import { firstMateRow } from "./row.ts";

const PRICE: AskedOwner = { id: "r-1", asks: "group", words: "Fix the price" };
const IDEA: AskedOwner = { id: "m-1", asks: "kind", words: "The door could be blue" };

async function world({ old = false } = {}) {
  const { fake, host } = await testPomade();
  const at: OnRow = { questions: [], number: 0 };
  const say = vi.fn();
  const make = () => firstMateRow({ host: () => host, now: () => at, say });
  if (old) for (const call of ["get", "setCount"] as const) vi.spyOn(host.workspaceRow, call).mockRejectedValue(new HostError("unknown-method", "no such method"));
  const setCount = vi.spyOn(host.workspaceRow, "setCount");
  const row = make();
  const start = async (each = row): Promise<void> => {
    await each.connected(host);
    each.ready("run-1");
    await each.settled();
  };
  const told = async (questions: AskedOwner[]): Promise<void> => {
    [at.questions, at.number] = [questions, questions.length];
    row.follow();
    await row.settled();
  };
  const hide = async (hidden: boolean): Promise<void> => {
    fake.hideWorkspaceRow(hidden);
    await vi.waitFor(() => row.settled());
    await new Promise((resolve) => setTimeout(resolve, 5));
    await row.settled();
  };
  return { fake, host, at, say, setCount, row, make, start, told, hide, keys: () => fake.notices.map(({ key }) => key) };
}

it("has its number set, once for each that is another, and again on each connection", async () => {
  const { fake, row, host, setCount, start, told, keys } = await world();
  await start();
  await told([PRICE, IDEA]);
  expect(fake.workspaceRowCount).toBe(2);
  setCount.mockClear();
  row.follow();
  await row.settled();
  expect(setCount).not.toHaveBeenCalled();
  await row.connected(host);
  await row.settled();
  expect(setCount).toHaveBeenCalledWith({ count: 2 });
  // The row says it, so no notice does.
  expect(keys()).toEqual([]);
  row.leave();
  await row.settled();
  expect(fake.workspaceRowCount).toBe(0);
});

it("hidden, has one notice for each question, which opens the screen and goes with its answer or once the row is shown", async () => {
  const { fake, row, start, told, hide, keys } = await world();
  await start();
  await told([PRICE]);
  await hide(true);
  expect(fake.notices).toEqual([{ title: "First Mate asks: which group is this for?", body: "Fix the price", key: "first-mate-asks-r-1", action: { kind: "openPage", page: { screen: { screen: "workspace" } } } }]);
  await told([IDEA, PRICE]);
  await told([IDEA, PRICE]);
  expect(keys()).toEqual(["first-mate-asks-r-1", "first-mate-asks-m-1"]);
  expect(fake.notices[1]?.title).toBe("First Mate asks: is this a request or a conversation?");
  await told([IDEA]);
  expect(keys()).toEqual(["first-mate-asks-m-1"]);
  await hide(false);
  expect(keys()).toEqual([]);
  await hide(true);
  expect(keys()).toEqual(["first-mate-asks-m-1"]);
  // A new run of Pomade begins without notices.
  fake.notices.length = 0;
  row.ready("run-2");
  await row.settled();
  expect(keys()).toEqual(["first-mate-asks-m-1"]);
});

// T-072: with the row hidden the card about an update would be found by nobody.
it("hidden, tells of an update of Crew by one notice, which goes once the card is closed", async () => {
  const { fake, at, row, start, told, hide, keys } = await world();
  await start();
  at.update = { to: "0.3.1", releases: [] };
  await told([]);
  expect(keys()).toEqual([]);
  await hide(true);
  await told([]);
  expect(fake.notices).toEqual([{ title: "Crew is updated to 0.3.1", body: "See what changed.", key: "crew-updated-0.3.1", action: { kind: "openPage", page: { screen: { screen: "workspace" } } } }]);
  at.update = undefined;
  row.follow();
  await row.settled();
  expect(keys()).toEqual([]);
});

it("takes back what a Crew before it left in the same run", async () => {
  const { fake, at, make, start, told, hide, keys } = await world();
  await start();
  await hide(true);
  await told([PRICE]);
  expect(keys()).toHaveLength(1);
  fake.hideWorkspaceRow(false);
  at.questions = [PRICE];
  const next = make();
  await start(next);
  expect(keys()).toEqual([]);
});

it("asks by notices where Pomade has no such row, and says nothing of that", async () => {
  const { start, told, keys, say, setCount } = await world({ old: true });
  await start();
  await told([PRICE]);
  expect(keys()).toEqual(["first-mate-asks-r-1"]);
  expect(setCount).toHaveBeenCalledTimes(0);
  expect(say).not.toHaveBeenCalled();
});
