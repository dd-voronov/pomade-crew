import { spawn } from "node:child_process";
import { expect, it } from "vitest";
import { claudeClientSpawn } from "./claude/claudeClientProcess";
import { hostPrograms } from "./hostPrograms";
import { OwnCore } from "./ownCore";

const started = () =>
  claudeClientSpawn({})({
    command: process.execPath,
    args: ["-e", ""],
    env: { PATH: process.env.PATH },
    signal: new AbortController().signal,
  }) as ReturnType<typeof spawn>;

it("tells the host of a Claude client from its start to its exit, each core its own", async () => {
  const own = new OwnCore();
  const heard: string[] = [];
  own.run(() =>
    hostPrograms.set({
      began: (pid) => heard.push(`began ${pid}`),
      ended: (pid) => heard.push(`ended ${pid}`),
    }),
  );
  const child = own.run(started);
  const other = new OwnCore().run(started);
  await Promise.all([child, other].map((each) => new Promise((resolve) => each.once("exit", resolve))));
  expect(heard).toEqual([`began ${child.pid}`, `ended ${child.pid}`]);
});
