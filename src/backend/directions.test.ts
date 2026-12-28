// Standing directions through the backend: who may change them and on whose word, what the files hold, and how the
// crewmates are given them.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { cardPaths } from "pomade-kit/cards";
import type { AgentTabState, JsonValue } from "pomade-kit/protocol";
import { describe, expect, it } from "vitest";

import { APP_ID } from "../app.ts";
import type { DirectionChange, DirectionsAnswer, EditedAnswer, ReviewedAnswer, ServedAnswer } from "../directions/api.ts";
import type { CrewmateAnswer, StartAnswer } from "../tasks/api.ts";
import { NOW, taskRecord } from "../tasks/record.fixture.ts";
import { answerDelivery } from "./answerDelivery.ts";
import { ownerOfProject } from "./caller.ts";
import { CHOICES, savedCard } from "./cards.fixture.ts";
import { listPathOf } from "./directionLists.ts";
import { CALLER, type Crew, crewOf, putTask, type TaskWorld, taskWorld } from "./tasks.fixture.ts";
import { taskService } from "./taskService.ts";

const GROUP = "g-quiz";
const PROJECTS = [
  { id: "quizlab", name: "QuizLab", root: "quizlab", group: GROUP },
  { id: "bakery", name: "Bakery", root: "bakery", group: GROUP },
];
const ENDED = /No current standing directions\./;

type World = TaskWorld & {
  crew: Crew;
  change: (params: DirectionChange, caller?: { tabId: string; projectId: string }) => Promise<string>;
  list: () => Promise<Extract<DirectionsAnswer, { status: "ok" }>>;
  read: () => Promise<Extract<ServedAnswer, { status: "ok" }>>;
  review: (act: "keep" | "dismiss" | "delete", id: string) => Promise<ReviewedAnswer>;
  call: <Answer>(method: string, params: object) => Promise<Answer>;
  file: (list?: string | null) => string;
  write: (text: string, list?: string | null) => void;
  events: () => number;
};

async function world(over: { group?: boolean } = {}): Promise<World> {
  const made = await taskWorld({ groups: [{ id: GROUP, name: "Quiz" }, { id: "g-shop", name: "Shop" }], projects: over.group === false ? PROJECTS.map(({ group: _group, ...project }) => project) : PROJECTS, sessions: [{ agentId: "claude", sessionId: "c-1" }] });
  let events = 0;
  const crew = crewOf(made, () => NOW, { directionsChanged: () => (events += 1) });
  await crew.groups.follow();
  const { host, workspace } = made;
  const handlers = { ...crew.directionMethods, ...taskService({ ...made, ...crew, answered: crew.directions.answered, agentTabs: () => host.agentTabs, now: () => NOW, firstTryMs: 200 }) };
  await host.events.subscribe("agentTab.changed", (change) => {
    crew.crewmates.tabChanged(change);
    crew.states.tabChanged(change);
    crew.turns.tabChanged(change);
    crew.directions.tabChanged(change.tab);
    crew.steers.tabChanged(change.tab);
    crew.messages.tabChanged(change.tab);
  });
  const call = async <Answer>(method: string, params: object): Promise<Answer> => {
    const handler = handlers[method];
    if (!handler) throw new Error(method);
    return (await handler(params as JsonValue, { from: APP_ID })) as Answer;
  };
  const pathOf = (list: string | null): string => join(workspace, listPathOf(list));
  return {
    ...made,
    crew,
    call,
    async change(params, caller = CALLER) {
      const said = await call<CrewmateAnswer>("directions.change", { caller, params });
      return said.status === "answered" ? said.text : said.status === "refused" ? `REFUSED ${said.refusal}` : `INVALID ${said.message}`;
    },
    list: () => call("directions.list", { groupId: GROUP }),
    read: () => call("directions.read", { caller: CALLER }),
    review: (act, id) => call(`directions.${act}`, { groupId: GROUP, id }),
    file: (list = GROUP) => readFileSync(pathOf(list), "utf8"),
    write(text, list = GROUP) {
      mkdirSync(dirname(pathOf(list)), { recursive: true });
      writeFileSync(pathOf(list), text);
    },
    events: () => events,
  };
}

