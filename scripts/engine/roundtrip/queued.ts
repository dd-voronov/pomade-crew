// The Owner writes to a Group Leader that is at work, in the box: each message waits in its session, one is cancelled and is
// in nothing that Claude is ever sent, over a restart too, and one that was heard is not cancelled any more.

import { answerBy, cardsOf, expect, finish, projectFolder, projects, running, startEngines, until } from "./place.ts";

const GROUP = "g-one";
const FIRST = "Look at the build logs.";
const GONE = "Paint the shelf in marmalade.";
const KEPT = "Then tell me how large they are.";

projectFolder("Projects/QuizLab");
projects.push({ id: "p-quiz", name: "QuizLab", root: "Projects/QuizLab", groupId: GROUP });
const heard: string[] = [];
let letGo = (): void => {};
const atWork = new Promise<void>((resolve) => (letGo = resolve));
answerBy(async (request) => {
  const body = JSON.stringify(request.body);
  heard.push(body);
  // The first turn is at work until the script says otherwise.
  if (body.includes(FIRST) && !body.includes(KEPT)) await atWork;
  return { role: "first mate", say: "It is done." };
});
const engineNow = () => {
  const engine = running.get(GROUP);
  if (!engine) throw new Error("no engine runs");
  return engine;
};
type Line = { kind: string; text?: string; queued?: boolean };
const linesNow = (): Line[] => (engineNow().sessions.mate.read(undefined, undefined) as { lines: Line[] }).lines.filter(({ kind }) => kind === "sent");
const queued = (): string[] => linesNow().flatMap(({ text, queued: waits }) => (waits && text !== undefined ? [text] : []));
const isHeard = (words: string): boolean => heard.some((body) => body.includes(words));
const same = (one: readonly string[], other: readonly string[]): boolean => JSON.stringify(one) === JSON.stringify(other);

let engines = await startEngines([GROUP], () => ({ firstmate: () => ({}), crewmate: () => undefined }));
const { ask, sessions } = engineNow();
await ask("inf:converse", [FIRST]);
await until("the Group Leader is at work on the first message", 60, () => isHeard(FIRST));
await ask("inf:converse", [GONE]);
await ask("inf:converse", [KEPT]);
expect("both messages after it wait in its session, in their order", same(queued(), [GONE, KEPT]));
const [gone, kept] = sessions.mate.waiting();
expect("both can be cancelled", gone?.text === GONE && gone.cancels && kept?.text === KEPT && kept.cancels);
expect("the first of them is cancelled", (await sessions.mate.cancel(gone?.id ?? "")) === "cancelled");
expect("the other still waits", same(queued(), [KEPT]));
letGo();
await until("the Group Leader heard the other", 60, () => isHeard(KEPT));
expect("one that was heard is not cancelled", (await sessions.mate.cancel(kept?.id ?? "")) === "read");
await until("its turn ended and nothing waits", 60, () => !engineNow().holding().firstmate && queued().length === 0);
expect("each heard message stands once in the session", [FIRST, KEPT].every((words) => linesNow().filter(({ text }) => text === words).length === 1));

await engines.stop();
engines = await startEngines([GROUP], () => ({ firstmate: () => ({}), crewmate: () => undefined }));
await engineNow().ask("inf:converse", ["Good morning."]);
await until("after a restart it answers the next message", 60, () => isHeard("Good morning.") && !engineNow().holding().firstmate);
expect(`none of ${heard.length} requests to Claude has the cancelled words`, !isHeard(GONE));
expect("and no card has them", !JSON.stringify(await cardsOf(engineNow())).includes(GONE));

await engines.stop();
await finish();
