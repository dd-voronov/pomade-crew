// What the stand-in for Anthropic's API answers: a first mate that starts one crewmate on the Owner's words, and a
// crewmate that commits a line, puts up its merge card and reports.

import type { StubRequest } from "../../../engine/tests/helpers/anthropicDialect.ts";

type Answer = { role: "first mate" | "crewmate" | "other"; say?: string; call?: { name: string; args: unknown } };

export const ASKED = "Add a line 'Hello from Crew' to QuizLab's README.";
export const LINE = "Hello from Crew";

const shell = (command: string) => ({ call: { name: "Bash", args: { command, description: "A step of the round trip" } } });
const command = (text: string) => ({ call: { name: "mcp__crew__app_command", args: { command: text } } });
const low = (why: string) => ({ level: "low", why });

const STORY = {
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

const CREWMATE = [
  shell(`printf '${LINE}\\n' >> README.md && git add -A && git commit -q -m 'Add a hello line to the README' && git log --oneline -2`),
  // The commits are known in the worktree alone, so the shell puts them into the story.
  shell(`sed "s/BASE/$(git rev-parse main)/; s/HEAD/$(git rev-parse HEAD)/" > story.json <<'STORY'\n${JSON.stringify(STORY)}\nSTORY`),
  command("pomade-crew-change merge-card --id hello-line --story @story.json"),
  shell("rm -f story.json; git status --short"),
  command(
    `pomade-crew-task report --text 'The README now has the line ${LINE}. I read the file after the commit and the merge card is up.' --summary 'The README has the hello line and its merge card is up.' --waiting-on-captain-reason 'The merge card' --waiting-on-captain-card-id hello-line`,
  ),
  { say: "Done." },
];

export function crewScript(): (request: StubRequest) => Answer {
  let started = false;
  let step = 0;
  return ({ body }) => {
    const tools = (body.tools ?? []).map(({ name }) => name);
    const said = JSON.stringify(body.messages ?? "");
    const start = tools.find((name) => name.endsWith("spawn_crewmate"));
    if (start) {
      if (started || !said.includes(LINE)) return { role: "first mate", say: "Noted." };
      started = true;
      const project = /([0-9a-f]{8}),QuizLab/.exec(said)?.[1];
      const ask = [...said.matchAll(/([0-9a-f]{8}),\\"20/g)].at(-1)?.[1];
      return {
        role: "first mate",
        call: {
          name: start,
          args: {
            title: "Add a hello line to the README",
            short_title: "Hello line",
            goal: `Add the line '${LINE}' to README.md.`,
            user_words: ASKED,
            repo_id: project,
            ...(ask ? { ask_id: ask } : {}),
            shape: { kind: "implement" },
          },
        },
      };
    }
    if (tools.includes("Bash")) return { role: "crewmate", ...(CREWMATE[step++] ?? { say: "Done." }) };
    return { role: "other", say: "implement" };
  };
}