const linesIn = (text: string): string[] => text.split("```").at(-1)?.split("\n").filter((line) => line.startsWith("- ")) ?? [];
const idIn = (said: string): string => /d:(d-[0-9a-f]{8})/.exec(said)?.[1] ?? said;

/** A card of QuizLab's, with a thread and an answer as asked. */
function putCard({ crew }: World, name: string, { answer, words, message, params = { actions: CHOICES } }: { answer?: string; words?: string; message?: { who: "captain" | "crewmate"; text: string }; params?: Parameters<typeof savedCard>[1] } = {}): string {
  const saved = savedCard(name, params);
  const { id } = saved.card;
  const place = { owner: saved.owner, cardId: id };
  crew.cards.files.put(saved);
  if (message) crew.cards.files.addMessage(place, { ...message, at: NOW });
  if (answer !== undefined) expect(crew.cards.files.answer(place, { button: answer, revision: 1, at: NOW, ...(words !== undefined ? { words } : {}) })).toMatchObject({ ok: true });
  crew.cards.index.follow(cardPaths(place).card);
  return id;
}
const cardId = (name: string): string => savedCard(name).card.id;

describe("a change by the Group Leader", () => {
  it("with no source is saved as new, with who suggested it and why", async () => {
    const at = await world();
    putTask(at, taskRecord());
    const said = await at.change({ op: "add", text: "Run the slow tests last.", scope: "QuizLab", why: "They took an hour." });
    expect(said).toMatch(/^Saved d:d-[0-9a-f]{8} \(new; scope: QuizLab\) without a citation: it is not heard from the captain/);
    await at.change({ op: "add", text: "Ask before a dependency.", scope: "everywhere", why: "One broke.", suggested_by: "QUIZ-1" });
    expect(linesIn(at.file())).toEqual(["- Run the slow tests last. [project: QuizLab (quizlab); new; suggested by the first mate: They took an hour.]"]);
    expect(linesIn(at.file(null))).toEqual(["- Ask before a dependency. [new; suggested by the crewmate of QUIZ-1: One broke.]"]);
    expect(at.events()).toBe(2);
    expect(await at.list()).toMatchObject({
      newCount: 2,
      files: { everywhere: "Apps/pomade-crew/DIRECTIONS.md", group: "Apps/pomade-crew/groups/g-quiz/DIRECTIONS.md" },
      lines: [
        { text: "Ask before a dependency.", reach: { to: "everywhere" }, list: "everywhere", isNew: true, suggestedBy: "the crewmate of QUIZ-1", why: "One broke." },
        { text: "Run the slow tests last.", reach: { to: "project", id: "quizlab", name: "QuizLab" }, list: "group", isNew: true, suggestedBy: "the first mate", why: "They took an hour." },
      ],
    });
  });

  it("with a card the Owner answered, or wrote under, is saved as approved", async () => {
    const at = await world();
    putCard(at, "flour", { answer: "buy" });
    putCard(at, "yeast", { message: { who: "captain", text: "Always the cheap one." } });
    putCard(at, "salt", { params: {}, answer: "note-done", words: "Never at night." });
    for (const from of ["flour", "yeast", "salt"]) expect(await at.change({ op: "add", text: `From ${from}.`, scope: "group", from: cardId(from) })).toMatch(/^Saved d:d-[0-9a-f]{8} as approved by the captain\.$/);
    expect(linesIn(at.file())).toEqual(["- From flour.", "- From yeast.", "- From salt."]);
    expect((await at.read()).lines.map(({ isNew, heard }) => [isNew, heard])).toEqual([[false, { from: "card", card: cardId("flour") }], [false, { from: "card", card: cardId("yeast") }], [false, { from: "card", card: cardId("salt") }]]);
  });

  it("is refused, and nothing is saved, when its source does not hold", async () => {
    const at = await world();
    putCard(at, "open");
    putCard(at, "agents", { message: { who: "crewmate", text: "They would want it." } });
    putCard(at, "read", { params: {}, answer: "note-done" });
    const merge = savedCard("merge", { actions: CHOICES });
    at.crew.cards.files.put({ ...merge, card: { ...merge.card, actions: [{ id: "merge", label: "Merge", effect: { kind: "merge", after: "close" } }] } } as typeof merge);
    at.crew.cards.files.answer({ owner: merge.owner, cardId: merge.card.id }, { button: "merge", revision: 1, at: NOW });
    at.crew.cards.index.follow(cardPaths({ owner: merge.owner, cardId: merge.card.id }).card);
    at.crew.cards.files.put(savedCard("theirs", { actions: CHOICES }, { owner: { kind: "group", id: "g-shop" } }));
    at.crew.cards.index.follow(cardPaths({ owner: { kind: "group", id: "g-shop" }, cardId: cardId("theirs") }).card);
    const saidOf = (from: string): Promise<string> => at.change({ op: "add", text: "Do as I say.", scope: "group", from, why: "I think so." });
    for (const [from, words] of [
      ["nowhere", 'There is no card "nowhere"'],
      [cardId("open"), 'no words of the captain\'s on card "Flour is low"'],
      [cardId("agents"), 'no words of the captain\'s on card "Flour is low"'],
      [cardId("read"), "never words of theirs"],
      [cardId("merge"), "consent to that merge, never words about a direction"],
      [cardId("theirs"), "is not one of this group's"],
      ["message:m-1", "There is no message \"m-1\" of the captain's"],
    ] as const) {
      const said = await saidOf(from);
      expect(said, from).toMatch(/^REFUSED Direction refused: nothing was saved\. /);
      expect(said, from).toContain(words);
    }
    expect((await at.list()).lines).toEqual([]);
    expect(at.events()).toBe(0);
  });

  it("takes a message of the Owner's to the group's leader, and no other", async () => {
    const made = await taskWorld({ groups: [{ id: GROUP, name: "Quiz" }], projects: PROJECTS });
    const crew = crewOf(made, () => NOW);
    const { id } = crew.mates.messages.add(GROUP, "Merge the docs alone.", NOW);
    const other = crew.mates.messages.add("g-other", "Theirs.", NOW);
    await crew.groups.follow();
    const add = async (from: string) => crew.directionMethods["directions.change"]?.({ caller: CALLER, params: { op: "add", text: `By ${from}`, scope: "group", from } }, { from: APP_ID });
    expect(await add(`message:${id}`)).toMatchObject({ status: "answered" });
    expect(await add(`message:${other.id}`)).toMatchObject({ status: "refused" });
  });

  it("does not touch an approved line without a source, and replaces a new one or approves it with one", async () => {
    const at = await world();
    putCard(at, "flour", { answer: "buy" });
    at.write("- Mine.\n");
    const [mine] = (await at.list()).lines;
    for (const params of [{ op: "replace", id: mine?.id ?? "", text: "Theirs.", why: "Better." }, { op: "remove", id: mine?.id ?? "" }] as const) expect(await at.change(params)).toMatch(/^REFUSED d:d-\w+ is approved by the captain\..*Nothing was changed\.$/);
    expect(at.file()).toBe("- Mine.\n");

    const first = idIn(await at.change({ op: "add", text: "One.", scope: "captain", why: "w" }));
    const second = idIn(await at.change({ op: "replace", id: `d:${first}`, text: "Two.", why: "w2" }));
    expect(linesIn(at.file())).toEqual(["- Mine.", "- Two. [first mate only; new; suggested by the first mate: w2]"]);
    expect(await at.change({ op: "replace", id: second, text: "Two.", scope: "everywhere", why: "w" })).toContain("widens to everywhere only on the captain's own words");
    expect(await at.change({ op: "replace", id: second, text: "Two.", scope: "everywhere", from: cardId("flour") })).toMatch(/^Replaced d:d-\w+ with d:d-\w+, approved by the captain\.$/);
    expect([linesIn(at.file()), linesIn(at.file(null))]).toEqual([["- Mine."], ["- Two."]]);
    expect(await at.change({ op: "replace", id: mine?.id ?? "", text: "Mine now.", from: cardId("flour") })).toContain("approved by the captain");
    expect(at.file()).toBe("- Mine now.\n");
  });

  it("is refused for what it leaves out, gets wrong or says again", async () => {
    const at = await world();
    at.write("- Ask first!\n");
    const add = { op: "add", text: "Be brief.", scope: "group", why: "w" } as const;
    expect(await at.change({ ...add, text: "ask  FIRST" })).toBe("REFUSED This direction already exists; replace it instead.");
    expect(await at.change({ op: "add", text: "Be brief.", scope: "group" })).toContain("needs why");
    expect(await at.change({ ...add, scope: "shop" })).toContain("or a project of this group: quizlab, bakery");
    expect(await at.change({ ...add, text: "Be brief. [new]" })).toContain("cannot be kept as one line");
    expect(await at.change({ ...add, text: "x".repeat(2001) })).toContain("text is longer than 2000 characters");
    expect(await at.change({ ...add, suggested_by: "QUIZ-9" })).toContain('There is no task "QUIZ-9" in this group');
    expect(await at.change({ op: "remove", id: "d:d-00000000" })).toContain("No direction d:d-00000000 exists.");
    expect(at.file()).toBe("- Ask first!\n");
  });

  it("is the Group Leader's alone: no crewmate, no project outside a group, no other app", async () => {
    const at = await world();
    const { host, fake } = at;
    await host.agentTabs.launch({ agentId: "claude", projectId: "quizlab", cwd: "quizlab", background: true });
    const tabId = fake.agentTabs.at(-1)?.tabId ?? "";
    putTask(at, taskRecord({ crewmate: { agentId: "claude", tabId } }));
    const add = { op: "add", text: "Be brief.", scope: "group", why: "w" } as const;
    expect(await at.change(add, { tabId, projectId: "quizlab" })).toBe("REFUSED Nothing was changed. Standing directions are the first mate's: hand your idea back in your report.");
    expect(await at.change(add, { tabId: "tab-9", projectId: "elsewhere" })).toContain("is in no group");
    for (const [method, handler] of Object.entries(at.crew.directionMethods)) await expect((async () => handler({}, { from: "pomade-git" }))(), method).rejects.toMatchObject({ code: "capability-denied" });
  });
});

