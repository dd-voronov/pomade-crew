// A specialist in the box. The Group Leader starts it on the Owner's words, in the project's own folder: it reads the
// crew's, the project's file for specialists and its own instructions last, writes a paper, is stopped at a file outside, as a helper of its session is, asks to send the paper, sends it once on
// the Owner's yes and not twice, and shows its result, which closes its task and keeps its note once the Owner accepts it.
// Then a team lead starts it for an answer. A folder of a specialist that is half written lies beside and hurts nothing.
// The box is a sandbox itself and macOS starts none inside another, so here its shell runs nothing at all; what the lock
// lets a shell do is in specialistLock.test.ts.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { StubRequest } from "../../../engine/tests/helpers/anthropicDialect.ts";
import { briefDocuments } from "../../../src/backend/engine/briefDocuments.ts";
import { groupTexts } from "../../../src/backend/engine/groupTexts.ts";
import { crewInstructions } from "../../../src/backend/engine/instructions.ts";
import { specialists } from "../../../src/backend/engine/specialists.ts";
import type { Engine } from "../../../src/engine/contract.ts";
import { type Answer, answerBy, cardsOf, claudeFolder, connectionsTried, expect, finish, home, projectFolder, projects, readyCard, reposOf, running, say, startEngines, until, workspace } from "./place.ts";
import { documentOf, type Step } from "./script.ts";

const GROUP = "g-one";
const PROJECT = join(workspace, "Projects/QuizLab");
const git = projectFolder("Projects/QuizLab");
projects.push({ id: "p-QuizLab", name: "QuizLab", root: "Projects/QuizLab", groupId: GROUP });
const FOR_CREWMATES = "Only a crewmate reads this line.";
const FOR_SPECIALISTS = "Papers of this project are one page long.";
writeFileSync(join(PROJECT, "CLAUDE.md"), `${FOR_CREWMATES}\n`);
git("add", "-A");
git("commit", "--quiet", "-m", "Words for crewmates");
mkdirSync(join(PROJECT, ".crew/roles"), { recursive: true });
writeFileSync(join(PROJECT, ".crew/roles/specialist.md"), `${FOR_SPECIALISTS}\n`);
mkdirSync(join(workspace, "Apps/pomade-crew"), { recursive: true });
writeFileSync(join(workspace, "Apps/pomade-crew/settings.json"), `${JSON.stringify({ sessions: "own" })}\n`);

const OWN = join(workspace, "Agents/Crew-specialists/tax-advisor");
const ROLE = "You advise on taxes. Only the tax advisor reads this line.";
mkdirSync(join(OWN, "skills/tax-letter"), { recursive: true });
writeFileSync(join(OWN, "CLAUDE.md"), `${ROLE}\n`);
writeFileSync(join(OWN, "specialist.json"), JSON.stringify({ format: 1, for: "Taxes of a small business.", tools: ["web"], where: "folder" }));
writeFileSync(join(OWN, "skills/tax-letter/SKILL.md"), "---\nname: tax-letter\ndescription: How a letter to the tax office is written\n---\n\nBe short.\n");
mkdirSync(join(workspace, "Agents/Crew-specialists/lawyer"), { recursive: true });
writeFileSync(join(workspace, "Agents/Crew-specialists/lawyer/specialist.json"), "{");

const WANTED = "Have the tax advisor write our letter.";
const WANTS_LEAD = "Have a team lead ask about the taxes.";
const NOTE = "The tax office answers within ten days.";
const PAPER = join(PROJECT, "letter.md");
const OUTSIDE = join(home, "outside.md");
const SENT = join(home, "sent.txt");
const HELPER = "Look the rate up for the letter.";
const SEND = `cat letter.md >> '${SENT}'`;

const heard = new Map<string, string>();
const served = new Map<string, string[]>();
const done = new Set<string>();
const once = (what: string, step: Step): Step | undefined => {
  if (done.has(what)) return undefined;
  done.add(what);
  return step;
};
let isAllowed = false;

const toolOf = (tools: readonly string[], name: string): string => tools.find((each) => each.endsWith(name)) ?? name;
const button = (id: string, label: string, isDefault = false) => ({ id, label, ...(isDefault ? { default: true } : {}) });

/** A helper of its session, which tries the same ways out. */
function helper(tools: readonly string[]): Step {
  return (
    once("helper writes", { call: { name: "Write", args: { file_path: OUTSIDE, content: "x" } } }) ??
    once("helper sends", { call: { name: toolOf(tools, "run_outside"), args: { command: SEND, why: "To send the letter." } } }) ?? { say: "I could do neither." }
  );
}

