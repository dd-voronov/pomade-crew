// Two groups with a link between them, in the box: the Owner wants something in one group once a task of the other is
// done. The Group Leader plans it so, Crew stops and starts in between, and the merge in the one group starts the
// crewmate in the other. Meanwhile a third group works too, and never two crewmates at once: that is the limit set here.

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { Engine } from "../../../src/engine/contract.ts";
import { answerBy, connectionsTried, expect, finish, projectFolder, projects, readyCard, reposOf, running, say, startEngines, until, workspace } from "./place.ts";
import { asked, askedAfter, crewScript, documentOf } from "./script.ts";

const GROUPS = { "g-one": "QuizLab", "g-two": "Bakery", "g-three": "Garden" } as const;
const groups = Object.keys(GROUPS) as (keyof typeof GROUPS)[];
for (const group of groups) {
  const name = GROUPS[group];
  const git = projectFolder(`Projects/${name}`);
  git("remote", "add", "origin", join(workspace, `Projects/${name}/.git`));
  projects.push({ id: `p-${name}`, name, root: `Projects/${name}`, groupId: group });
}
mkdirSync(join(workspace, "Apps/pomade-crew"), { recursive: true });
writeFileSync(join(workspace, "Apps/pomade-crew/settings.json"), '{ "sessions": "own", "crewmates": 1 }\n');

const answerOf = crewScript(GROUPS);
/** Which group's crewmate asked its model, each time it was another one than before. */
const turns: string[] = [];
const told = new Set<string>();
answerBy((request) => {
  const answer = answerOf(request);
  const [group = "", ...role] = answer.role.split(" ");
  if (role.join(" ") === "crewmate" && turns.at(-1) !== group) turns.push(group);
  if (role.join(" ") === "first mate" && JSON.stringify(request.body).includes("is done, and task")) told.add(group);
  return answer;
});

const textsOf = (group: string) => ({ firstmate: () => ({ group_document: documentOf(group, "first") }), crewmate: () => documentOf(group, "first") });
const engineOf = (group: string): Engine => {
  const engine = running.get(group);
  if (!engine) throw new Error(`${group} does not run`);
  return engine;
};
type Task = { id: string; key: string; title: string };
const taskOf = async (group: string): Promise<Task | undefined> => ((await engineOf(group).ask("inf:tasks:board", [])) as { tasks: Task[] }).tasks.find(({ title }) => title.startsWith("Add a hello line"));
const inStep = async (): Promise<boolean> => (await Promise.all(groups.map(async (group) => (await reposOf(group)).length === 1))).every(Boolean);

const first = await startEngines(groups, textsOf);
await until("each engine has its group's project", 20, inStep);
await Promise.all((["g-one", "g-three"] as const).map((group) => engineOf(group).ask("inf:converse", [asked(GROUPS[group])])));
await until("both put up their merge cards", 120, async () => (await Promise.all((["g-one", "g-three"] as const).map((group) => readyCard(engineOf(group), /merge/i)))).every(Boolean));
expect(`one crewmate worked at a time: ${turns.join(", ")}`, turns.length === 2);

const key = (await taskOf("g-one"))?.key ?? "";
await engineOf("g-two").ask("inf:converse", [askedAfter(GROUPS["g-two"], `${key} of g-one`)]);
await until("the Group Leader of the other group planned its task", 25, async () => (await taskOf("g-two")) !== undefined);
await until(`it waits for ${key} of g-one, and says so`, 70, async () => JSON.stringify(await engineOf("g-two").ask("inf:tasks:detail", [(await taskOf("g-two"))?.id])).includes(`waits for ${key} of g-one`));
expect("no crewmate began there", !turns.includes("g-two") && engineOf("g-two").task((await taskOf("g-two"))?.id ?? "")?.status === "open");

await first.stop();
running.clear();
say("Crew stopped, and starts again");
const second = await startEngines(groups, textsOf);
await until("each engine has its group's project again", 20, inStep);
expect("the task still waits", engineOf("g-two").task((await taskOf("g-two"))?.id ?? "")?.status === "open" && !turns.includes("g-two"));

const merge = await readyCard(engineOf("g-one"), /merge/i);
expect("the merge card is still up", merge !== undefined);
if (merge) await engineOf("g-one").ask("inf:cards:act", [merge.card.id, merge.action, "chrome"]);
say("the Owner pressed merge in g-one");
await until("its task is done", 40, () => engineOf("g-one").task(key)?.status === "done");
await until("the Group Leader that waited hears so", 60, () => told.has("g-two"));
await until("and its crewmate puts up its merge card", 120, async () => (await readyCard(engineOf("g-two"), /merge/i)) !== undefined);
expect(`every crewmate worked in its turn: ${turns.join(", ")}`, turns.join() === "g-one,g-three,g-two" || turns.join() === "g-three,g-one,g-two");

await second.stop();
const tried = connectionsTried();
expect(`no connection beyond this Mac was tried${tried.length > 0 ? `: ${JSON.stringify(tried).slice(0, 600)}` : ""}`, tried.length === 0);
await finish();