describe("the Owner's review", () => {
  it("keeps a line as approved, and drops one that is not suggested again", async () => {
    const at = await world();
    putCard(at, "flour", { answer: "buy" });
    const kept = idIn(await at.change({ op: "add", text: "Keep me.", scope: "group", why: "w" }));
    const gone = idIn(await at.change({ op: "add", text: "Dismiss me.", scope: "everywhere", why: "w" }));
    expect([await at.review("keep", kept), await at.review("dismiss", gone)]).toEqual([{ status: "done" }, { status: "done" }]);
    expect(linesIn(at.file())).toEqual(["- Keep me."]);
    expect(linesIn(at.file(null))).toEqual([]);
    expect(await at.review("dismiss", kept)).toMatchObject({ status: "refused" });
    expect(await at.review("dismiss", gone)).toEqual({ status: "gone" });
    expect(await at.review("delete", kept)).toEqual({ status: "done" });
    expect((await at.read()).turnedDown.map(({ text, how }) => [text, how])).toEqual([["Keep me.", "deleted"], ["Dismiss me.", "dismissed"]]);

    expect(await at.change({ op: "add", text: "dismiss me", scope: "group", why: "w" })).toContain('REFUSED The captain dismissed this direction before: "Dismiss me.". Do not suggest it again.');
    expect(await at.change({ op: "add", text: "Dismiss me.", scope: "group", from: cardId("flour") })).toContain("approved by the captain");
    expect((await at.read()).turnedDown.map(({ text }) => text)).toEqual(["Keep me."]);
  });

  it("remembers what the Group Leader removed on the Owner's word, and not what it took back itself", async () => {
    const at = await world();
    putCard(at, "flour", { answer: "buy" });
    at.write("- Old rule.\n");
    const own = idIn(await at.change({ op: "add", text: "Mistake.", scope: "group", why: "w" }));
    await at.change({ op: "remove", id: own });
    await at.change({ op: "remove", id: (await at.list()).lines[0]?.id ?? "", from: cardId("flour") });
    expect(at.file()).toBe("");
    expect((await at.read()).turnedDown).toEqual([{ text: "Old rule.", at: NOW, how: "removed" }]);
  });

  it("finds a line gone that was changed by hand meanwhile, and leaves the file alone", async () => {
    const at = await world();
    const id = idIn(await at.change({ op: "add", text: "Be brief.", scope: "group", why: "w" }));
    at.write(at.file().replace("Be brief.", "Be very brief."));
    const before = at.file();
    expect([await at.review("keep", id), await at.review("dismiss", id), await at.review("delete", id)]).toEqual([{ status: "gone" }, { status: "gone" }, { status: "gone" }]);
    expect(at.file()).toBe(before);
    expect(await at.call("directions.list", { groupId: "nowhere" })).toEqual({ status: "missing" });
  });
});

