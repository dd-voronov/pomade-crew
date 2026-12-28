// The workspace's First Mate over two groups' engines, in the box: switched off, an agent reads and has nothing of it.
// Switched on, the Owner's words go to the wrong group, whose leader sends them back, and on to the right one, which
// starts a crewmate for them. A request that a stop left on its way waits for its leader's Continue, and one the engine
// has already is not sent again. At last the Owner calls back the one with work, which is closed with its change kept, and
// sends another to a group of their own choice. Which group a message is for is made up here; `router.ts` has a model of its own.

import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { StubRequest } from "../../../engine/tests/helpers/anthropicDialect.ts";
import { groupTexts } from "../../../src/backend/engine/groupTexts.ts";
import { workspaceMate, type WorkspaceMate } from "../../../src/backend/firstMate/mate.ts";
import type { Router } from "../../../src/backend/firstMate/router.ts";
import type { Engine } from "../../../src/engine/contract.ts";
import { type Answer, answerBy, cardsOf, connectionsTried, expect, finish, projectFolder, projects, running, say, startEngines, until, workspace } from "./place.ts";
import { asked, crewScript, documentOf, LINE } from "./script.ts";

const SHOP = { id: "g-one", name: "Bakery" };
const QUIZ = { id: "g-two", name: "QuizLab" };
const groups = [SHOP.id, QUIZ.id];
for (const { id, name } of [SHOP, QUIZ]) {
  const git = projectFolder(`Projects/${name}`);
  git("remote", "add", "origin", join(workspace, `Projects/${name}/.git`));
  projects.push({ id: `p-${name}`, name, root: `Projects/${name}`, groupId: id });
}
mkdirSync(join(workspace, "Apps/pomade-crew"), { recursive: true });

const HELLO = asked(QUIZ.name);
const REASON = "QuizLab is a project of another group.";
const LEFT = "Tell me what is baked on Mondays.";
const ELSEWHERE = "Say when the tests ran last.";
/** What each group's leader was sent. */
const heard: Record<string, StubRequest["body"][]> = { [SHOP.id]: [], [QUIZ.id]: [] };
const quiz = crewScript({ [QUIZ.id]: QUIZ.name });
let isBack = false;
const shop = (body: StubRequest["body"]): Answer => {
  const role = `${SHOP.id} first mate`;
  const said = JSON.stringify(body.messages ?? "");
  const tool = (body.tools ?? []).find(({ name }) => name.endsWith("send_back_request"))?.name;
  const id = /work of your group: ([0-9a-f-]{36})/.exec(said)?.[1];
  if (!tool || !id || isBack || !said.includes(HELLO)) return { role, say: "Noted." };
  isBack = true;
  return { role, call: { name: tool, args: { ask_id: id, reason: REASON } } };
};
answerBy((request) => {
  const { body } = request;
  const said = JSON.stringify(body);
  const group = groups.find((each) => said.includes(`document of ${each}.`));
  if (group && (body.tools ?? []).some(({ name }) => name.endsWith("spawn_crewmate"))) heard[group]?.push(body);
  return group === SHOP.id ? shop(body) : quiz(request);
});

