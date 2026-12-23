import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { describe, expect, it } from "vitest";
import { scratchDir } from "../../tests/helpers/scratchDirs";
import { configureGitRoute, gitRouteEnv } from "./hostEnv";
import { capWithOverflow, initOverflowDir } from "./overflow";
import { OwnCore, OwnCoreValue } from "./ownCore";

describe("OwnCore: several cores in one process", () => {
  it("gives each core the value it set, across promises and timers", async () => {
    const value = new OwnCoreValue<string>();
    const read = (name: string) =>
      new OwnCore().run(async () => {
        value.set(name);
        await wait(5);
        const later = await new Promise((resolve) => setTimeout(() => resolve(value.get()), 5));
        return [value.get(), later];
      });
    expect(await Promise.all([read("a"), read("b")])).toEqual([
      ["a", "a"],
      ["b", "b"],
    ]);
    expect(value.get()).toBeUndefined();
  });

  it("is one value where no core of its own runs, which a core does not see", () => {
    const value = new OwnCoreValue<string>();
    value.set("process");
    expect(value.get()).toBe("process");
    expect(new OwnCore().run(() => value.get())).toBeUndefined();
  });

  it("keeps each core's git route and spill folder apart", async () => {
    const start = (name: string) => {
      const core = new OwnCore();
      const dir = join(scratchDir(`own-core-${name}-`), "overflow");
      mkdirSync(dir, { recursive: true });
      core.run(() => {
        initOverflowDir(dir);
        configureGitRoute({
          endpoint: `http://127.0.0.1/${name}`,
          helper: "/helper",
          hosts: () => ["example.com"],
          resetHosts: () => [],
          taskKey: () => "",
          fetchKey: () => `/key-${name}`,
          operationKey: () => ({ file: "", done: () => {} }),
        });
      });
      return { core, dir };
    };
    const one = start("one");
    const two = start("two");
    for (const [{ core, dir }, name] of [
      [one, "one"],
      [two, "two"],
    ] as const) {
      expect(JSON.stringify(core.run(() => gitRouteEnv()))).toContain(`127.0.0.1/${name}`);
      const said = core.run(() => capWithOverflow("x".repeat(200), "note", { limit: 100 }));
      expect(JSON.stringify(said)).toContain(dir);
    }
    expect(gitRouteEnv()).toEqual({});
  });
});