describe("the Owner's edit and move of a line", () => {
  const edit = (at: World, id: string, text: string, seen: string[] = []) => at.call<EditedAnswer>("directions.edit", { groupId: GROUP, id, text, seen });
  const move = (at: World, id: string, to: string, seen: string[] = []) => at.call<EditedAnswer>("directions.move", { groupId: GROUP, id, to, seen });
  const lineOf = async (at: World, text: string) => (await at.read()).lines.find((line) => line.text === text);
  const idOf = async (at: World, text: string): Promise<string> => (await lineOf(at, text))?.id ?? "none";

  it("changes the words in their place, for whom they were, and approves them", async () => {
    const at = await world();
    const before = "# Ours\n\nMy own words.\n\n* First.\n1. Look twice. [project: Old name (quizlab); new; suggested by the first mate: w]\n\n> A quote.\n- Lost. [project: Nowhere (nowhere)]\n- Mate. [first mate only]\n";
    at.write(before);
    const events = at.events();
    const made = await edit(at, await idOf(at, "Look twice."), "  Look\nthree times. ");
    expect(made).toEqual({ status: "done", id: await idOf(at, "Look three times.") });
    expect(at.events()).toBeGreaterThan(events);
    await edit(at, await idOf(at, "Lost."), "Found.");
    await edit(at, await idOf(at, "Mate."), "First mate.");
    expect(at.file()).toBe(before.replace("Look twice. [project: Old name (quizlab); new; suggested by the first mate: w]", "Look three times. [project: Old name (quizlab)]").replace("Lost.", "Found.").replace("Mate. [", "First mate. ["));
    expect(await lineOf(at, "Look three times.")).toMatchObject({ isNew: false, heard: { from: "window" }, reach: { to: "project", id: "quizlab" } });
    // Approved: the Group Leader does not change it on its own idea.
    expect(await at.change({ op: "replace", id: await idOf(at, "Look three times."), text: "Look once.", why: "w" })).toContain("is approved by the captain");
  });

  it("puts a line into the other list and back, and approves it", async () => {
    const at = await world();
    at.write("- Stay.\n- Go. [new; suggested by the first mate: w]\n");
    const out = await move(at, await idOf(at, "Go."), "everywhere");
    expect(out).toEqual({ status: "done", id: await idOf(at, "Go.") });
    expect([at.file(), linesIn(at.file(null))]).toEqual(["- Stay.\n", ["- Go."]]);
    expect(await lineOf(at, "Go.")).toMatchObject({ isNew: false, list: "everywhere", heard: { from: "window" } });
    await move(at, await idOf(at, "Go."), "group");
    expect([at.file(), linesIn(at.file(null))]).toEqual(["- Stay.\n- Go.\n", []]);
    expect((await at.read()).turnedDown).toEqual([]);
    // On the list it is in, a new line is approved.
    at.write("- Fresh. [new]\n");
    expect(await move(at, await idOf(at, "Fresh."), "group")).toMatchObject({ status: "done" });
    expect(at.file()).toBe("- Fresh.\n");
  });

  it("is refused in plain words, with nothing written, for what cannot be a line of its own", async () => {
    const at = await world();
    at.write("- One.\n- Two.\n- Quiz. [project: QuizLab]\n- Mate. [first mate only]\n");
    at.write("- ONE\n", null);
    const [before, id] = [at.file(), await idOf(at, "One.")];
    const why = async (made: Promise<EditedAnswer>) => ((each) => (each.status === "refused" ? each.refusal : each.status))(await made);
    expect(await why(edit(at, id, "two"))).toBe("There is another direction with these words.");
    expect(await why(edit(at, id, "?!"))).toBe("It has no words in it.");
    expect(await why(edit(at, id, "word ".repeat(500)))).toBe("It is longer than 2,000 characters.");
    expect(await why(edit(at, id, "One. [new]"))).toContain("ends in brackets");
    expect(await why(move(at, id, "everywhere"))).toBe("There is another direction with these words.");
    for (const text of ["Quiz.", "Mate."]) expect(await why(move(at, await idOf(at, text), "everywhere"))).toContain("for one project or for the Group Leader only");
    expect(at.file()).toBe(before);
    expect(await at.call("directions.edit", { groupId: "nowhere", id, text: "x", seen: [] })).toEqual({ status: "missing" });
  });

  it("writes nothing over what another hand has changed, and gives the line as it is now", async () => {
    const at = await world();
    putCard(at, "flour", { answer: "buy" });
    at.write("- One.\n- Two.\n");
    const seen = (await at.list()).lines.map(({ id }) => id);
    const [one = "", two = ""] = seen;
    // By hand in the file.
    at.write("- One, by hand.\n- Two.\n");
    expect(await edit(at, one, "Mine.", seen)).toMatchObject({ status: "gone", now: { text: "One, by hand." } });
    expect(await move(at, one, "everywhere", seen)).toMatchObject({ status: "gone", now: { text: "One, by hand." } });
    // By the Group Leader, in two steps and to the other list, whatever else is new.
    const twice = idIn(await at.change({ op: "replace", id: two, text: "Two twice.", from: cardId("flour") }));
    expect(twice).toBe(two);
    await at.change({ op: "replace", id: await idOf(at, "Two twice."), text: "Two for all.", scope: "everywhere", from: cardId("flour") });
    expect(await edit(at, two, "Mine.", seen)).toMatchObject({ status: "gone", now: { text: "Two for all.", list: "everywhere" } });
    expect(at.file()).toBe("- One, by hand.\n");
    // One that was taken away is not said to be another that came.
    await at.review("delete", await idOf(at, "Two for all."));
    await at.change({ op: "add", text: "Something else.", scope: "group", why: "w" });
    expect(await edit(at, two, "Mine.", seen)).toEqual({ status: "gone" });
  });

  it("tells a crewmate in a terminal, with its next text, that the old words are over and what holds now", async () => {
    const at = await world();
    at.write("- Be brief.\n- Ask first.\n");
    const mate = await started(at);
    await edit(at, await idOf(at, "Be brief."), "Be very brief.");
    await move(at, await idOf(at, "Ask first."), "everywhere");
    expect(mate.sent()).toEqual([]);
    await mate.send("Go on.");
    await arrives(() => mate.sent().map(textsIn)).toEqual([["Ask first.", "Be very brief."]]);
    expect(mate.sent()[0]).toContain('- taken back: "Be brief."\n');
    expect(mate.sent()[0]).toContain('- "Ask first." was for This group and is now for ');
    expect((await at.crew.directions.forGroupLeader(GROUP)).lines.map(({ text }) => text)).toEqual(["Ask first.", "Be very brief."]);
  });

  it("is not in the list of another group once the line is moved out of all groups", async () => {
    const at = await world();
    at.write("- Shop's too.\n", null);
    const shops = async () => (await at.crew.directions.forGroupLeader("g-shop")).lines.map(({ text }) => text);
    expect(await shops()).toEqual(["Shop's too."]);
    await move(at, await idOf(at, "Shop's too."), "group");
    expect(await shops()).toEqual([]);
  });
});

