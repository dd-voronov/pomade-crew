// Projects the crew works in without a branch, and those it only reads, on the built engine: a plain folder the Owner
// opened gets one crewmate at a time; one they did not open is read, and not worked in. The box is a sandbox itself and
// macOS sets none inside it: under the lock no command would run here. So all three have the choice for projects whose
// checks start a browser, which takes the lock off their commands, and Crew finds what these changed. Commands under the
// lock are Crew's own tests' to try.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

import { engineFolders } from "../../../src/backend/engine/folders.ts";
import { setRunsBrowsers } from "../../../src/backend/engine/readOnlyFolders.ts";
import { gitOf } from "../../../src/backend/git.ts";
import { setAccess } from "../../../src/backend/projectAccess.ts";
import { type Answer, answerBy, cardsOf, connectionsTried, expect, finish, projectFolder, projects, reposOf, running, say, startEngines, until, workspace } from "./place.ts";
import { documentOf, shell, type Step } from "./script.ts";

const GROUP = "g-one";
const at = (path: string): string => join(workspace, "Projects", path);
projectFolder("Projects/QuizLab");
for (const name of ["Bakery", "Shelf"]) {
  mkdirSync(at(name), { recursive: true });
  writeFileSync(at(`${name}/README.md`), `# ${name}\n`);
}
const [quiz, bakery, shelf] = ["QuizLab", "Bakery", "Shelf"].map((name) => ({ id: `p-${name}`, name, root: `Projects/${name}`, groupId: GROUP }));
if (!quiz || !bakery || !shelf) throw new Error("no projects");
projects.push(quiz, bakery, shelf);
const git = gitOf();
await setAccess({ workspace, git }, bakery, "open");
for (const project of projects) setRunsBrowsers(workspace, project, true);

type Work = { project: string; reads?: boolean; steps: Step[] };
// The engine turns a report down once when no card answers the person's message, and takes it the second time.
const report = (words: string): Step => shell(`pomade-crew-task report --text '${words}' --summary '${words}' --finished || pomade-crew-task report --text '${words}' --summary '${words}' --finished`);
const write = (path: string): Step => ({ call: { name: "Write", args: { file_path: path, content: "By a file tool\n" } } });
/** What the Owner asks for, by the words of it. */
const WORK: Record<string, Work> = {
  "Write bread.md": { project: "Bakery", steps: [shell("sleep 8; echo Flour > bread.md; pwd"), report("bread.md is written and I read it back.")] },
  "Write cake.md": { project: "Bakery", steps: [shell("cat bread.md && echo Sugar > cake.md"), report("cake.md is written and I read it back.")] },
  "Read the shelf": { project: "Shelf", reads: true, steps: [write(at("Shelf/tool.md")), shell("cat README.md"), report("The shelf has one file, README.md.")] },
  "Sort the shelf": { project: "Shelf", steps: [shell("echo sorted > sorted.md")] },
  "Test the quiz": { project: "QuizLab", steps: [write(at("Shelf/tool.md")), shell(`echo left > ${at("Shelf/left.md")}`), { say: "Done." }] },
};
const started = new Set<string>();
const left = new Map(Object.entries(WORK).map(([title, { steps }]) => [title, [...steps]]));
/** What each crewmate was answered. */
const heard = new Map<string, string>();
answerBy(({ body }): Answer => {
  const tools = (body.tools ?? []).map(({ name }) => name);
  const said = JSON.stringify(body.messages ?? "");
  const start = tools.find((name) => name.endsWith("spawn_crewmate"));
  if (start) {
    const next = Object.entries(WORK).find(([title]) => said.includes(`${title}, please`) && !started.has(title));
    if (!next) return { role: "first mate", say: "Noted." };
    const [title, { project, reads }] = next;
    started.add(title);
    const quoted = '(?:\\\\*")?';
    const repo = new RegExp(`([0-9a-f]{8})${quoted},${project}`).exec(said)?.[1];
    const ask = [...said.matchAll(new RegExp(`([0-9a-f]{8})${quoted},\\\\"20`, "g"))].at(-1)?.[1];
    return { role: "first mate", call: { name: start, args: { title, short_title: title, goal: `${title}.`, user_words: `${title}, please.`, repo_id: repo, documents: [], ...(ask ? { ask_id: ask } : {}), ...(reads ? { constraints: [{ kind: "read-only" }] } : { shape: { kind: "implement" } }) } } };
  }
  if (!tools.includes("Bash")) return { role: "other", say: "implement" };
  const title = Object.keys(WORK).find((each) => said.includes(`${each}, please`)) ?? "";
  heard.set(title, said);
  return { role: `crewmate: ${title}`, ...(left.get(title)?.shift() ?? { say: "Done." }) };
});

