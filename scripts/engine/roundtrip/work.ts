// Crewmates at work in a workspace that a development Pomade has open, for somebody to look at Pomade meanwhile: its
// search must find none of their files, its local history keep none, and its main process stay calm.

import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";

import { answerBy, expect, finish, projectFolder, projects, reposOf, running, say, startEngines, until, workspace } from "./place.ts";
import { asked, crewScript, documentOf, writes } from "./script.ts";

const SECONDS = 300;
const WORD = "quokkaberry";
const GROUPS = { "g-one": "QuizLab", "g-two": "Bakery", "g-three": "Garden" } as const;
const groups = Object.keys(GROUPS) as (keyof typeof GROUPS)[];

for (const group of groups) {
  const name = GROUPS[group];
  projectFolder(`Projects/${name}`);
  projects.push({ id: `p-${name}`, name, root: `Projects/${name}`, groupId: group });
}
answerBy(crewScript(GROUPS, writes(WORD, SECONDS)));
const engines = await startEngines(groups, (group) => ({ firstmate: () => ({ group_document: documentOf(group, "first") }), crewmate: () => documentOf(group, "first") }));
await until("each engine has its group's project", 20, async () => (await Promise.all(groups.map(reposOf))).every(({ length }) => length === 1));
await Promise.all(groups.map((group) => running.get(group)?.ask("inf:converse", [asked(GROUPS[group])])));

const copiesOf = (group: string): string[] => {
  const tasks = join(workspace, "Apps/pomade-crew/engine", group, ".pomade/worktrees/tasks");
  return existsSync(tasks) ? readdirSync(tasks).map((each) => join(tasks, each)) : [];
};
if (await until("a crewmate of each group writes in its working copy", 60, () => groups.every((group) => copiesOf(group).some((copy) => existsSync(join(copy, "notes-1.md")))))) {
  say(`for ${SECONDS / 60} minutes three files a second get a line with the word "${WORD}". In Pomade now:`);
  say(`   search for a file named notes-1.md, and the files for "${WORD}": no working copy may come up`);
  say("   (the word is in the sessions' own records, in Agents/Crew-agent/projects/)");
  say("   look at the processor time of its main process: it stays low");
  for (const group of groups) say(`   the copy of ${group}: ${copiesOf(group).join(", ")}`);
  await wait(SECONDS * 1000);
  say("they are done. Pomade's local history may hold nothing from Apps/pomade-crew/");
}
expect("the projects' own folders hold none of it", groups.every((group) => !existsSync(join(workspace, "Projects", GROUPS[group], "notes-1.md"))));
await engines.stop();
await finish();
