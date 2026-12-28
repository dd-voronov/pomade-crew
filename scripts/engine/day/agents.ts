// What the agents of the scripted day do. Each answer is made from the conversation it is asked in alone, as a model's is:
// a step is done when its result stands there, so an agent that was cut off goes on where its session says it was.

import type { StubRequest } from "../../../engine/tests/helpers/anthropicDialect.ts";

import type { Answer } from "../roundtrip/place.ts";
import type { Step } from "../roundtrip/script.ts";

/** A step of a crewmate's. With `when`, it comes only once that was said to it, and the turn ends until then. */
export type CrewStep = Step & { when?: RegExp };
export type Work = {
  title: string;
  /** At the head of the brief alone. */
  goal: string;
  project: string;
  /** What the Owner says; the Group Leader starts the work on these words. */
  words: string;
  /** Only answers a question. */
  reads?: true;
  /** `KEY of Group`, by the Owner's words, after which it may start. */
  after?: RegExp;
  steps: CrewStep[];
};

type Block = { type?: string; id?: string; name?: string; input?: Record<string, unknown>; tool_use_id?: string; content?: unknown };
export type Call = { name: string; input: Record<string, unknown>; result: string | undefined };
/** All text of a conversation but what the agent itself wrote. */
const textOf = (value: unknown): string => {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(textOf).join("\n");
  const { type, text, content } = (value ?? {}) as { type?: string; text?: string; content?: unknown };
  return type === "tool_use" ? "" : (text ?? textOf(content ?? ""));
};
/** The Owner's messages nothing came of yet, as the Group Leader's context lists them, the newest first: blocks, or the rows of a table. */
const openAsks = (told: string): string[] => [...told.matchAll(/([0-9a-f]{8})"?(?:\n\s*sent: "[^"]*"\n\s*state: "?|,"20[^"]*","?)open: in a turn/g)].map(([, id = ""]) => id);
/** The result Claude Code gives a call that a stop of the process cut. */
const CUT = /\[?Request interrupted|Tool (use|execution) was interrupted|tool use was rejected|\[Tool result missing/i;

function blocksOf(messages: StubRequest["body"]["messages"] = []): Block[] {
  return messages.flatMap(({ content }) => (Array.isArray(content) ? (content as Block[]) : [{ type: "text", content }]));
}
function callsOf(blocks: readonly Block[]): Call[] {
  const results = new Map(blocks.flatMap(({ type, tool_use_id, content }) => (type === "tool_result" && tool_use_id !== undefined ? [[tool_use_id, JSON.stringify(content ?? "")] as const] : [])));
  return blocks.flatMap(({ type, id = "", name = "", input = {} }) => {
    if (type !== "tool_use") return [];
    const result = results.get(id);
    return [{ name, input, result: result === undefined || CUT.test(result) ? undefined : result }];
  });
}

const REVIEWER = "You are reviewing, not building";
/** The version a review is asked for, as the brief and each later handoff name it; the last one counts. */
const ASSIGNED = /kind review, head ([0-9a-f]{40}) and revision (\w+)/g;

const verdict = (head: string, revision: string, finding: string | undefined) => ({
  text: finding ?? "I read the whole change. Nothing needs a fix.",
  summary: finding ?? "Nothing needs a fix.",
  validation: {
    kind: "review",
    head,
    revision: Number(revision),
    code: finding === undefined ? "clear" : "findings",
    findings: finding === undefined ? [] : [{ id: "f1", severity: "error", text: finding, action: "auto-fix" }],
    coverage: "complete",
    coverageReason: "Only a text file changed.",
    effects: [],
    omitted: [],
    verdict: "no-surface",
    reason: "No scenario was planned, and none is needed for a text.",
  },
});

/** What a Group Leader tells the crewmate whose work did not fit main. */
export const TAKE_MAIN_IN = "Your work and main changed the same lines. Take main in, mend it and show the merge card again.";

const CHOSEN = /Card "[^"]*": the user chose/;

/** `finding`: what a reviewer finds in the first version of a work it reads; the next is clear. */
export function dayScript(works: readonly Work[], finding: string): (request: StubRequest) => Answer {
  const groupLeader = (told: string, calls: readonly Call[], tools: readonly string[]): Answer => {
    const role = "first mate";
    const tool = (name: string): string => tools.find((each) => each.endsWith(name)) ?? name;
    for (const work of works) {
      if (!told.includes(work.words)) continue;
      // Its title is in the answer to the call, and in the list of tasks from then on.
      if (told.includes(work.title)) continue;
      const repo = new RegExp(`([0-9a-f]{8})"?,${work.project}`).exec(told)?.[1];
      const taken = new Set(calls.flatMap(({ input, result }) => (result === undefined ? [] : [input.ask_id])));
      const ask = openAsks(told).filter((id) => !taken.has(id)).at(-1);
      const tried = calls.map(({ input }) => input.title).lastIndexOf(work.title);
      // Cut off in the middle of the call, it can't know whether the task is there.
      if (tried >= 0 && !calls.slice(tried + 1).some(({ name, result }) => name.endsWith("open_work") && result !== undefined)) return { role, call: { name: tool("open_work"), args: {} } };
      // A call that is refused each time is a fault of this script, and no reason to go round for ever.
      if (calls.filter(({ input, result }) => input.title === work.title && result !== undefined).length > 2) continue;
      const { title, goal, words, reads } = work;
      const task = { title, short_title: title.split(" ").slice(0, 3).join(" "), goal, user_words: words, documents: [], ...(repo ? { repo_id: repo } : {}), ...(ask ? { ask_id: ask } : {}) };
      const after = work.after?.exec(told)?.[1];
      if (work.after) return { role, call: { name: tool("create_task"), args: { ...task, kind: "implement", start_policy: "when-ready", blocked_by: [after] } } };
      return { role, call: { name: tool("spawn_crewmate"), args: { ...task, ...(reads ? { constraints: [{ kind: "read-only" }] } : { shape: { kind: "implement" } }) } } };
    }
    const conflict = /chose land for task ([0-9a-f]{8}) [^\n]*hit a conflict/.exec(told)?.[1];
    if (conflict && !calls.some(({ name, result }) => name.endsWith("steer_crewmate") && result !== undefined)) return { role, call: { name: tool("steer_crewmate"), args: { task_id: conflict, message: TAKE_MAIN_IN, response_mode: "guidance-only" } } };
    return { role, say: "I have noted it." };
  };

  const reviewer = (said: string, calls: readonly Call[]): Answer => {
    const role = "reviewer";
    const [, head = "", revision = ""] = [...said.matchAll(ASSIGNED)].at(-1) ?? [];
    const given = calls.filter(({ input, result }) => result !== undefined && String(input.description).startsWith("verdict"));
    if (given.some(({ input }) => input.description === `verdict ${head} ${revision}`)) return { role, say: "Done." };
    const report = JSON.stringify(verdict(head, revision, given.length === 0 ? finding : undefined));
    return { role, call: { name: "Bash", args: { command: `cat > verdict.json <<'REPORT'\n${report}\nREPORT\npomade-crew-task report --input @verdict.json; rm -f verdict.json`, description: `verdict ${head} ${revision}` } } };
  };

  return ({ body }) => {
    const tools = (body.tools ?? []).map(({ name }) => name);
    const blocks = blocksOf(body.messages);
    const said = textOf(body.messages);
    const calls = callsOf(blocks);
    if (tools.some((name) => name.endsWith("spawn_crewmate"))) return groupLeader(said, calls, tools);
    if (!tools.includes("Bash")) return { role: "other", say: "implement" };
    if (said.includes(REVIEWER)) return reviewer(said, calls);
    const work = works.find(({ goal }) => said.includes(goal));
    const role = `crewmate: ${work?.title ?? "of no work of the day"}`;
    // A card is refused as long as the Owner's answer to the one before is still on its way; it goes up after that.
    const early = (result?: string): boolean => result?.includes("that answer has not reached you yet") ?? false;
    const done = new Set(calls.flatMap(({ input, result }) => (result === undefined || early(result) ? [] : [input.description])));
    if (early(calls.at(-1)?.result) && !CHOSEN.test(said)) return { role, say: "I wait for that answer." };
    // In a new conversation that goes on with a task whose card the Owner answered, what led to the card is done.
    const answered = said.includes("You are continuing your task, not starting it") && (CHOSEN.test(said) || /"rigor":\{"value":"reviewed","source":"task"/.test(said));
    const from = answered ? Math.max(0, work?.steps.findIndex(({ when }) => when) ?? 0) : 0;
    for (const [at, { when, ...step }] of (work?.steps ?? []).entries()) {
      if (at < from) continue;
      const name = `${work?.title} ${at + 1}`;
      if (step.call && done.has(name)) continue;
      if (when && !when.test(said)) break;
      if (!step.call) {
        // A turn that ends by words is over once somebody wrote to it again.
        const over = (body.messages ?? []).some(({ role: who, content }) => who === "assistant" && JSON.stringify(content).includes(step.say ?? "\0"));
        if (over) continue;
        return { role, ...step };
      }
      return { role, call: { name: step.call.name, args: { ...(step.call.args as object), description: name } } };
    }
    return { role, say: "I have nothing more to do here." };
  };
}
