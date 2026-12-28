// The crew without the Owner's general instructions and with them again, in the box: all that Claude was sent for a new
// Group Leader and a new crewmate, by what each made-up file says; and standing directions made from a text the Owner hands
// a Group Leader, which a crewmate of another group is given.

import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import type { HostClient } from "pomade-kit/sdk";

import { crewAgent } from "../../../src/backend/engine/crewAgent.ts";
import { generalSetting } from "../../../src/backend/engine/fileSwitch.ts";
import { insideAnswer } from "../../../src/backend/engine/inside.ts";
import { GENERAL_INSTRUCTIONS } from "../../../src/engine/fileSwitch.ts";
import { answerBy, cardsOf, connectionsTried, expect, finish, home, projectFolder, projects, reposOf, running, say, startEngines, until, workspace } from "./place.ts";
import { asked, crewScript, documentOf } from "./script.ts";

const PROJECT_OF = { "g-one": "QuizLab", "g-two": "Bakery" } as const;
type GroupId = keyof typeof PROJECT_OF;
const GROUPS = Object.keys(PROJECT_OF) as GroupId[];

const put = (path: string, text: string): void => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
};
/** What a file says that the switch keeps out, and one that it never does. */
const COMMON = ["OUT-workspace", "OUT-imported"];
const OF_PROJECT = ["OUT-on-the-way", "OUT-beside", "OUT-linked", "OUT-home"];
const OUT = [...COMMON, ...OF_PROJECT];
const OWN = ["OWN-crew", "OWN-imported", "OWN-of-both"];
const PROJECTS_OWN = ["PROJECT-file", "PROJECT-imported"];

put(join(workspace, "CLAUDE.md"), "OUT-workspace\n@Knowledge/me.md\n@Knowledge/both.md\n");
put(join(workspace, "Knowledge/me.md"), "OUT-imported\n");
put(join(workspace, "Knowledge/both.md"), "OWN-of-both\n");
put(join(workspace, "Agents/Crew-agent/CLAUDE.md"), "OWN-crew\n@own.md\n@../../Knowledge/both.md\n");
put(join(workspace, "Agents/Crew-agent/own.md"), "OWN-imported\n");
put(join(workspace, "Projects/CLAUDE.md"), "OUT-on-the-way\n");
put(join(workspace, "Projects/shared.md"), "OUT-beside\n");
put(join(workspace, "elsewhere/linked.md"), "OUT-linked\n");
put(join(home, "of-home.md"), "OUT-home\n");
for (const groupId of GROUPS) {
  const name = PROJECT_OF[groupId];
  const root = `Projects/${name}`;
  const git = projectFolder(root);
  put(join(workspace, root, "CLAUDE.md"), `PROJECT-file\n@docs/inside.md\n@${join(workspace, "Projects/shared.md")}\n@linked.md\n@~/of-home.md\n`);
  put(join(workspace, root, "docs/inside.md"), "PROJECT-imported\n");
  symlinkSync(join(workspace, "elsewhere/linked.md"), join(workspace, root, "linked.md"));
  git("add", "-A");
  git("commit", "--quiet", "--amend", "--no-edit");
  projects.push({ id: `p-${name}`, name, root, groupId });
}

const HAND_OVER = "Make standing directions for the crew from this file.";
/** Longer than the preview a Group Leader would get of it, with the direction in its last line. */
const TEXT = `# How I work\n\n${"- I like long walks and short meetings.\n".repeat(250)}- Lead every report with its conclusion.\n`;
const DIRECTION = "Lead every report with its conclusion.";
const TITLE = "One direction from your text";
/** The id the engine gave the card. */
let card = "";

/** Each request to Claude, whole, by who asked. */
const sent: { role: string; body: string }[] = [];
const story = crewScript(PROJECT_OF);
let isPutUp = false;
let isPressed = false;
let isSaved = false;
answerBy((request) => {
  const body = JSON.stringify(request.body);
  const answer = story(request);
  sent.push({ role: answer.role, body });
  const tool = (name: string): string => (request.body.tools ?? []).map((each) => each.name).find((each) => each.endsWith(name)) ?? name;
  if (answer.role !== "g-one first mate" || answer.call) return answer;
  if (!isPutUp && body.includes(HAND_OVER)) {
    isPutUp = true;
    return { role: answer.role, call: { name: tool("emit_card"), args: { id: "directions-from-a-text", title: TITLE, body: `<p>For every group: ${DIRECTION}</p><p>Left out: what you like.</p>`, actions: [{ id: "save", label: "Save it", default: true }, { id: "leave", label: "Leave it" }] } } };
  }
  if (isPressed && !isSaved) {
    isSaved = true;
    return { role: answer.role, call: { name: tool("app_change"), args: { action: "direction", value: { op: "add", text: DIRECTION, scope: "everywhere", from: card }, evidence: "Chosen on the card" } } };
  }
  return answer;
});
const of = (role: string, since = 0): string[] => sent.slice(since).flatMap((each) => (each.role === role ? [each.body] : []));
const holds = (bodies: readonly string[], marks: readonly string[]): string[] => marks.filter((mark) => bodies.some((body) => body.includes(mark)));

const settings = join(workspace, "Apps/pomade-crew/settings.json");
put(settings, '{ "sessions": "own" }\n');
const general = generalSetting({ workspace, changed: () => undefined, say });
const turn = async (on: boolean): Promise<void> => {
  await general.handlers[GENERAL_INSTRUCTIONS.set]?.({ on });
  say(`the general instructions are ${on ? "on" : "off"}`);
};
const agent = crewAgent({ workspace, openLogin: () => Promise.reject(new Error("nobody signs in here")), host: () => undefined as HostClient | undefined, loginReplaced: () => undefined, general: general.isOn, say });

