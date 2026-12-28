// Crew's engines in a process of their own, which `inside.ts` ends and starts again over the same workspace: one group
// with a project that has git. The script around it asks and presses what the Owner would, by messages.

import { existsSync } from "node:fs";
import { join } from "node:path";

import { answerBy, type Answer, cardsOf, projectFolder, projects, readyCard, reposOf, running, startEngines, until, workspace } from "../roundtrip/place.ts";
import { changes, documentOf, LINE, shell, type Step } from "../roundtrip/script.ts";

const GROUP = "g-one";
const ROOT = "Projects/QuizLab";
if (!existsSync(join(workspace, ROOT))) projectFolder(ROOT);
projects.push({ id: "p-quiz", name: "QuizLab", root: ROOT, groupId: GROUP });

/** What the Owner asked for last, until a crewmate is on it. */
let wanted: { file: string; more: boolean } | undefined;
let steps: Step[] = [];
answerBy(({ body }): Answer => {
  const tools = (body.tools ?? []).map(({ name }) => name);
  const said = JSON.stringify(body.messages ?? "");
  const start = tools.find((name) => name.endsWith("spawn_crewmate"));
  if (start) {
    if (!wanted || !said.includes(wanted.file)) return { role: "first mate", say: "Noted." };
    const { file, more } = wanted;
    wanted = undefined;
    const left = shell(`echo edited >> README.md; echo untracked > more-${file}; git status --short`);
    steps = changes(file.replace(".md", ""), `echo '${LINE}' > ${file}`, more ? [left] : []);
    const quoted = '(?:\\\\*")?';
    const repo = new RegExp(`([0-9a-f]{8})${quoted},QuizLab`).exec(said)?.[1];
    const ask = [...said.matchAll(new RegExp(`([0-9a-f]{8})${quoted},\\\\"20`, "g"))].at(-1)?.[1];
    return { role: "first mate", call: { name: start, args: { title: `Write ${file}`, short_title: file, goal: `Write ${file}.`, user_words: `Write ${file}.`, repo_id: repo, documents: [], ...(ask ? { ask_id: ask } : {}), shape: { kind: "implement" } } } };
  }
  if (tools.includes("Bash")) return { role: "crewmate", ...(steps.shift() ?? { say: "Done." }) };
  return { role: "other", say: "implement" };
});

const engines = await startEngines([GROUP], (group) => ({ firstmate: () => ({ group_document: documentOf(group, "first") }), crewmate: () => documentOf(group, "first") }));
const engine = running.get(GROUP);
if (!engine) throw new Error("the engine did not start");
// Work filed before would be of no project.
if (!(await until("the engine has the project", 30, async () => (await reposOf(GROUP)).length === 1))) process.exit(1);

const answers: Record<string, (given: { file: string; more: boolean; button: string }) => Promise<unknown>> = {
  async want({ file, more }) {
    wanted = { file, more };
    await engine.ask("inf:converse", [`Write ${file}.`]);
  },
  async ready({ button }) {
    const found = await readyCard(engine, new RegExp(button, "i"));
    return found ? { task: found.card.taskId } : null;
  },
  async press({ button }) {
    const found = await readyCard(engine, new RegExp(button, "i"));
    if (!found) return false;
    await engine.ask("inf:cards:act", [found.card.id, found.action, "chrome"]);
    return true;
  },
  state: async () => ({ open: engine.facts().openTasks, cards: (await cardsOf(engine)).map((card) => JSON.stringify(card).slice(0, 2000)) }),
  async stop() {
    await engines.stop();
    setTimeout(() => process.exit(0), 100);
  },
};
process.on("message", ({ id, what, given }: { id: number; what: string; given: never }) => {
  answers[what]?.(given).then(
    (answer) => process.send?.({ id, answer: answer ?? null }),
    (error: unknown) => process.send?.({ id, error: String(error) }),
  );
});
process.send?.("ready");
