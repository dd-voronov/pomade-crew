import type { Core } from "@core/index";
import { SettleLocks } from "@core/orchestrator/settleLocks";
import { expect, it } from "vitest";
import { holdingNow } from "./holding";

it("names who works, whose command goes on and whose merge is landing, and not a merge that waits", async () => {
  const runtime = new Map([["turn", "running"]]);
  const host = {
    runtimeState: (id: string) => runtime.get(id),
    tasks: { delivery: { setPendingSettle: () => {} } },
    cards: { releaseMerged: () => {} },
  };
  const locks = new SettleLocks(host as never);
  const services = {
    tasks: {
      listActive: () => [
        { id: "turn", activity: "running" },
        { id: "opens", activity: "starting" },
        { id: "rests", activity: "idle" },
      ],
    },
    firstmate: { isBusy: () => true },
    jobs: {
      runningByOwner: () =>
        new Map([
          ["builds", 1],
          ["firstmate", 2],
        ]),
    },
    supervisor: { facts: { clientWorkTasks: () => ["builds", "serves"] }, settling: { locks } },
  };
  const now = () => holdingNow({ services } as unknown as Core);
  expect(now()).toEqual({
    turns: ["turn", "opens"],
    commands: ["builds", "serves"],
    merging: [],
    firstmate: true,
  });

  const lands = locks.claim("lands", "land");
  locks.claim("asks", "merge-pr").sent();
  locks.claim("drops", "discard");
  const waits = locks.claim("turn", "land");
  const ended = waits.waitForTurnEnd({} as never);
  expect(now().merging).toEqual(["lands", "asks"]);
  runtime.delete("turn");
  locks.turnEnded("turn");
  await ended;
  lands.release();
  expect(now().merging).toEqual(["asks", "turn"]);
});
