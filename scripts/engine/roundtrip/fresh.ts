// A Group Leader's conversation ends and a new one begins, in the box: the engine's own Group Leader, as Crew's backend ends it
// on Start fresh and on a switch of the crew's way of working. The old conversation is put away, and nothing of it reaches the new one.

import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import type { AgentTabInfo } from "pomade-kit/protocol";

import { ownMates } from "../../../src/backend/engine/ownMates.ts";
import { conversations } from "../../../src/backend/mates/conversations.ts";
import { shelf, type ShelfHost } from "../../../src/backend/mates/shelf.ts";
import { APP_ID } from "../../../src/app.ts";
import { mateMethods } from "../../../src/backend/engine/mateMethods.ts";
import type { MateAnswer } from "../../../src/mates/api.ts";
import { answerBy, cardsOf, expect, finish, projectFolder, projects, running, say, startEngines, until, workspace } from "./place.ts";

const GROUP = "g-one";
const SAID = "We release only on Thursdays, and the word is marmalade.";
const OLD = /Thursdays|marmalade|summary of the shelf/i;

projectFolder("Projects/QuizLab");
projects.push({ id: "p-quiz", name: "QuizLab", root: "Projects/QuizLab", groupId: GROUP });
const heard: string[] = [];
answerBy((request) => {
  const body = JSON.stringify(request.body);
  heard.push(body);
  return { role: "first mate", say: body.includes("Good morning") ? "Morning." : "Marmalade it is." };
});
const engines = await startEngines([GROUP], () => ({ firstmate: () => ({}), crewmate: () => undefined }));
const engine = running.get(GROUP);
if (!engine) throw new Error("no engine runs");
const { mate } = engine.sessions;

const state = join(workspace, "state");
mkdirSync(state, { recursive: true });
const past = conversations(workspace);
const text = (): string => past.list(GROUP, undefined).map(({ path }) => readFileSync(join(workspace, path), "utf8")).join("\n");
const host = { agentTabs: { list: () => Promise.resolve([] as AgentTabInfo[]) }, apps: { call: () => Promise.reject(new Error("nobody")) } } as unknown as ShelfHost;
// The summary's own run is not of the engine; what it would write stands here.
const kept = shelf({ state, workspace, host: () => host, nameOf: () => Promise.resolve("Study"), summarize: () => Promise.resolve({ ok: true, summary: { text: "The summary of the shelf.", costUsd: 0.01 } }), changed: () => undefined, say });
const mates = ownMates({ state, shelf: kept, say });
await mates.started(GROUP, engine.sessions);
kept.ready();

const { "mates.read": readMate } = mateMethods({ running: engines.running, hindrance: () => undefined, endedAt: mates.endedAt });
/** The lines above the message box, as the page of the Group Leader has them. */
const shown = async (): Promise<string[]> => ((await readMate?.({ groupId: GROUP }, { from: APP_ID } as never)) as unknown as MateAnswer).exchange.map(({ who, text }) => `${who}: ${text}`);

const turnOver = (words: RegExp) => until(`the Group Leader answered ${String(words)}`, 60, async () => words.test(JSON.stringify(await engine.ask("inf:conversation:last-turn", []))) && !engine.holding().firstmate);
await engine.ask("inf:converse", [SAID]);
await turnOver(/Marmalade it is/);
const old = mate.present();
await engine.ask("inf:converse", ["And again."]);
await until("it had a second turn", 60, () => heard.some((body) => body.includes("And again.")) && !engine.holding().firstmate);
expect("a conversation keeps its id from one turn to the next", old !== undefined && mate.present() === old);
mates.look(GROUP, engine.sessions);

// It answered in words alone, so the engine asks on one card about both messages. What stays open the next Group Leader is to know.
await until("one card asks about both messages", 60, async () => {
  const asking = (await cardsOf(engine)).filter(({ id }) => id.startsWith("card-ask-"));
  return asking.length === 1 && [SAID, "And again."].every((words) => JSON.stringify(asking).includes(words));
});
for (const { id } of await cardsOf(engine)) await engine.ask("inf:cards:act", [id, "leave-it", "chrome"]);
await until("the Owner left none open", 20, async () => (await cardsOf(engine)).every(({ status }) => status !== "ready"));

expect("the page shows the last exchange", (await shown()).includes("you: And again."));
const pressed = Date.now();
expect("the engine ends it between turns", await mate.fresh());
mates.fresh(GROUP, engine.sessions, pressed);
expect("no conversation goes on then", mate.present() === undefined);
expect("the page shows nothing of the old one", (await shown()).length === 0);
await until("the old one is written down with the Owner's words, the Group Leader's and its summary", 20, () => text().includes(SAID) && text().includes("Marmalade it is.") && text().includes("The summary of the shelf."));
expect("and without what Crew told the Group Leader at each turn", !/FIRSTMATE_OP|project_scopes/.test(text()));

// Its asks stay in the engine, over a restart too.
expect("the engine still has the old exchange", JSON.stringify(await engine.ask("inf:conversation:last-turn", [])).includes("And again."));
expect("a backend that starts again shows nothing of it either", ownMates({ state, shelf: kept, say }).endedAt(GROUP) === pressed);

/** The small check of an old line, asked just before the end: the engine gives it up and drops what it says. */
const isOldCheck = (body: string): boolean => body.includes("latest_captain_reply: And again.");
const before = heard.length;
await engine.ask("inf:converse", ["Good morning."]);
await until("the new one began", 60, () => heard.slice(before).some((body) => body.includes("Good morning.")) && mate.present() !== undefined && !engine.holding().firstmate);
expect("it is another conversation", mate.present() !== old);
expect(`none of its ${heard.length - before} requests has a word of the old conversation or its summary`, heard.length > before && !heard.slice(before).some((body) => OLD.test(body) && !isOldCheck(body)));

kept.stop();
await engines.stop();
await finish();