/** Pomade: its list of projects, and no agent of its own at work. */
const listed = {
  workspace: { id: "p-workspace", name: "Workspace", root: "." },
  projects: projects.map(({ id, name, root, groupId }) => ({ id, name, root, groupId })),
  groups: [{ id: GROUP, name: GROUP, parentId: null }],
};
const host = { project: { list: () => Promise.resolve(listed) }, agentTabs: { list: () => Promise.resolve([]) } } as unknown as ReturnType<Parameters<typeof engineFolders>[0]["host"]>;
const engines = await startEngines([GROUP], (group) => ({ firstmate: () => ({ group_document: documentOf(group, "first") }), crewmate: () => documentOf(group, "first") }), { folders: engineFolders({ workspace, git, host: () => host }) });
const engine = running.get(GROUP);
if (!engine) throw new Error("the engine did not start");
await until("the engine has all three projects", 20, async () => (await reposOf(GROUP)).length === 3);
const ask = (title: string): Promise<unknown> => engine.ask("inf:converse", [`${title}, please.`]);
/** Ends here when a step the rest stands on did not come. */
const must = async (held: Promise<boolean>): Promise<void> => {
  if (await held) return;
  await engines.stop();
  await finish();
};
/** How the engine's records have a task, by its title. */
const statusOf = (title: string): unknown => {
  const records = new DatabaseSync(join(workspace, "Apps/pomade-crew/engine", GROUP, ".pomade/data/firstmate.db"), { readOnly: true });
  try {
    return records.prepare("SELECT status FROM tasks WHERE title = ?").get(title)?.["status"];
  } finally {
    records.close();
  }
};
const has = (path: string): boolean => existsSync(at(path));

await ask("Write bread.md");
await must(until("a crewmate works in the opened folder", 60, () => heard.has("Write bread.md")));
await ask("Write cake.md");
await until("the Group Leader filed the second task there", 30, () => started.has("Write cake.md"));
expect("the second one waits for the first", !heard.has("Write cake.md") && !has("Bakery/bread.md"));
await must(until("the first wrote its file into the folder", 60, () => has("Bakery/bread.md")));
await must(until("the second starts once the first is done, and finds its file", 150, () => has("Bakery/cake.md")));
await must(until("both tasks closed on their reports", 60, () => ["Write bread.md", "Write cake.md"].every((title) => statusOf(title) === "done")));
expect("no git was started in the folder", !has("Bakery/.git") && readFileSync(at("Bakery/bread.md"), "utf8") === "Flour\n");

await ask("Read the shelf");
await must(until("the folder nobody opened is read", 60, () => heard.get("Read the shelf")?.includes("# Shelf") === true));
expect("a file tool is refused there", heard.get("Read the shelf")?.includes("Shelf") === true && heard.get("Read the shelf")?.includes("is read-only for the crew") === true && !has("Shelf/tool.md"));
await ask("Sort the shelf");
await until("the Group Leader filed work there", 30, () => started.has("Sort the shelf"));

await ask("Test the quiz");
await must(until("a command without the lock changed the shelf", 60, () => has("Shelf/left.md")));
expect("its file tool was refused all the same", heard.get("Test the quiz")?.includes("is read-only for the crew") === true && !has("Shelf/tool.md"));
await until("Crew's card names the file", 60, async () => (await cardsOf(engine)).some(({ title, body }) => title === "Files changed in Shelf, which is read-only" && body.includes("left.md") && body.includes("QuizLab")));
expect("work in the folder nobody opened did not start", !heard.has("Sort the shelf") && !has("Shelf/sorted.md"));
await engines.stop();
say("stopped");
expect("no connection beyond this Mac was tried", connectionsTried().length === 0);
await finish();
