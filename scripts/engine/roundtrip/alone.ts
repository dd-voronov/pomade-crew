// An engine left to itself for eight days, in the box: its clocks go forward past every periodic check, and each
// connection it tried is listed. Then what Crew leaves out of the engine is looked at: it must hold nothing.

import { execFile } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as wait } from "node:timers/promises";
import { promisify } from "node:util";

import type { JsonValue } from "pomade-kit/protocol";

import { crewRunbooks } from "../../../src/backend/engine/runbooks.ts";
import { RUNBOOK_METHODS, type RunbookLists } from "../../../src/engine/runbooks.ts";
import { answerBy, built, connectionsTried, expect, finish, projectFolder, projects, reposOf, running, say, seen, startEngines, until, workspace } from "./place.ts";

const REMOTE = "https://github.com/nora/bakery.git";
const DAY = 24 * 60 * 60_000;
const jumpClock = (globalThis as unknown as { jumpClock: (ms: number, stepMs: number) => Promise<{ fired: Record<string, number>; waiting: { from: string; delay: number }[] }> }).jumpClock;

projectFolder("Projects/QuizLab");
// Where the project lives is a project's own matter; the engine may ask there, and nowhere else.
projectFolder("Projects/Bakery")("remote", "add", "origin", REMOTE);
projects.push({ id: "p-quiz", name: "QuizLab", root: "Projects/QuizLab", groupId: "g-one" }, { id: "p-bakery", name: "Bakery", root: "Projects/Bakery", groupId: "g-two" });
answerBy(() => ({ role: "other", say: "Noted." }));

const runbooks = crewRunbooks({ workspace, ownFolder: "Agents/Crew-agent/runbooks", builtIn: join(built, "resources/self-source/resources/runbooks"), ask: (request, args) => engines.ask(request, args), changed: () => undefined, say });
const engines = await startEngines(["g-one", "g-two"], () => ({ firstmate: () => ({}), crewmate: () => undefined }), { runbooks: runbooks.forEngine });
await until("each engine has its project", 20, async () => (await reposOf("g-one")).length === 1 && (await reposOf("g-two")).length === 1);

const settings = async (method: keyof typeof RUNBOOK_METHODS, params: JsonValue = null) => (await runbooks.handlers[RUNBOOK_METHODS[method]]?.(params)) as unknown;
const isOn = async (group: string, id: string) => ((await running.get(group)?.ask("inf:settings:runbooks:get", [])) as { id: string; enabled: boolean }[]).find((each) => each.id === id)?.enabled;
const { builtIn, notYet, own } = (await settings("list")) as RunbookLists;
expect("the settings have twelve runbooks, eight of them on, and none of the Owner's own", builtIn.length === 12 && builtIn.filter(({ on }) => on).length === 8 && notYet.length === 6 && own.length === 0);
await settings("set", { id: "heartbeat", on: true });
expect("one turned on in the settings is on in every group", (await isOn("g-one", "heartbeat")) === true && (await isOn("g-two", "heartbeat")) === true);
await settings("set", { id: "heartbeat", on: false });
expect("one that is not in Crew yet cannot be turned on, and no group has it", (await running.get("g-two")?.ask("inf:settings:runbooks:set", ["lessons", true]).then(() => false, () => true)) === true && (await isOn("g-one", "lessons")) === undefined);
await running.get("g-two")?.ask("inf:settings:runbooks:copy", ["testing", "phone", "Testing on a phone"]);
await running.get("g-two")?.ask("inf:settings:runbooks:set", ["phone", true]);
expect("a group's copy of one serves the other group in its place", (await isOn("g-one", "phone")) === true && (await isOn("g-one", "testing")) === false && ((await settings("list")) as RunbookLists).own[0]?.on === true);
const { path } = (await settings("text", { id: "phone" })) as { path: string };
expect("its text can be read", readFileSync(join(workspace, path), "utf8").startsWith("# Testing on a phone\n"));

for (const engine of running.values()) await engine.ask("inf:converse", ["Good night."]);
await wait(5000);
const { fired, waiting } = await jumpClock(8 * DAY, 10 * 60_000);
await wait(5000);
say(`eight days passed; ${Object.keys(fired).length} periodic checks ran:`);
for (const [from, times] of Object.entries(fired)) say(`   ${times} times ${from}`);
expect("every check it waits for comes round within the eight days", waiting.every(({ delay }) => delay <= 8 * DAY));

const tried = connectionsTried();
const unlike = [...new Map(tried.map((each) => [`${each.how} ${each.host} ${each.from[0]}`, each])).values()];
say(`${tried.length} connections beyond this Mac were tried and refused${unlike.length > 0 ? ":" : ""}`);
for (const { how, host, from } of unlike) say(`   ${how} ${host}  ${from.join("  ")}`);
expect("none was tried but where a project lives", tried.every(({ how, host }) => how === "git" && host === REMOTE));

const listens = seen("listen");
say(`it listens at: ${listens.join(", ") || "nothing"}`);
expect("nobody on another computer could reach it", listens.every((at) => /^(127\.|::1$|a socket in a folder)/.test(at)));
const programs = seen("program");
say(`the programs it started: ${[...new Set(programs.map((line) => line.split(" ")[0]?.split("/").at(-1)))].join(", ")}`);
expect("it started none of what Crew leaves out", !programs.some((line) => /(^|\/)(open|osascript|security|ssh|tailscale|say|codex|cursor-agent|grok|agy|gemini|op)( |$)/.test(line)));

const one = running.get("g-one");
const holds: [request: string, held: unknown][] = [
  ["inf:devices:list", []],
  ["inf:integrations:list", { integrations: [] }],
  ["inf:standby:list", { standbys: [] }],
  ["inf:plugins:app-panels", { panels: [] }],
  ["inf:voice:status", { modelReady: false }],
  ["inf:devices:tailscale:get", { enabled: false }],
];
for (const [request, held] of holds) {
  const answer = await one?.ask(request, []);
  const isHeld = Array.isArray(held) ? Array.isArray(answer) && answer.length === 0 : Object.entries(held as object).every(([key, value]) => JSON.stringify((answer as Record<string, unknown>)[key]) === JSON.stringify(value));
  expect(`${request} has nothing${isHeld ? "" : `: ${JSON.stringify(answer).slice(0, 500)}`}`, isHeld);
}
const data = join(workspace, "Apps/pomade-crew/engine/g-one/.pomade/data");
const records = new DatabaseSync(join(data, "firstmate.db"), { readOnly: true });
const filled = ["plugins", "plugin_kv", "schedules", "schedule_runs", "panel_stops", "pushed_quota", "card_link_shared"].filter((table) => records.prepare(`SELECT 1 FROM ${table} LIMIT 1`).get() !== undefined);
records.close();
expect(`its records have no line of what Crew leaves out${filled.length > 0 ? `: ${filled.join(", ")}` : ""}`, filled.length === 0);
say(`its data: ${readdirSync(data).sort().join(", ")}`);

// An empty list proves something only when the watch would have seen one.
await fetch("https://control.example").catch(() => undefined);
await promisify(execFile)("git", ["ls-remote", "https://control.example/one.git"]).catch(() => undefined);
const control = connectionsTried().filter(({ host }) => host.includes("control.example"));
expect("the watch sees a connection of the process and one of git", ["fetch", "git"].every((how) => control.some((each) => each.how === how)));

await engines.stop();
await finish();