/** QUIZ-1 as Crew started it, on its first turn, with what its brief says. */
async function started(at: World, projectId = "quizlab") {
  const made = await at.crew.starts.start({ projectId, params: { title: "Add a timer", goal: "A question closes after 30 seconds.", user_words: "Give them a clock!" }, startedBy: { tabId: CALLER.tabId } });
  if (made.status !== "started") throw new Error(JSON.stringify(made satisfies StartAnswer));
  const folder = at.files.folders().find((each) => each.endsWith(made.id)) ?? "";
  const read = at.files.read(folder);
  const tabId = read.status === "ok" ? (read.task.crewmate?.tabId ?? "") : "";
  at.fake.updateAgentTab(tabId, { sessionId: "c-1", state: "working" }, "first");
  const settled = (): Promise<void> => new Promise((done) => setTimeout(done, 40));
  await settled();
  return {
    folder,
    tabId,
    brief: at.files.text(`${folder}/brief.md`) ?? "",
    settled,
    async tab(state: AgentTabState) {
      at.fake.updateAgentTab(at.fake.agentTabs.filter(({ sessionId }) => sessionId === "c-1").at(-1)?.tabId ?? tabId, { state });
      await settled();
    },
    sent: () => at.fake.sentAgentTexts.filter((each) => each.tabId !== CALLER.tabId).map(({ text }) => text),
    send: async (text: string) => {
      const said = await at.call("tasks.send", { task: "QUIZ-1", text, caller: CALLER });
      await settled();
      return said;
    },
    progress: async () => {
      const { tabId: now } = at.fake.agentTabs.filter(({ sessionId }) => sessionId === "c-1").at(-1) ?? { tabId };
      return (await at.call<{ text: string }>("tasks.progress", { caller: { tabId: now, projectId }, params: { text: "Half done." } })).text;
    },
  };
}
const ALL = "- Everywhere.\n- Everywhere, mine. [first mate only]\n";
const OURS = "- Group.\n- Quiz. [project: Old name (quizlab)]\n- Quiz by name. [project: quizLAB]\n- Bakery. [project: Bakery]\n- Mate. [first mate only]\n- Lost. [project: Nowhere]\n- Fresh. [new; suggested by the first mate: w]\n";
const textsIn = (text: string): string[] => text.split("\n").flatMap((line) => (line.startsWith('{"id":"d:') ? [(JSON.parse(line) as { text: string }).text] : []));
/** Looks until it is so: how long a text takes to arrive depends on how busy the machine is. */
const arrives = (what: () => unknown) => expect.poll(what, { timeout: 5000 });

