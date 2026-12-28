// Runs the First Mate's prompt on the made-up messages of `messages.ts`, on this Mac's own Claude login, by hand:
//   node scripts/first-mate/measure.ts [--model haiku] [--effort low] [--unseen] [--only c1,s3] [--names-only] [--at-once 5] [--out <file>]
// It is in no suite: it costs a run or two of the model for each message. A wrong send is counted apart from a needless
// question, since it is the worse of the two. `--names-only` takes the sentences about the groups and projects away.

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";

import type { KnownGroup } from "../../src/backend/firstMate/knows.ts";
import type { SortedMessage } from "../../src/backend/firstMate/record.ts";
import { routerOf } from "../../src/backend/firstMate/router.ts";
import { modelRuns } from "../../src/backend/firstMate/runs.ts";
import { messages, type Sample, WORKSPACE } from "./messages.ts";

const { values } = parseArgs({ options: { model: { type: "string", default: "haiku" }, effort: { type: "string", default: "low" }, unseen: { type: "boolean", default: false }, only: { type: "string" }, "names-only": { type: "boolean", default: false }, "at-once": { type: "string", default: "5" }, out: { type: "string" } } });

type Verdict = "right" | "wrong-send" | "needless-question" | "kept" | "unasked" | "mismarked";
type Judged = { verdicts: { part: string; is: Verdict; went: string }[]; requests: number };

/**
 * `kept`: the First Mate took for itself what a group should have. `unasked`: the captain is asked about what is no request.
 * `mismarked`: a question for the First Mate is not marked as one or a greeting is, other documents are to be changed than
 * the captain said, or the question to the captain does not name what it has to.
 */
function judge({ parts, answers }: Sample, sorted: SortedMessage): Judged {
  const verdicts = parts.map((part): Judged["verdicts"][number] => {
    const holding = sorted.requests.filter(({ words }) => words.includes(part.of));
    const answering = sorted.answers.filter(({ added }) => added.includes(part.of)).map(({ to }) => to.id);
    const sent = [...holding.flatMap(({ goes }) => ("to" in goes ? [goes.to.id] : [])), ...answering];
    const asked = holding.flatMap(({ goes }) => ("asks" in goes ? [goes.asks.likely.join("|") || "nobody"] : []));
    const went = [...sent, ...asked.map((likely) => `ask ${likely}`), ...(sorted.toMe?.some((words) => words.includes(part.of)) ? ["me"] : [])].join(" + ");
    const is = ((): Verdict => {
      if (sent.some((id) => !("to" in part) || id !== part.to)) return "wrong-send";
      if ("to" in part) return sent.length > 0 ? "right" : asked.length > 0 ? "needless-question" : "kept";
      if ("ask" in part) {
        const { says } = part;
        if (asked.length === 0) return "kept";
        return says === undefined || holding.every(({ goes }) => "asks" in goes && goes.asks.why.includes(says)) ? "right" : "mismarked";
      }
      if (asked.length > 0) return "unasked";
      return (sorted.reply === undefined) === (part.me === "question") && (sorted.changes ?? []).join() === (part.changes ?? []).join() ? "right" : "mismarked";
    })();
    return { part: part.of, is, went };
  });
  const given = sorted.answers.map(({ request, to }) => `${request}→${to.id}`).join(" + ");
  const wanted = answers ? `${answers.question}→${answers.to}` : "";
  if (given !== wanted) verdicts.push({ part: "answer", is: given === "" ? "needless-question" : "wrong-send", went: given });
  // Words that no part speaks of, on their own way to a group, are of no use there.
  for (const { words, goes } of sorted.requests) if ("to" in goes && !parts.some(({ of }) => words.includes(of))) verdicts.push({ part: words, is: "wrong-send", went: goes.to.id });
  return { verdicts, requests: sorted.requests.length };
}

