import { spawn } from "node:child_process";
import { expect, it } from "vitest";
import { claudeClientSpawn } from "./claude/claudeClientProcess";
import { hostPrograms } from "./hostPrograms";
import { OwnCore } from "./ownCore";

const started = (...flags: string[]) =>
  claudeClientSpawn({})({
    command: process.execPath,
    args: ["-e", "", "--", ...flags],
    env: { PATH: process.env.PATH },
    signal: new AbortController().signal,
  }) as ReturnType<typeof spawn>;

it("tells the host of a Claude client from its start to its exit, each core its own", async () => {
  const own = new OwnCore();
  const heard: string[] = [];
  own.run(() =>
    hostPrograms.set({
      began: (pid, session) => heard.push(`began ${pid} ${session}`),
      ended: (pid) => heard.push(`ended ${pid}`),
    }),
  );
  const child = own.run(() => started());
  const other = new OwnCore().run(() => started());
  await Promise.all([child, other].map((each) => new Promise((resolve) => each.once("exit", resolve))));
  expect(heard).toEqual([`began ${child.pid} undefined`, `ended ${child.pid}`]);
});

it("names the session of a client that has one, new or gone on with", async () => {
  const own = new OwnCore();
  const heard: (string | undefined)[] = [];
  own.run(() =>
    hostPrograms.set({ began: (_, session) => heard.push(session), ended: () => {} }),
  );
  const children = own.run(() => [started("--session-id", "s-new"), started("--resume=s-old")]);
  await Promise.all(children.map((each) => new Promise((resolve) => each.once("exit", resolve))));
  expect(heard).toEqual(["s-new", "s-old"]);
});
