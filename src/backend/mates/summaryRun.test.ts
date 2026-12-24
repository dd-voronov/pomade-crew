import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { expect, it } from "vitest";

import { beforeFold, forOwner, HOOK_TEXT_MAX } from "../../mates/foldTexts.ts";
import { MODEL_TABLE_KEY } from "../../tasks/models.ts";
import { tempFolder } from "../tasks.fixture.ts";
import { summaryModels, summaryRuns } from "./summaryRun.ts";

const LINES = [
  { type: "user", cwd: "", message: { role: "user", content: "Plan the shelf" } },
  { type: "assistant", message: { role: "assistant", model: "claude-opus-5-6", content: [] } },
  { type: "assistant", message: { role: "assistant", model: "<synthetic>", content: [] } },
  { type: "cost-state", totalCostUSD: 1.5 },
];
/** Runs the two hooks as Claude Code does, and notes how it was called and what the first gave it. */
const FOLDS = `
import { execSync } from "node:child_process";
const { hooks } = JSON.parse(args[args.indexOf("--settings") + 1]);
note.instructions = execSync(hooks.PreCompact[0].hooks[0].command, { encoding: "utf8" });
execSync(hooks.PostCompact[0].hooks[0].command, { input: JSON.stringify({ compact_summary: "<analysis>Hm.</analysis><summary>\\nThursdays.\\n</summary>" }) });
save(); console.log(JSON.stringify({ type: "result", result: "", total_cost_usd: 1.75 }));`;

/** A stand-in for \`claude\` that does \`what\`. */
function world(what: string, more: { runMs?: number; home?: boolean } = {}) {
  const root = tempFolder();
  const [bin, cwd, home] = [join(root, "bin"), join(root, "work"), join(root, "home")];
  const configDir = more.home ? join(home, ".claude") : join(root, "agent's");
  for (const folder of [bin, cwd, join(configDir, "projects/-work")]) mkdirSync(folder, { recursive: true });
  const noted = join(root, "noted.json");
  writeFileSync(join(bin, "main.mjs"), `import { writeFileSync } from "node:fs";\nconst args = process.argv.slice(2);\nconst note = { args, cwd: process.cwd(), env: process.env, pid: process.pid };\nconst save = () => writeFileSync(${JSON.stringify(noted)}, JSON.stringify(note));\n${what.trim().startsWith("import") ? what : `save();\n${what}`}\n`);
  writeFileSync(join(bin, "claude"), `#!/bin/sh\nELECTRON_RUN_AS_NODE=1 exec "${process.execPath}" "${join(bin, "main.mjs")}" "$@"\n`);
  chmodSync(join(bin, "claude"), 0o755);
  const transcript = join(configDir, "projects/-work/s-1.jsonl");
  writeFileSync(transcript, LINES.map((line) => JSON.stringify("cwd" in line ? { ...line, cwd } : line)).join("\n"));
  const folder = join(root, "run");
  const stop = new AbortController();
  const run = summaryRuns({ folder, models: summaryModels(() => ({ get: (key) => Promise.resolve(key === MODEL_TABLE_KEY ? { low: [{ model: "haiku", effort: "low" }] } : null) })), home, env: { PATH: `${bin}:/usr/bin:/bin`, POMADE_SOCKET: "x", CLAUDECODE: "1", ANTHROPIC_API_KEY: "key", CLAUDE_CONFIG_DIR: "/else", LANG: "en" }, ...(more.runMs === undefined ? {} : { runMs: more.runMs }) });
  return { cwd, configDir, folder, transcript, stop, run: () => run(transcript, stop.signal), noted: () => JSON.parse(readFileSync(noted, "utf8")) as { args: string[]; cwd: string; env: Record<string, string>; pid: number; instructions: string } };
}