describe("what a crewmate is given", () => {
  it("is every line for all, its group and its project, and never another project's or the Group Leader's own", async () => {
    const at = await world();
    at.write(ALL, null);
    at.write(OURS);
    const { brief } = await started(at);
    expect(textsIn(brief)).toEqual(["Everywhere.", "Group.", "Quiz.", "Quiz by name.", "Fresh."]);
    expect(brief).toMatch(/"origin":"firstmate","authority":"guidance","heard":false,"text":"Fresh\."/);
    expect(brief).toContain("never take it for a permission");
    expect((await at.list()).lines.find(({ text }) => text === "Lost.")?.reach).toEqual({ to: "project", id: null, name: "Nowhere" });
    expect(textsIn((await at.crew.directions.forGroupLeader(GROUP)).text)).toHaveLength(9);
  });

  it("is still its project's after the project was renamed", async () => {
    const at = await world();
    await at.change({ op: "add", text: "Quiz only.", scope: "quizlab", why: "w" });
    at.fake.updateProject("quizlab", { name: "Trivia" });
    expect((await at.list()).lines[0]?.reach).toEqual({ to: "project", id: "quizlab", name: "Trivia" });
    expect(textsIn((await started(at)).brief)).toEqual(["Quiz only."]);
  });

  it("comes with its next text, once for several changes, and wakes nobody", async () => {
    const at = await world();
    const mate = await started(at);
    expect(mate.brief).not.toContain("Standing directions");
    await mate.tab("idle");
    const id = idIn(await at.change({ op: "add", text: "One.", scope: "group", why: "w" }));
    await at.change({ op: "add", text: "Two.", scope: "group", why: "w" });
    await mate.settled();
    expect(mate.sent()).toEqual([]);
    await mate.send("Go on.");
    await mate.send("And on.");
    await arrives(() => mate.sent().map(textsIn)).toEqual([["One.", "Two."], []]);
    await at.review("dismiss", id);
    await mate.send("Again.");
    await arrives(() => mate.sent().map(textsIn).at(-1)).toEqual(["Two."]);
    expect(mate.sent().at(-1)).toMatch(/their old words hold no more[^\n]*\n- taken back: "One\."\n\nStanding directions\. /);
    at.write("");
    await mate.send("Last.");
    await arrives(() => mate.sent().at(-1)).toMatch(ENDED);
    expect(mate.sent().at(-1)).toContain('- taken back: "Two."');
    await mate.send("Truly.");
    await arrives(() => mate.sent().at(-1)).not.toContain("tanding directions");
  });

  it("waits while it is paused, and is not in the text that pauses it", async () => {
    const at = await world();
    const mate = await started(at);
    await at.change({ op: "add", text: "One.", scope: "group", why: "w" });
    await at.call("tasks.pause", { task: "QUIZ-1" });
    await mate.settled();
    await mate.tab("idle");
    await mate.send("For later.");
    await arrives(() => mate.sent()).toHaveLength(1);
    await arrives(() => mate.sent()[0]).toContain("This task is paused.");
    await arrives(() => textsIn(mate.sent()[0] ?? "")).toEqual([]);
    await at.call("tasks.continue", { task: "QUIZ-1" });
    await mate.settled();
    await arrives(() => mate.sent().map(textsIn)).toEqual([[], ["One."], []]);
  });

  it("is given whole again to one whose session is opened again", async () => {
    const at = await world();
    at.write("- Group.\n");
    const mate = await started(at);
    at.fake.closeAgentTab(mate.tabId);
    await mate.settled();
    at.write("- Group.\n- Another.\n");
    await at.call("tasks.continue", { task: "QUIZ-1" });
    await mate.settled();
    await arrives(() => mate.sent().map(textsIn)).toEqual([["Group.", "Another."]]);
    expect(mate.sent()[0]).not.toContain("hold no more");
  });

  it("comes with the answer to its own call on a turn the Owner began in its terminal, and not in the middle of a turn", async () => {
    const at = await world();
    const mate = await started(at);
    await at.change({ op: "add", text: "One.", scope: "group", why: "w" });
    expect(await mate.progress()).toBe("Noted on your task's timeline.");
    await mate.tab("idle");
    await mate.tab("working");
    expect(textsIn(await mate.progress())).toEqual(["One."]);
    expect(await mate.progress()).toBe("Noted on your task's timeline.");
  });

  it("is in a file of the task's when it is too long for the text", async () => {
    const at = await world();
    const mate = await started(at);
    at.write(Array.from({ length: 12 }, (_, line) => `- ${line} ${"word ".repeat(300)}\n`).join(""));
    await mate.send("Go on.");
    await arrives(() => mate.sent()[0]).toContain(`They are in ${join(at.files.folder, mate.folder, "directions.md")}: read it whole`);
    expect(textsIn(at.files.text(`${mate.folder}/directions.md`) ?? "")).toHaveLength(12);
  });

  it("holds up no message when a list cannot be read", async () => {
    const at = await world();
    const mate = await started(at);
    mkdirSync(join(at.workspace, listPathOf(GROUP)), { recursive: true });
    await mate.send("Go on.");
    await arrives(() => mate.sent()).toHaveLength(1);
    expect(at.crew.say.some((words) => words.includes("standing directions were not read"))).toBe(true);
  });
});

it("an answer on a card carries the list too", async () => {
  const at = await world();
  const mate = await started(at);
  await at.change({ op: "add", text: "One.", scope: "group", why: "w" });
  const delivery = answerDelivery({ state: at.state, agentOf: () => ({ tabId: null, sessionId: "c-1" }), carry: (_place, text) => at.crew.directions.carry(mate.folder, text), agentTabs: () => at.host.agentTabs, changed: () => {}, say: () => {} });
  delivery.deliverAnswer({ owner: ownerOfProject("quizlab"), cardId: "flour" }, "Buy flour");
  await arrives(() => textsIn(mate.sent()[0] ?? "")).toEqual(["One."]);
  delivery.stop();
});