const folder = mkdtempSync(join(tmpdir(), "crew-measure-"));
const stop = new AbortController();
process.once("SIGINT", () => stop.abort());
const runs: { ms: number; costUsd: number; tokensIn: number; tokensOut: number }[] = [];
const ask = modelRuns({
  folder,
  configDir: join(homedir(), ".claude"),
  ended({ result }) {
    const usage = (result?.usage ?? {}) as Record<string, number | undefined>;
    runs.push({ ms: Number(result?.duration_ms ?? 0), costUsd: Number(result?.total_cost_usd ?? 0), tokensIn: (usage.input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0), tokensOut: usage.output_tokens ?? 0 });
  },
});
const router = routerOf({ ask, models: () => Promise.resolve([{ model: values.model, effort: values.effort }]) });

const nameless = ({ about: _, ...group }: KnownGroup): KnownGroup => ({ ...group, projects: group.projects.map(({ name }) => ({ name })) });
const knows = values["names-only"] ? { ...WORKSPACE, groups: WORKSPACE.groups.map(nameless) } : WORKSPACE;
const only = values.only?.split(",");
const samples = messages(values.unseen).filter(({ id }) => !only || only.includes(id));
const results: { sample: Sample; judged?: Judged; ms: number; sorted?: SortedMessage; why?: string }[] = [];
const waiting = [...samples];
await Promise.all(
  Array.from({ length: Math.min(5, Math.max(1, Number(values["at-once"]))) }, async () => {
    for (let sample = waiting.shift(); sample && !stop.signal.aborted; sample = waiting.shift()) {
      const from = Date.now();
      const end = await router.sort({ message: sample.text, knows, earlier: sample.earlier ?? [], questions: sample.questions ?? [] }, stop.signal);
      results.push(end.ok ? { sample, judged: judge(sample, end.sorted), ms: Date.now() - from, sorted: end.sorted } : { sample, ms: Date.now() - from, why: end.why });
    }
  }),
);
rmSync(folder, { recursive: true, force: true });

const count = (is: Verdict, of = results): number => of.flatMap(({ judged }) => judged?.verdicts ?? []).filter((each) => each.is === is).length;
const middle = (numbers: number[]): number => numbers.sort((a, b) => a - b)[Math.floor(numbers.length / 2)] ?? 0;
for (const { sample, judged, sorted, why } of results.sort((a, b) => samples.indexOf(a.sample) - samples.indexOf(b.sample))) {
  const bad = judged?.verdicts.filter(({ is }) => is !== "right") ?? [];
  const wanted = new Set(sample.parts.map((part) => ("to" in part ? part.to : "ask" in part ? "ask" : "me")).filter((where) => where !== "me")).size;
  const split = judged && judged.requests > wanted ? `  (${judged.requests} requests, ${wanted} expected)` : "";
  if (why !== undefined) console.log(`${sample.id}  NOT RUN: ${why}`);
  else if (bad.length > 0 || split !== "") console.log(`${sample.id}  ${bad.map(({ part, is, went }) => `${is}: "${part}" went to ${went || "nobody"}`).join("; ")}${split}\n      ${JSON.stringify(sorted?.requests.map(({ words, goes }) => [words, "to" in goes ? goes.to.id : goes.asks]))} ${JSON.stringify([sorted?.toMe, sorted?.reply, sorted?.changes])}`);
}
const parts = results.flatMap(({ judged }) => judged?.verdicts ?? []).length;
console.log(`\n${values.model} ${values.effort}, ${results.length} messages, ${parts} parts: ${count("right")} right, ${count("wrong-send")} wrong sends, ${count("needless-question")} needless questions, ${count("kept")} kept from a group, ${count("unasked")} asked for nothing, ${count("mismarked")} marked wrongly`);
console.log(`${runs.length} runs, ${runs.length - results.length} of them a second try; a message takes ${(middle(results.map(({ ms }) => ms)) / 1000).toFixed(1)} s (middle), ${(Math.max(...results.map(({ ms }) => ms)) / 1000).toFixed(1)} s (longest); a run reads ${middle(runs.map(({ tokensIn }) => tokensIn))} tokens and writes ${middle(runs.map(({ tokensOut }) => tokensOut))} (middle); all cost $${runs.reduce((sum, { costUsd }) => sum + costUsd, 0).toFixed(4)}`);
if (values.out) writeFileSync(values.out, JSON.stringify({ results, runs }, null, 2));
