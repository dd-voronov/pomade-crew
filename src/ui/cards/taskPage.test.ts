import { createFakeHost } from "pomade-kit/fake-host";
import { connect } from "pomade-kit/sdk";
import { expect, it, onTestFinished, vi } from "vitest";

import manifest from "../../../app/manifest.json" with { type: "json" };
import { browserKey } from "../../engine/browserKeys";
import { pageItem, pageLine, pressPage } from "./taskPage";

const PAGE = { groupId: "g1", task: "t1" };
const KEY = browserKey("g1", "t1");

async function world() {
  const fake = createFakeHost({ manifest, browsers: { signIns: ["quiz.example"] } });
  const client = async (surface: "backend" | "tab") => {
    const connected = await connect({ transport: fake.createTransport({ surface }) });
    if (connected.status !== "connected") throw new Error(connected.status);
    onTestFinished(() => connected.host.close());
    return connected.host;
  };
  const backend = await client("backend");
  const screen = await client("tab");
  await backend.browsers.run({ key: KEY, op: "navigate", input: { url: "https://quiz.example/" }, title: "Fix the quiz", saveTo: `${fake.workspaceRoot}/Apps/pomade-crew/t1` });
  const asked = await backend.browsers.request({ key: KEY, site: "quiz.example", reason: "The quiz needs your account", after: "check the score" });
  if (!asked.paused) throw new Error(asked.text);
  const fact = () => fake.browsers.facts[0];
  return { fake, screen, handle: asked.handle, fact, act: vi.fn(() => Promise.resolve()) };
}

it("says which page a crewmate has, who has it now and how it ended", async () => {
  const { fake, screen, handle, fact, act } = await world();
  const line = () => pageLine(fact() ?? expect.fail("no page"));
  expect(line()).toBe("quiz.example · waits for you");
  expect(await pressPage(screen, { page: PAGE, handle, button: "take", act })).toEqual({ done: "shown" });
  expect(line()).toBe("quiz.example · you have it");
  fake.browsers.returnControl(KEY);
  fake.browsers.stopPage(KEY);
  expect(line()).toBe("quiz.example · you stopped it");
  expect(act).not.toHaveBeenCalled();
  expect(pageItem(PAGE)).toEqual({ kind: "browser", key: KEY });
});

it("lets the kept sign-in be used, and the crewmate goes on", async () => {
  const { fake, screen, handle, act } = await world();
  expect(await pressPage(screen, { page: PAGE, handle, button: "signIn", act })).toEqual({ done: "shown" });
  expect(fake.browsers.wakes).toMatchObject([{ event: "returned", saved: true }]);
  expect(act).not.toHaveBeenCalled();
});

it("tells the engine when the card's browser is gone, for either button", async () => {
  const { fake, screen, handle, act } = await world();
  fake.browsers.stopPage(KEY);
  for (const button of ["take", "signIn"] as const) expect(await pressPage(screen, { page: PAGE, handle, button, act })).toEqual({ done: "told" });
  expect(act).toHaveBeenCalledTimes(2);
});