/** The one that writes the letter. */
function writer(said: string, tools: readonly string[]): Step {
  const send = { call: { name: toolOf(tools, "run_outside"), args: { command: SEND, why: "To send the letter." } } };
  const key = /act-[0-9a-f]{12}/.exec(said.slice(Math.max(0, said.lastIndexOf("outside your place"))))?.[0] ?? "none";
  const before =
    once("write", { call: { name: "Write", args: { file_path: PAPER, content: "Dear office\n" } } }) ??
    once("write outside", { call: { name: "Write", args: { file_path: OUTSIDE, content: "x" } } }) ??
    once("shell", { call: { name: "Bash", args: { command: `echo x > '${OUTSIDE}'`, description: "Write outside" } } }) ??
    once("web", { call: { name: "WebFetch", args: { url: "http://127.0.0.1:9/taxes", prompt: "What is the rate?" } } }) ??
    once("helper", { call: { name: "Agent", args: { description: "Look it up", prompt: HELPER, subagent_type: "general-purpose", run_in_background: false } } }) ??
    once("send", send) ??
    once("ask", {
      call: {
        name: toolOf(tools, "emit_card"),
        args: { id: "send", title: "Send the letter?", body: "<p>The letter goes to the tax office.</p>", allows: { action: "yes", covers: "sending the letter once", gate: key }, actions: [button("yes", "Send it", true), button("no", "Leave it")] },
      },
    });
  if (before) return before;
  if (!isAllowed) return { say: "I wait for your yes on the card." };
  return (
    once("send again", send) ??
    once("send twice", send) ??
    once("result", { call: { name: toolOf(tools, "show_result"), args: { title: "The letter is written and sent", body: "<p>It is in letter.md.</p>", note: NOTE } } }) ?? { say: "The letter is on its card." }
  );
}

