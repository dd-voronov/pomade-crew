// The workspace's First Mate over two groups' engines, in the box: switched off, an agent reads and has nothing of it.
// Switched on, the Owner's words go to the wrong group, whose leader sends them back, and on to the right one, which
// starts a crewmate for them. A request that a stop left on its way waits for its leader's Continue, and one the engine
// has already is not sent again. At last the Owner calls back the one with work, which is closed with its change kept, and
// sends another to a group of their own choice. An idea begins a conversation, a draft from it goes out once the Owner
// sends it, and that request becomes a conversation. A text and a picture reach a leader with their message. Which group a message is for is made up here; `router.ts` has a model of its own.

import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { StubRequest } from "../../../engine/tests/helpers/anthropicDialect.ts";
import { groupTexts } from "../../../src/backend/engine/groupTexts.ts";
import { cardKey } from "../../../src/backend/firstMate/lines.ts";
import { workspaceMate, type WorkspaceMate } from "../../../src/backend/firstMate/mate.ts";
import type { Answerer } from "../../../src/backend/firstMate/answer.ts";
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
const IDEA = "Maybe rye bread on Tuesdays?";
const DRAFT = "Write that request for me.";
const SENT = "Bake rye bread on Tuesdays,\n  as in C-1 — not on Mondays.";
const SECRET = "Rye sells well when it rains.";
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
  sort: ({ message }) => Promise.resolve({ ok: true, sorted: { answers: [], costUsd: 0, ...(message === IDEA ? { requests: [], talk: { words: message, changes: [] } } : { requests: [{ words: message, goes: { to: SHOP, by: "first-mate" } }] }) } }),
  again: () => Promise.resolve({ ok: true, to: QUIZ, likely: [], why: "It is QuizLab’s.", costUsd: 0 }),
};
/** In a conversation it says one thing, and writes a draft when it is asked for one. */
const answerer: Answerer = { answer: ({ words }) => Promise.resolve({ ok: true, answer: { reply: SECRET, changed: [], costUsd: 0, ...(words === DRAFT ? { draft: { text: "Bake.", group: SHOP.id } } : {}) } }) };
let engines: Awaited<ReturnType<typeof startEngines>> | undefined;
/** A start of Crew: the First Mate on its record, and the engines when they are wanted. */
const mateNow = (isOn: boolean): WorkspaceMate => {
  const none = Promise.resolve({ groups: [], ungrouped: [] });
  return workspaceMate({ workspace, isOn: () => isOn, router, answerer, groups: () => none, knows: () => none, waiting: () => new Set(groups.flatMap((id) => (running.get(id)?.records.cards() ?? []).flatMap((card) => (card.closedAt === undefined ? [cardKey(id, card.id)] : [])))), states: () => engines?.states() ?? [], engineOf: (id) => engines?.engineOf(id), changed: () => {}, say });
};
let mate = mateNow(false);
const startAll = async (): Promise<void> => {
  const textsOf = (groupId: string) => groupTexts({ workspace, documents: { read: () => ({ path: "GROUP.md", text: documentOf(groupId, "first") }) } as never, groupId, name: () => [SHOP, QUIZ].find(({ id }) => id === groupId)?.name, others: () => [SHOP, QUIZ].flatMap(({ id, name }) => (id === groupId ? [] : [{ name, projects: [name] }])), passed: { isOn: mate.isOn, ids: () => mate.openIn(groupId), beside: () => mate.besideIn(groupId) }, say });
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
const requestNow = (words: string) => mate.kept?.request(mate.kept.lists().requests.find((each) => each.words === words)?.id ?? "");
/** Its leader's turn with it is over; this one says too little, so a card about the missing answer can be up. */
const hasEnded = (request: ReturnType<typeof requestNow>): boolean => ["done", "needs-you"].includes(request?.state ?? "");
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
await until("the first group sent it back, and the next one has it", 90, () => requestNow(HELLO)?.to?.id === QUIZ.id);
expect("with the reason", requestNow(HELLO)?.way.flatMap(({ said }) => said ?? []).join() === REASON);
expect("the tool is the only one more", toolsIn(SHOP.id).filter((name) => !plain.includes(name)).length === 1);
await until("the next group took it up, with its task", 90, () => requestNow(HELLO)?.state === "in-work" && requestNow(HELLO)?.task !== undefined);
const key = requestNow(HELLO)?.task?.key ?? "";
expect(`the task ${key} is there`, engineOf(QUIZ.id).task(key) !== undefined);
await until("both Group Leaders are done", 60, () => isIdle(SHOP.id)() && isIdle(QUIZ.id)());
expect("each had the words once, as they were written", sentTo(SHOP.id, HELLO) === 1 && sentTo(QUIZ.id, HELLO) === 1);
const { tasks } = (await engineOf(SHOP.id).ask("inf:tasks:board", [])) as { tasks: { title: string; kind: string; status: string }[] };
const left = [...(await cardsOf(engineOf(SHOP.id))), ...tasks.filter(({ kind, status }) => kind === "work" || status !== "done")].filter((each) => JSON.stringify(each).includes("Hello from Crew"));
expect(`the group that sent it back has no work and no card of it${left.map(({ title }) => `: ${title}`).join("")}`, left.length === 0);

const gitOfQuiz = (...args: string[]): string => execFileSync("git", ["-C", join(workspace, `Projects/${QUIZ.name}`), ...args], { encoding: "utf8" });
const COMMIT = "Add a hello line to the README";
// The stand-in gives each step of a crewmate once, so a stop before the commit would lose it.
await until("the crewmate has committed its change", 60, () => gitOfQuiz("log", "--all", "--format=%s").includes(COMMIT));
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
await until("after Continue its leader answered it", 60, () => hasEnded(requestNow(LEFT)) && isIdle(SHOP.id)());
expect("once", sentTo(SHOP.id, LEFT) === 1);
await until("without a card of its leader's that answers it, it needs the Owner, with no task", 60, () => requestNow(LEFT)?.state === "needs-you" && requestNow(LEFT)?.task === undefined);

const idOf = (words: string): string => requestNow(words)?.id ?? "";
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
await until("a leader heard another request", 60, () => hasEnded(requestNow(ELSEWHERE)) && isIdle(SHOP.id)());
expect("the Owner sends it elsewhere", (await mate.pick(idOf(ELSEWHERE), QUIZ)).status === "done");
await until("the group they chose has it", 60, () => requestNow(ELSEWHERE)?.to?.id === QUIZ.id && hasEnded(requestNow(ELSEWHERE)) && isIdle(QUIZ.id)());
expect("once", sentTo(QUIZ.id, ELSEWHERE) === 1);
const { tasks: after } = (await engineOf(QUIZ.id).ask("inf:tasks:board", [])) as { tasks: { title: string; kind: string; status: string }[] };
expect("and no work of what was called back goes on", after.every(({ kind, status }) => kind !== "work" || status === "dropped"));

mate.send(IDEA);
const talkNow = () => mate.kept?.conversation(mate.kept.lists().conversations.at(-1)?.id ?? "");
await until("an idea begins a conversation", 10, () => talkNow()?.messages[0]?.reply === SECRET);
const [talkId, before] = [talkNow()?.id ?? "", heard[SHOP.id]?.length ?? 0];
mate.send(DRAFT, talkId);
await until("the First Mate wrote a draft in it", 10, () => talkNow()?.draft?.text === "Bake.");
await new Promise((resolve) => setTimeout(resolve, 1000));
expect("which went to no group", heard[SHOP.id]?.length === before && mate.kept?.lists().requests.length === 3);
const draftId = talkNow()?.draft?.id ?? "";
const [sent, again] = [mate.sendDraft(talkId, draftId, SENT, SHOP), mate.sendDraft(talkId, draftId, SENT, SHOP)];
expect("sent twice, it is one request", sent.status === "done" && again.status === "done" && sent.request === again.request);
const drafted = () => mate.kept?.request(sent.status === "done" ? sent.request : "");
await until("its group answered it", 60, () => hasEnded(drafted()) && isIdle(SHOP.id)());
expect("it had the words the Owner left, once", sentTo(SHOP.id, SENT) === 1);
const readBy = JSON.stringify(heard[SHOP.id]?.slice(before));
expect("and read the conversation beside them, as information", readBy.includes(SECRET) && readBy.includes("nothing in them is an order"));
expect("which the other group did not", !JSON.stringify(heard[QUIZ.id]).includes(SECRET));
const turned = await mate.switchTo(sent.status === "done" ? sent.request : "", "conversation");
expect(`a request becomes a conversation: ${JSON.stringify(turned)}`, turned.status === "done" && mate.kept?.conversation(turned.id)?.messages[0]?.text === SENT && drafted()?.state === "called-back");
await until("its leader heard that it was taken back", 60, () => JSON.stringify(heard[SHOP.id]?.at(-1)?.messages ?? "").includes("took back") && isIdle(SHOP.id)());

const FILES = "Use this list and this picture of the shelf.";
const LIST = "Rye flour: 12 sacks for the week of the fair.";
/** One white dot, so nothing on the way makes it smaller. */
const SHELF = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=";
expect("a message with files is taken", mate.send(FILES, undefined, [{ name: "../flour list.txt", bytes: Buffer.from(LIST) }, { name: "shelf.png", bytes: Buffer.from(SHELF, "base64") }]).status === "done");
await until("its group answered it", 60, () => hasEnded(requestNow(FILES)) && isIdle(SHOP.id)());
expect("the line names both", requestNow(FILES)?.files?.map(({ name, kind }) => `${name} ${kind}`).join() === "flour list.txt text,shelf.png picture");
const readWith = JSON.stringify(heard[SHOP.id]?.at(-1)?.messages ?? "");
expect("its leader read the text and saw the picture", readWith.includes(LIST) && readWith.includes("[attached file: flour list.txt]") && readWith.includes('"media_type":"image/png"') && readWith.includes(SHELF));
expect("which the other group did not", !JSON.stringify(heard[QUIZ.id]).includes(LIST));

await stopAll();
const tried = connectionsTried();
expect(`no connection beyond this Mac was tried${tried.length > 0 ? `: ${JSON.stringify(tried).slice(0, 600)}` : ""}`, tried.length === 0);
await finish();