const router: Router = {
  sort: ({ message }) => Promise.resolve({ ok: true, sorted: { requests: [{ words: message, goes: { to: SHOP, by: "first-mate" } }], answers: [], costUsd: 0 } }),
  again: () => Promise.resolve({ ok: true, to: QUIZ, likely: [], why: "It is QuizLab’s.", costUsd: 0 }),
};
let engines: Awaited<ReturnType<typeof startEngines>> | undefined;
/** A start of Crew: the First Mate on its record, and the engines when they are wanted. */
const mateNow = (isOn: boolean): WorkspaceMate => {
  const none = Promise.resolve({ groups: [], ungrouped: [] });
  return workspaceMate({ workspace, isOn, router, answerer: { answer: () => Promise.reject(new Error("nobody asked the First Mate")) }, groups: () => none, knows: () => none, states: () => engines?.states() ?? [], engineOf: (id) => engines?.engineOf(id), changed: () => {}, say });
};
let mate = mateNow(false);
const startAll = async (): Promise<void> => {
  const textsOf = (groupId: string) => groupTexts({ workspace, documents: { read: () => ({ path: "GROUP.md", text: documentOf(groupId, "first") }) } as never, groupId, name: () => [SHOP, QUIZ].find(({ id }) => id === groupId)?.name, others: () => [SHOP, QUIZ].flatMap(({ id, name }) => (id === groupId ? [] : [{ name, projects: [name] }])), passed: { isOn: mate.isOn, ids: () => mate.openIn(groupId) }, say });
  engines = await startEngines(groups, textsOf, { passedOf: (groupId) => mate.passedOf(groupId), news: (groupId, channel) => mate.heard(groupId, channel) });
  mate.look();
};
const stopAll = async (): Promise<void> => {
  mate.stop();
  await engines?.stop();
  engines = undefined;
  running.clear();
};
const engineOf = (group: string): Engine => {
  const engine = running.get(group);
  if (!engine) throw new Error(`${group} does not run`);
  return engine;
};
const requestNow = (words: string) => mate.messages?.lines().flatMap(({ requests }) => requests).find((each) => each.words === words);
const sentTo = (group: string, words: string): number => (engineOf(group).sessions.mate.read(undefined, undefined) as { lines: { kind: string; text?: string }[] }).lines.filter(({ kind, text }) => kind === "sent" && text === words).length;
const toolsIn = (group: string): string[] => (heard[group]?.at(-1)?.tools ?? []).map(({ name }) => name);
const isIdle = (group: string) => (): boolean => !engineOf(group).holding().firstmate;

await startAll();
await engineOf(SHOP.id).ask("inf:converse", ["Good morning."]);
await until("switched off, a Group Leader answers the Owner", 60, () => (heard[SHOP.id]?.length ?? 0) > 0 && isIdle(SHOP.id)());
const plain = toolsIn(SHOP.id);
expect("and it has and reads nothing of the First Mate", !JSON.stringify(heard[SHOP.id]).match(/send_back_request|passed_on/) && mate.send("Hello").status === "refused");
await stopAll();

mate = mateNow(true);
await startAll();
expect("the First Mate takes the Owner's message", mate.send(HELLO).status === "done");
await until("the first group sent it back, and the next one has it", 90, () => requestNow(HELLO)?.to === QUIZ.id);
expect("with the reason", requestNow(HELLO)?.tried.map(({ said }) => said).join() === REASON);
expect("the tool is the only one more", toolsIn(SHOP.id).filter((name) => !plain.includes(name)).length === 1);
await until("the next group took it up, with its task", 90, () => requestNow(HELLO)?.state === "taken" && requestNow(HELLO)?.task !== undefined);
const key = requestNow(HELLO)?.task?.key ?? "";
expect(`the task ${key} is there`, engineOf(QUIZ.id).task(key) !== undefined);
await until("both Group Leaders are done", 60, () => isIdle(SHOP.id)() && isIdle(QUIZ.id)());
expect("each had the words once, as they were written", sentTo(SHOP.id, HELLO) === 1 && sentTo(QUIZ.id, HELLO) === 1);
const { tasks } = (await engineOf(SHOP.id).ask("inf:tasks:board", [])) as { tasks: { title: string; kind: string; status: string }[] };
const left = [...(await cardsOf(engineOf(SHOP.id))), ...tasks.filter(({ kind, status }) => kind === "work" || status !== "done")].filter((each) => JSON.stringify(each).includes("Hello from Crew"));
expect(`the group that sent it back has no work and no card of it${left.map(({ title }) => `: ${title}`).join("")}`, left.length === 0);

