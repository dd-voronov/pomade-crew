import { expect, it } from "vitest";
import { startHomeAwake } from "./homeAwake";
import type { AwakePort } from "./stayAwake";

const PORT: AwakePort = {
  can: () => true,
  start: () => true,
  stop: () => {},
  power: () => "plugged",
  onPower: () => () => {},
};

/** How many requests go out when a crewmate starts to work, with standing directions there to read. */
async function asked(host: { awake?: AwakePort }): Promise<number> {
  let requests = 0;
  let working: null[] = [];
  let written = () => {};
  const awake = startHomeAwake({
    host,
    tasks: {
      workingDevices: () => working,
      onChange: (listener) => {
        written = listener;
        return () => {};
      },
    },
    jobs: { runningByOwner: () => new Map() },
    crew: { clientWorkDevices: () => [] },
    models: {
      allowsUse: () => true,
      decide: async () => {
        requests += 1;
        return {};
      },
    },
    directions: { every: () => ["Let the laptop sleep at night.", "Ask before you merge."] },
    work: { inReach: () => false, ask: async () => undefined, version: () => undefined } as never,
    nameOf: () => "this computer",
    changed: () => {},
  });
  working = [null];
  written();
  await new Promise((done) => setTimeout(done, 20));
  awake.stop();
  return requests;
}

it("asks no model whether to stay awake where the host itself sees to that", async () => {
  expect(await asked({})).toBe(0);
  expect(await asked({ awake: PORT })).toBe(1);
});