it("folds a copy of the finished conversation that is not saved, with no tools, and has the summary and what it cost alone", async () => {
  const at = world(FOLDS);
  const before = readFileSync(at.transcript, "utf8");
  expect(await at.run()).toEqual({ ok: true, summary: { text: "Thursdays.", costUsd: 0.25 } });
  const { args, cwd, env, instructions } = at.noted();
  expect(args.slice(0, 9)).toEqual(["-p", "/compact", "--resume", "s-1", "--fork-session", "--no-session-persistence", "--tools", "", "--strict-mcp-config"]);
  expect(args.slice(-4)).toEqual(["--model", "haiku", "--effort", "low"]);
  expect(instructions).toBe(forOwner());
  expect(cwd).toBe(at.cwd);
  expect(env).toMatchObject({ CLAUDE_CONFIG_DIR: at.configDir, LANG: "en" });
  expect(Object.keys(env).filter((name) => /POMADE|CLAUDECODE|ANTHROPIC/.test(name))).toEqual([]);
  expect(readFileSync(at.transcript, "utf8")).toBe(before);
  expect(existsSync(at.folder)).toBe(false);
});

it("tells the cost without the dust of the subtraction", async () => {
  expect(await world(FOLDS.replace("1.75", "1.787078")).run()).toMatchObject({ summary: { costUsd: 0.287078 } });
});

it("asks for a short note in plain words, which no fold gets", () => {
  const words = forOwner();
  expect(words).not.toBe(beforeFold());
  for (const asked of ["at most ten short lines", 'Call the captain "you"', 'never "he" or "she"', "Write no ids", "What stayed open"]) expect(words).toContain(asked);
  // Claude Code gives a hook's longer text as a short preview.
  expect(words.length).toBeLessThan(HOOK_TEXT_MAX);
});

it.each(["Error during compaction: Conversation too long. The context limit was reached.", "There's an issue with the selected model (haiku). It may not exist or you may not have access to it."])("leaves it to the next level's model when this one can't: %s", async (said) => {
  const at = world(FOLDS.replace("note.instructions", `if (args.includes("haiku")) { console.log(JSON.stringify({ type: "result", result: ${JSON.stringify(said)}, total_cost_usd: 1.5 })); process.exit(1); }\nnote.instructions`));
  expect(await at.run()).toEqual({ ok: true, summary: { text: "Thursdays.", costUsd: 0.25 } });
  expect(at.noted().args.slice(-4)).toEqual(["--model", "opus", "--effort", "medium"]);
});

it("names no folder for the login of the person's own Claude Code", async () => {
  const at = world(FOLDS, { home: true });
  expect(await at.run()).toMatchObject({ ok: true });
  expect(at.noted().env.CLAUDE_CONFIG_DIR).toBeUndefined();
});

it.each([
  ["Error during compaction: Not logged in · Please run /login", true],
  ["Error during compaction: API Error: Request rejected (429)", true],
  ["You've hit your session limit · resets 9pm", true],
  ["Error during compaction: API Error: 400 no", false],
])("ends well with no summary: %s", async (result, later) => {
  const at = world(`console.log(JSON.stringify({ type: "result", result: ${JSON.stringify(result)}, total_cost_usd: 1.5 }));`);
  expect(await at.run()).toEqual({ ok: false, later, reason: `Claude Code said: ${result}` });
});

it.each(["Not enough messages to compact.", "Error during compaction: Conversation too long. The context limit was reached."])("says when no run ever gives a summary: %s", async (result) => {
  const at = world(`console.log(JSON.stringify({ type: "result", result: ${JSON.stringify(result)}, total_cost_usd: 1.5 }));`);
  expect(await at.run()).toEqual({ ok: false, later: false, never: true, reason: `Claude Code said: ${result}` });
});

it("is ended when it takes too long, and at a stop of Crew", async () => {
  const late = world("setInterval(() => {}, 1000);", { runMs: 700 });
  expect(await late.run()).toMatchObject({ ok: false, later: false });
  const stopped = world("setInterval(() => {}, 1000);");
  const run = stopped.run();
  await expect.poll(() => stopped.noted().pid, { interval: 50 }).toBeGreaterThan(0).catch(() => {});
  stopped.stop.abort();
  expect(await run).toEqual({ ok: false, later: true, reason: "Crew stopped" });
  for (const { pid } of [late.noted(), stopped.noted()]) expect(() => process.kill(pid, 0)).toThrow();
});
