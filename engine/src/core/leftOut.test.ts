import { afterEach, describe, expect, it } from "vitest";
import { bundledRunbooks } from "../../tests/helpers/crewHarness";
import { firstmateTools } from "../../tests/helpers/firstmateTools";
import { nameLeftOut, offeredCommand, offeredNames, offeredTools } from "./leftOut";
import { OwnCore } from "./ownCore";
import { appReadList, runAppRead } from "./pi/appReads";

const names = (tools: readonly { name: string }[]) => tools.map(({ name }) => name);

describe("what the host leaves out", () => {
  afterEach(() => nameLeftOut(undefined));

  it("is nothing until it is named, and one core's own", () => {
    const own = new OwnCore();
    own.run(() => nameLeftOut({ tools: ["one"], commands: ["pomade-crew-load"] }));
    expect(offeredNames("tools", ["one", "two"])).toEqual(["one", "two"]);
    expect(offeredCommand("pomade-crew-load", 1)).toBe(1);
    expect(own.run(() => offeredNames("tools", ["one", "two"]))).toEqual(["two"]);
    expect(own.run(() => offeredCommand("pomade-crew-load", 1))).toBeUndefined();
  });

  it("takes a tool away whole, and a field from one that stays", () => {
    const tool = (name: string) => ({
      name,
      parameters: { type: "object", required: ["a"], properties: { a: {}, b: {} } },
    });
    const all = [tool("one"), tool("two")];
    expect(offeredTools(all)).toEqual(all);
    nameLeftOut({ tools: ["one"], fields: { two: ["b"] } });
    expect(offeredTools(all)).toEqual([
      { name: "two", parameters: { type: "object", required: ["a"], properties: { a: {} } } },
    ]);
  });

  it("reaches the first mate's tools, whose app_change lists no action left out", async () => {
    const all = await firstmateTools();
    nameLeftOut({ tools: ["use_integration"], actions: ["theme"] });
    const offered = await firstmateTools();
    expect(names(all).filter((name) => !names(offered).includes(name))).toEqual([
      "use_integration",
    ]);
    const actions = (tools: typeof all) =>
      JSON.stringify(tools.find(({ name }) => name === "app_change")?.parameters);
    expect(actions(all)).toContain('"theme"');
    expect(actions(offered)).not.toContain('"theme"');
  });

  it("neither lists nor runs a read, and has no such runbook", async () => {
    nameLeftOut({ reads: ["update.status"], runbooks: ["feedback"] });
    expect(appReadList()).not.toContain('"update.status"');
    const asked = runAppRead((() => Promise.reject(new Error("ran"))) as never, "update.status", {});
    expect(await asked).toMatch(/^No read "update\.status"/);
    const runbooks = bundledRunbooks();
    expect(runbooks.builtins().map(({ id }) => id)).not.toContain("feedback");
    expect(runbooks.isOn("feedback")).toBe(false);
  });
});
