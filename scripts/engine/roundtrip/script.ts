// What the stand-in for Anthropic's API answers: in each group, a Group Leader that starts one crewmate on the Owner's
// words, and a crewmate that commits a line, puts up its merge card and reports; a Group Leader that asks for a
// new project; and one that plans its work for the day a task of another group is done.

import type { StubRequest } from "../../../engine/tests/helpers/anthropicDialect.ts";

import type { Answer } from "./place.ts";

export const LINE = "Hello from Crew";
export const asked = (project: string): string => `Add a line '${LINE}' to ${project}'s README.`;
export const WANTS_PROJECT = "Start a project for our recipes.";
/** The Owner wants the line once a task of another group, `KEY of group`, is done. */
export const askedAfter = (project: string, other: string): string => `After ${other} is done, add a line '${LINE}' to ${project}'s README.`;
/** The group a request is of, by the document its agents were given. */
export const documentOf = (group: string, wording: string): string => `The ${wording} document of ${group}.`;

export type Step = Omit<Answer, "role">;
export const shell = (command: string, more: object = {}): Step => ({ call: { name: "Bash", args: { command, description: "A step of the round trip", ...more } } });
const low = (why: string) => ({ level: "low", why });

export const STORY = {
  title: "Add a hello line to the README",
  squash: { subject: "Add a hello line to the README", body: "The README greets readers." },
  base: "BASE",
  head: "HEAD",
  publishable: true,
  why: ["You asked for a hello line in the README."],
  whatChanged: [`The README now ends with ${LINE}.`],
  before: ["The README had only its title."],
  after: ["The README has its title and one hello line."],
  views: [],
  noPicture: "Only a line of text in a file changed.",
  checked: [{ check: "Read README.md at the commit", result: "The line is there once" }],
  verification: ["Read the file after the commit"],
  risk: {
    blast: low("One text file."),
    behavior: low("No code changed."),
    undo: low("One commit to revert."),
    evidence: low("The file was read back."),
    sensitivity: low("No data."),
    novelty: low("Plain text."),
    deps: low("None."),
  },
  requiredActions: [],
  unfinished: [],
};

/** A crewmate's change: `write` in its working copy, the commit, the merge card `id`, then `after`, and its report. `onto` is the branch its work goes into. */
export const changes = (id: string, write: string, after: Step[] = [], onto = "main"): Step[] => [
  shell(`${write} && git add -A && git commit -q -m '${STORY.title}' && git log --oneline -2`),
  // The commits are known in the worktree alone, so the shell puts them into the story.
  shell(`sed "s/BASE/$(git merge-base ${onto} HEAD)/; s/HEAD/$(git rev-parse HEAD)/" > story.json <<'STORY'\n${JSON.stringify(STORY)}\nSTORY`),
  shell(`pomade-crew-change merge-card --id ${id} --story @story.json`),
  shell("rm -f story.json; git status --short"),
  ...after,
  shell(
    `pomade-crew-task report --text 'The README now has the line ${LINE}. I read the file after the commit and the merge card is up.' --summary 'The README has the hello line and its merge card is up.' --waiting-on-captain-reason 'The merge card' --waiting-on-captain-card-id ${id}`,
  ),
  { say: "Done." },
];
const CREWMATE = changes("hello-line", `printf '${LINE}\\n' >> README.md`);

/** A crewmate that writes files with `word` in them for so many seconds, and commits as it goes. */
export const writes = (word: string, seconds: number): Step[] => [
  shell(`for i in $(seq 1 ${seconds}); do echo "${word} $i" >> "notes-$((i % 20)).md"; [ $((i % 10)) = 0 ] && git add -A && git commit -q -m "Notes $i"; sleep 1; done; git log --oneline | wc -l`, { timeout: (seconds + 60) * 1000 }),
  { say: "Done." },
];

/** Closes an id that reads as a number: the engine's lists write such a one in quotes. */
const QUOTED = '(?:\\\\*")?';

/** One group's agents. */
function groupScript(project: string, crewmate: Step[], documents: readonly string[]): (request: StubRequest) => Answer {
  let started = false;
  let isProposed = false;
  let step = 0;
  return ({ body }) => {
    const tools = (body.tools ?? []).map(({ name }) => name);
    const said = JSON.stringify(body.messages ?? "");
    const start = tools.find((name) => name.endsWith("spawn_crewmate"));
    if (start) {
      const role = "first mate";
      const change = tools.find((name) => name.endsWith("app_change"));
      if (change && !isProposed && said.includes(WANTS_PROJECT)) {
        isProposed = true;
        return { role, call: { name: change, args: { action: "project-setup", value: { kind: "adopt", path: "Projects/recipes", name: "Our recipes" }, evidence: WANTS_PROJECT } } };
      }
      if (started || !said.includes(LINE)) return { role, say: "Noted." };
      started = true;
      const after = /After (\S+ of [\w-]+) is done, add a line/.exec(said)?.[1];
      const repo = new RegExp(`([0-9a-f]{8})${QUOTED},${project}`).exec(said)?.[1];
      const ask = [...said.matchAll(new RegExp(`([0-9a-f-]{8,36})${QUOTED},\\\\"20`, "g"))].at(-1)?.[1];
      const task = {
        title: "Add a hello line to the README",
        short_title: "Hello line",
        goal: `Add the line '${LINE}' to README.md.`,
        user_words: after === undefined ? asked(project) : askedAfter(project, after),
        repo_id: repo,
        documents,
        ...(ask ? { ask_id: ask } : {}),
      };
      const plan = tools.find((name) => name.endsWith("create_task"));
      if (after !== undefined && plan) return { role, call: { name: plan, args: { ...task, kind: "implement", start_policy: "when-ready", blocked_by: [after] } } };
      return { role, call: { name: start, args: { ...task, shape: { kind: "implement" } } } };
    }
    if (tools.includes("Bash")) return { role: "crewmate", ...(crewmate[step++] ?? { say: "Done." }) };
    return { role: "other", say: "implement" };
  };
}

/** The agents of every group, whose one project each is named; `documents` are those its briefs name. */
export function crewScript(projectOf: Readonly<Record<string, string>>, crewmate = CREWMATE, documents: Readonly<Record<string, readonly string[]>> = {}): (request: StubRequest) => Answer {
  const scripts = new Map(Object.entries(projectOf).map(([group, project]) => [group, groupScript(project, crewmate, documents[group] ?? [])]));
  return (request) => {
    const said = JSON.stringify(request.body);
    const group = [...scripts.keys()].find((each) => said.includes(`document of ${each}.`));
    const script = group === undefined ? undefined : scripts.get(group);
    if (!script) return { role: "other", say: "implement" };
    const answer = script(request);
    return { ...answer, role: `${group} ${answer.role}` };
  };
}
