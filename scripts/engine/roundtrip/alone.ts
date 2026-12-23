// An engine left to itself for eight days, in the box: its clocks go forward past every periodic check, and each
// connection it tried is listed. Then what Crew leaves out of the engine is looked at: it must hold nothing.

import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";

import { answerBy, connectionsTried, expect, finish, projectFolder, projects, reposOf, running, say, seen, startEngines, until, workspace } from "./place.ts";

const REMOTE = "https://github.com/nora/bakery.git";
const DAY = 24 * 60 * 60_000;
const jumpClock = (globalThis as unknown as { jumpClock: (ms: number, stepMs: number) => Promise<{ fired: Record<string, number>; waiting: { from: string; delay: number }[] }> }).jumpClock;

projectFolder("Projects/QuizLab");
// Where the project lives is a project's own matter; the engine may ask there, and nowhere else.
projectFolder("Projects/Bakery")("remote", "add", "origin", REMOTE);
projects.push({ id: "p-quiz", name: "QuizLab", root: "Projects/QuizLab", groupId: "g-one" }, { id: "p-bakery", name: "Bakery", root: "Projects/Bakery", groupId: "g-two" });
answerBy(() => ({ role: "other", say: "Noted." }));

const engines = await startEngines(["g-one", "g-two"], () => ({ firstmate: () => ({}), crewmate: () => undefined }));
await until("each engine has its project", 20, async () => (await reposOf("g-one")).length === 1 && (await reposOf("g-two")).length === 1);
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
/** What a request of the engine's own gives, or why it refused. */
const answerTo = async (request: string, ...args: unknown[]): Promise<string> => {
  try {
    return JSON.stringify((await one?.ask(request, args)) ?? null).slice(0, 1500);
  } catch (error) {
    return `refused: ${error instanceof Error ? error.message : String(error)}`;
  }
};
for (const request of ["inf:devices:list", "inf:integrations:list", "inf:secrets:get", "inf:plugins:list", "inf:panels:list", "inf:voice:status", "inf:devices:addresses", "inf:devices:tailscale:get", "inf:calls:list"]) say(`   ${request}: ${await answerTo(request)}`);
const data = join(workspace, "Apps/pomade-crew/engine/g-one/.pomade/data");
say(`its data: ${readdirSync(data).sort().join(", ")}`);
expect("it made no folder among its working copies' neighbours", !existsSync(join(data, "worktrees")));

await engines.stop();
await finish();