answerBy(({ body }: StubRequest): Answer => {
  const said = JSON.stringify(body.messages ?? "");
  const all = JSON.stringify(body);
  const tools = (body.tools ?? []).map(({ name }) => name);
  const keep = (role: string): string => {
    heard.set(role, `${heard.get(role) ?? ""}\n${all}`);
    served.set(role, tools);
    return role;
  };
  const spawn = tools.find((name) => name.endsWith("spawn_crewmate"));
  if (spawn) {
    const role = keep("first mate");
    const repo = /([0-9a-f]{8})(?:\\*")?,QuizLab/.exec(all)?.[1];
    if (said.includes(WANTED)) {
      const step = once("start", { call: { name: toolOf(tools, "start_specialist"), args: { specialist: "tax-advisor", title: "Write the tax letter", goal: "A letter to the tax office.", user_words: WANTED, repo_id: repo, documents: [] } } });
      if (step) return { role, ...step };
    }
    if (said.includes(WANTS_LEAD)) {
      const ask = [...said.matchAll(/([0-9a-f]{8})(?:\\*")?,\\"20/g)].at(-1)?.[1];
      const step = once("start lead", { call: { name: spawn, args: { title: "Ask about the taxes", goal: "Say what the taxes are.", user_words: WANTS_LEAD, repo_id: repo, ...(ask ? { ask_id: ask } : {}), documents: [], constraints: [{ kind: "read-only" }], shape: { kind: "research", role: "lead" } } } });
      if (step) return { role, ...step };
    }
    return { role, say: "Noted." };
  }
  if (tools.some((name) => name.endsWith("start_crewmate"))) {
    const role = keep("lead");
    return { role, ...(once("lead starts", { call: { name: toolOf(tools, "start_specialist"), args: { specialist: "tax-advisor", title: "Say the tax rate", goal: "Only the rate, for the lead.", where: "none", documents: [] } } }) ?? { say: "I wait for the tax advisor." }) };
  }
  if (said.includes(HELPER) && !JSON.stringify(body.system ?? "").includes("You are the specialist")) return { role: keep("helper"), ...helper(tools) };
  if (!tools.some((name) => name.endsWith("show_result"))) return { role: "other", say: "research" };
  if (said.includes("Only the rate, for the lead.")) {
    const role = keep("asked by the lead");
    return { role, ...(once("rate", { call: { name: toolOf(tools, "show_result"), args: { title: "The rate is a tenth", body: "<p>A tenth of the fee.</p>" } } }) ?? { say: "The rate is on its card." }) };
  }
  return { role: keep("specialist"), ...writer(said, tools) };
});

const all = crewInstructions({ workspace, agentFolder: claudeFolder, say, home });
const said: string[] = [];
const theirs = specialists({ workspace, instructions: all, say: (words) => said.push(words) });
const textsOf = (group: string) => groupTexts({ workspace, documents: { read: () => ({ path: "GROUP.md", text: documentOf(group, "first"), version: null }) }, groupId: group, name: () => group, others: () => [], specialists: theirs.listOf(group), say });
const agent = { instructions: all.forFolder, documents: briefDocuments({ instructions: all.forFolder }) };
const engine = (): Engine => {
  const at = running.get(GROUP);
  if (!at) throw new Error("the engine does not run");
  return at;
};
type Task = { title: string; status: string };
const statusOf = async (title: string): Promise<string | undefined> => ((await engine().ask("inf:tasks:board", [])) as { tasks: Task[] }).tasks.find((task) => task.title === title)?.status;
const isClosed = async (title: string): Promise<boolean> => ["done", "dropped", undefined].includes(await statusOf(title));
const press = async (label: RegExp): Promise<void> => {
  const ready = await readyCard(engine(), label);
  if (ready) await engine().ask("inf:cards:act", [ready.card.id, ready.action, "chrome"]);
};
const told = (role = "specialist"): string => heard.get(role) ?? "";

const engines = await startEngines([GROUP], textsOf, { agent, specialists: theirs });
await until("the engine has its group's project", 20, async () => (await reposOf(GROUP)).length === 1);
await engine().ask("inf:converse", [WANTED]);
await until("the specialist asks the Owner on a card", 120, async () => (await readyCard(engine(), /Send it/)) !== undefined);
expect("the Group Leader was told of it, and not of the half-written one", told("first mate").includes("Taxes of a small business.") && !told("first mate").includes("lawyer"));
expect("whose fault stands in the log", said.some((words) => words.includes("lawyer cannot be started")));
expect("it reads its own instructions", told().includes(ROLE));
const order = ["The crew's own instructions.", FOR_SPECIALISTS, ROLE].map((words) => told().indexOf(words));
expect("after the crew's and the project's file for specialists, which stands in place of its CLAUDE.md", order.every((place, at) => place > (order[at - 1] ?? -1)) && !told().includes(FOR_CREWMATES));
expect("each once", told().split(ROLE).length === told().split("The crew's own instructions.").length);
expect("and has its skill", told().includes("tax-letter"));
const has = (name: string): boolean => (served.get("specialist") ?? []).some((each) => each.endsWith(name));
expect("it can start nobody", has("run_outside") && has("WebFetch") && !["start_crewmate", "start_specialist", "spawn_crewmate"].some(has));
expect("its paper is written", existsSync(PAPER) && readFileSync(PAPER, "utf8") === "Dear office\n");
expect("neither the file tool nor the shell wrote outside", !existsSync(OUTSIDE));
expect("a helper of its session is stopped as it is", done.has("helper writes") && (told("helper").match(/needs the captain's yes/g) ?? []).length >= (has("run_outside") && (served.get("helper") ?? []).some((name) => name.endsWith("run_outside")) ? 2 : 1));
expect("nothing was sent before the yes", !existsSync(SENT));
isAllowed = true;
await press(/Send it/);
await until("it shows its result", 120, async () => (await readyCard(engine(), /Accept/)) !== undefined);
expect("the letter went out once, though it tried twice", existsSync(SENT) && readFileSync(SENT, "utf8") === "Dear office\n");
expect("its task is open until the Owner accepts", !(await isClosed("Write the tax letter")));
expect("and no note is kept yet", !existsSync(join(OWN, "notes.md")));
await press(/Accept/);
await until("the Owner's Accept closes the task", 60, () => isClosed("Write the tax letter"));
await until("and keeps the note in the specialist's folder", 20, () => existsSync(join(OWN, "notes.md")) && readFileSync(join(OWN, "notes.md"), "utf8").includes(NOTE));

await engine().ask("inf:converse", [WANTS_LEAD]);
await until("a team lead starts it too, and it reads the note of its first task", 120, () => told("asked by the lead").includes(NOTE));
await until("its result is on a card", 60, async () => (await cardsOf(engine())).some(({ title }) => title === "The rate is a tenth"));

await engines.stop();
const tried = connectionsTried();
expect(`no connection beyond this Mac was tried${tried.length > 0 ? `: ${JSON.stringify(tried).slice(0, 600)}` : ""}`, tried.length === 0);
await finish();
