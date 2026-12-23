// What `killed.fixture.ts` runs in a process of its own: one operation of Crew's on a project, by its name.

import { registerHooks } from "node:module";

import type { JsonValue } from "pomade-kit/protocol";

import type { EngineWork } from "../../engine/contract.ts";
import type { Group } from "../../groups/api.ts";

// The sources as they are: Node takes a JSON file only by name, and the engine's texts name each other without an ending.
registerHooks({
  resolve: (name, context, next) => next(/^\.{1,2}\/.*\/?[^./]+$/.test(name) ? `${name}.ts` : name, context),
  load: (url, context, next) => next(url, url.endsWith(".json") ? { ...context, importAttributes: { type: "json" } } : context),
});
// The `git` in front finds whom to end here.
process.env.CREW_CUT_PID = String(process.pid);

const [operation = "", args = "{}"] = process.argv.slice(2);
type Given = { state: string; work: EngineWork; workspace: string; group: Group; params: JsonValue };
const given = JSON.parse(args) as Given;
const say = (words: string): void => console.log(words);

const operations: Record<string, () => Promise<unknown>> = {
  land: async () => (await import("./landing.ts")).engineLanding({ state: given.state, say }).land(given.work),
  bringBack: async () => {
    const { keptWorks } = await import("./keptWork.ts");
    const { gitOf } = await import("../git.ts");
    const { handlers } = keptWorks({ workspace: given.workspace, engineOf: () => ({ group: given.group, engine: { ask: () => Promise.resolve({ key: "QUIZ-3", title: "Add a timer" }) } }), git: gitOf() });
    return handlers["work.bringBack"]?.(given.params, { from: "pomade-crew" } as never);
  },
};
console.log(JSON.stringify(await operations[operation]?.()));
