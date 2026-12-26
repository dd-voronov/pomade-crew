// What `killed.fixture.ts` runs in a process of its own: one operation of Crew's on a project, by its name.

import { registerHooks } from "node:module";

import type { JsonValue } from "pomade-kit/protocol";

import type { EngineBranch, EngineWork } from "../../engine/contract.ts";
import type { Group } from "../../groups/api.ts";

// The sources as they are: Node takes a JSON file only by name, and the ported texts name each other without an ending,
// some by the short name `vitest.config.ts` gives them.
const SHARED = new URL("../../process/ported/shared/", import.meta.url).href;
registerHooks({
  resolve: (name, context, next) => name.startsWith("@shared/") ? next(`${SHARED}${name.slice("@shared/".length)}.ts`, context) : next(/^\..*\/[^./]+$/.test(name) ? `${name}.ts` : name, context),
  load: (url, context, next) => next(url, url.endsWith(".json") ? { ...context, importAttributes: { type: "json" } } : context),
});
// The `git` in front finds whom to end here.
process.env.CREW_CUT_PID = String(process.pid);

const [operation = "", args = "{}"] = process.argv.slice(2);
type Given = { state: string; work: EngineWork; branchWork: EngineBranch; workspace: string; group: Group; params: JsonValue };
const given = JSON.parse(args) as Given;
const say = (words: string): void => console.log(words);

async function ofKept(method: string): Promise<unknown> {
  const { keptWorks } = await import("./keptWork.ts");
  const { gitOf } = await import("../git.ts");
  const { handlers } = keptWorks({ workspace: given.workspace, engineOf: () => ({ group: given.group, engine: { ask: () => Promise.resolve({ key: "QUIZ-3", title: "Add a timer" }) } }), git: gitOf() });
  return handlers[method]?.(given.params, { from: "pomade-crew" } as never);
}

const operations: Record<string, () => Promise<unknown>> = {
  land: async () => (await import("./landing.ts")).engineLanding({ state: given.state, say }).land(given.work),
  clear: async () => {
    const { engineClearing } = await import("./clearing.ts");
    const { gitOf } = await import("../git.ts");
    return engineClearing({ state: given.state, workspace: given.workspace, git: gitOf() }).clear(given.branchWork);
  },
  bringBack: () => ofKept("work.bringBack"),
  deleteKept: () => ofKept("work.deleteKept"),
};
console.log(JSON.stringify(await operations[operation]?.()));