await turn(false);
const engines = await startEngines(
  GROUPS,
  (group) => {
    const document = [{ from: { kind: "group", path: join(workspace, "GROUP.md") }, text: documentOf(group, "first") }] as const;
    return agent.withInstructions({ firstmate: () => ({ group_document: document }), crewmate: () => document });
  },
  { agent: { instructions: agent.start.instructions } },
);
const engineOf = (group: GroupId) => {
  const engine = running.get(group);
  if (!engine) throw new Error(`no engine runs for ${group}`);
  return engine;
};
const [one, two] = [engineOf("g-one"), engineOf("g-two")];

await until("each engine has its group's project", 20, async () => (await Promise.all(GROUPS.map(reposOf))).every(({ length }) => length === 1));
await one.ask("inf:converse", [asked("QuizLab")]);
await until("off: a new Group Leader has started a new crewmate", 120, () => of("g-one crewmate").length > 1);
const [mate, crewmate] = [of("g-one first mate"), of("g-one crewmate")];
expect(`nothing sent for either holds a word of the files kept out: ${JSON.stringify(holds(sent.map(({ body }) => body), OUT))}`, holds(sent.map(({ body }) => body), OUT).length === 0);
expect("the Group Leader has the crew's own file with its imports, one the workspace's file imports too, and the group's document", holds(mate, [...OWN, documentOf("g-one", "first")]).length === OWN.length + 1);
expect("so has the crewmate, and its project's own file with the import from inside it", holds(crewmate, [...OWN, ...PROJECTS_OWN, documentOf("g-one", "first")]).length === OWN.length + PROJECTS_OWN.length + 1);
for (const [lane, names] of [["firstmate", ["CLAUDE.md", "Knowledge/me.md"]], [one.sessions.all().find((each) => each.lane !== "firstmate")?.lane ?? "", ["CLAUDE.md", "Knowledge/me.md", "Projects/CLAUDE.md", "Projects/shared.md", "linked.md", "of-home.md"]]] as const) {
  const found = await one.sessions.inside(lane);
  const answer = found && insideAnswer(found, { workspace, mate: lane === "firstmate", projects, project: null });
  const named = answer?.status === "ok" ? [...(answer.opening?.keptOut ?? []), ...answer.told.flatMap(({ keptOut }) => keptOut)].map(({ file }) => file.shown) : [];
  expect(`Inside of ${lane} names what is kept out: ${named.join(" | ")}`, names.every((name) => named.some((each) => each.endsWith(name))) && holds([JSON.stringify(answer)], OUT).length === 0);
}

let before = sent.length;
await one.ask("inf:converse", [{ text: HAND_OVER, files: [{ name: "how-i-work.md", text: TEXT }] }]);
await until("the Group Leader handed a text puts up its card", 60, async () => {
  card = (await cardsOf(one)).find(({ title }) => title === TITLE)?.id ?? "";
  return card !== "";
});
expect("it was given the text to its last line", of("g-one first mate", before).some((body) => body.includes("- Lead every report with its conclusion.\\n") && body.includes("the whole file stands above")));
expect("and told to propose before it saves", of("g-one first mate", before).some((body) => body.includes("asks for directions from it, save none yet")));
expect("no answer on a card has words yet", one.sessions.mate.answered() === undefined);
isPressed = true;
await one.ask("inf:cards:act", [card, "save", "chrome"]);
const list = join(workspace, "Apps/pomade-crew/DIRECTIONS.md");
const listed = (): string => {
  try {
    return readFileSync(list, "utf8");
  } catch {
    return "";
  }
};
await until("the direction the Owner chose is in the list for every group", 60, () => listed().includes(DIRECTION));
expect(`as approved: ${JSON.stringify(listed().split("\n").filter((line) => line.includes(DIRECTION)))}`, !/\bnew\b/i.test(listed().split("\n").find((line) => line.includes(DIRECTION)) ?? "new"));
await until("the Owner's answer has the Group Leader's last words in the turn it began", 60, () => {
  const { you, text } = one.sessions.mate.answered() ?? {};
  return you === "Save it" && text === "Noted.";
});

await turn(true);
before = sent.length;
await one.ask("inf:converse", ["Good morning."]);
await until("on again: the Group Leader that runs is given the workspace's file and its import with its next turn", 60, () => holds(of("g-one first mate", before), COMMON).length === COMMON.length);
await until("and once it replied to a message, the answer is not its last word any more", 60, () => one.sessions.mate.answered() === undefined);
await two.ask("inf:converse", [asked("Bakery")]);
await until("and a new crewmate all of them", 120, () => holds(of("g-two crewmate"), [...OUT, ...OWN, ...PROJECTS_OWN]).length === OUT.length + OWN.length + PROJECTS_OWN.length);
expect("the crewmate of the other group has the direction made from the text", of("g-two crewmate").some((body) => body.includes(DIRECTION)));

await turn(false);
before = sent.length;
expect("a Group Leader that has them was not told yet that they hold no more", !of("g-two first mate").some((body) => body.includes("hold no more")));
await two.ask("inf:converse", ["Good evening."]);
await until("off: it is told so with its next turn", 60, () => of("g-two first mate", before).some((body) => body.includes("Instructions of the workspace that you were given before hold no more.")));
expect(`the settings file keeps the rest: ${JSON.stringify(readFileSync(settings, "utf8"))}`, (JSON.parse(readFileSync(settings, "utf8")) as { sessions?: string }).sessions === "own");

agent.stop();
await engines.stop();
const tried = connectionsTried();
expect(`no connection beyond this Mac was tried${tried.length > 0 ? `: ${JSON.stringify(tried).slice(0, 600)}` : ""}`, tried.length === 0);
await finish();