engines?.halt("paused", SHOP.id, "firstmate");
await stopAll();
// Crew stops between the record and the engine, for one, and for the other between the engine and the record.
mate = mateNow(true);
mate.send(LEFT);
await until("a message to an engine that is away is kept", 10, () => requestNow(LEFT)?.waits?.includes("are starting") === true);
mate.stop();
const record = join(workspace, "Apps/pomade-crew/engine/.first-mate/.pomade/requests.json");
const saved = JSON.parse(readFileSync(record, "utf8")) as { requests: { words: string; legs: { state: string; tasks?: unknown }[] }[] };
const last = saved.requests.find(({ words }) => words === HELLO)?.legs.at(-1);
if (last) {
  last.state = "sending";
  delete last.tasks;
}
writeFileSync(record, JSON.stringify(saved));
mate = mateNow(true);
await startAll();
await until("the one that was left waits for the leader's Continue", 20, () => requestNow(LEFT)?.waits?.includes("waits for your Continue") === true);
await until("the one its group had already is taken up again by its task", 20, () => requestNow(HELLO)?.task?.key === key);
expect("and was not sent a second time", sentTo(QUIZ.id, HELLO) === 1);
engines?.goOn(SHOP.id, "firstmate");
await until("after Continue its leader answered it", 60, () => requestNow(LEFT)?.state === "taken" && isIdle(SHOP.id)());
expect("once", sentTo(SHOP.id, LEFT) === 1);

const idOf = (words: string): string => requestNow(words)?.id ?? "";
const gitOfQuiz = (...args: string[]): string => execFileSync("git", ["-C", join(workspace, `Projects/${QUIZ.name}`), ...args], { encoding: "utf8" });
const COMMIT = "Add a hello line to the README";
await until("the crewmate has committed its change", 60, () => gitOfQuiz("log", "--all", "--format=%s").includes(COMMIT));
const asks = await mate.callBack(idOf(HELLO));
expect(`before it closes work the First Mate asks about ${key}`, asks.status === "asks" && asks.tasks.map((task) => task.key).join() === key && engineOf(QUIZ.id).task(key)?.status === "active");
const taskId = engineOf(QUIZ.id).task(key)?.id ?? "";
const end = await mate.callBack(idOf(HELLO), true);
expect(`with the Owner's yes it is called back whole: ${JSON.stringify(end)}`, end.status === "called-back" && end.left.length === 0);
expect("its task is closed", engineOf(QUIZ.id).task(key)?.status === "dropped");
const isKept = (): boolean => gitOfQuiz("for-each-ref", `refs/infinitary/kept/${taskId}`) !== "" && gitOfQuiz("show", `refs/infinitary/kept/${taskId}:README.md`).includes(LINE);
await until("its change is among the kept work", 30, isKept);
expect(`and not on main${isKept() ? "" : `: ${taskId} of ${gitOfQuiz("for-each-ref")}`}`, !gitOfQuiz("show", "main:README.md").includes(LINE));
await until("its leader was told, and that the app closes the tasks", 60, () => JSON.stringify(heard[QUIZ.id]?.at(-1)?.messages ?? "").includes("The app itself stops and closes the tasks") && isIdle(QUIZ.id)());
mate.send(ELSEWHERE);
await until("a leader heard another request", 60, () => requestNow(ELSEWHERE)?.state === "taken" && isIdle(SHOP.id)());
expect("the Owner sends it elsewhere", (await mate.pick(idOf(ELSEWHERE), QUIZ)).status === "done");
await until("the group they chose has it", 60, () => requestNow(ELSEWHERE)?.to === QUIZ.id && requestNow(ELSEWHERE)?.state === "taken" && isIdle(QUIZ.id)());
expect("once", sentTo(QUIZ.id, ELSEWHERE) === 1);
const { tasks: after } = (await engineOf(QUIZ.id).ask("inf:tasks:board", [])) as { tasks: { title: string; kind: string; status: string }[] };
expect("and no work of what was called back goes on", after.every(({ kind, status }) => kind !== "work" || status === "dropped"));

await stopAll();
const tried = connectionsTried();
expect(`no connection beyond this Mac was tried${tried.length > 0 ? `: ${JSON.stringify(tried).slice(0, 600)}` : ""}`, tried.length === 0);
await finish();
