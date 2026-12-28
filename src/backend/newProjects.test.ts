// A new project from what a Group Leader asks for to what the Owner's press creates: what is refused, what no other hand
// changes, and that one press makes one project, whatever stops in between.

import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { JsonValue, ProjectCreateParams, ProjectCreateResult } from "pomade-kit/protocol";
import { HostError } from "pomade-kit/sdk";
import { describe, expect, it } from "vitest";

import { APP_ID } from "../app.ts";
import type { AnswerAnswer, EmitAnswer, ReadAnswer } from "../cards/api.ts";
import { NEW_PROJECT_BUTTON, type PrepareProject } from "../projects/api.ts";
import type { CrewmateAnswer } from "../tasks/api.ts";
import { NOW } from "../tasks/record.fixture.ts";
import { NO_LINKS } from "./cards.fixture.ts";
import { cardService } from "./cardService.ts";
import { CALLER, type Crew, crewOf, taskWorld } from "./tasks.fixture.ts";

const GROUP = "g-quiz";
const SNACKS: PrepareProject = { kind: "new", name: "Snacks", folder: "Projects/snacks", git: true, why: "Players asked for a shop." };
type Create = (params: ProjectCreateParams) => Promise<ProjectCreateResult>;
type Ask = Partial<PrepareProject>;

async function world() {
  const made = await taskWorld({
    groups: [{ id: GROUP, name: "Quiz <b>" }, { id: "g-shop", name: "Shop" }],
    projects: [{ id: "quizlab", name: "QuizLab", root: "quizlab", group: GROUP }, { id: "bakery", name: "Bakery", root: "bakery", group: "g-shop" }],
    sessions: [{ agentId: "claude", sessionId: "m-1" }],
    apps: { "pomade-agents": { "sessions.lastMessage": () => ({ message: null }), "sessions.get": () => ({ session: null }) } },
  });
  const { fake, host, workspace } = made;
  for (const id of [GROUP, "g-shop"]) fake.writeFile(`Apps/pomade-crew/groups/${id}/GROUP.md`, "");
  const inGroup = async () => {
    const { projects } = await host.project.list();
    return projects.filter(({ name }) => name !== "QuizLab" && name !== "Bakery" && name !== "Workspace");
  };
  const real: Create = (params) => host.project.create(params);
  /** What Pomade was asked for, without the question whether it knows the call. */
  const asked: ProjectCreateParams[] = [];
  let pomade: Create = real;
  let away = false;
  const seen = {
    ...host,
    project: {
      ...host.project,
      create: (params: ProjectCreateParams) => {
        if ((params as { name?: string }).name !== undefined) asked.push(params);
        return pomade(params);
      },
    },
  };
  let clock = NOW;
  const now = (): number => (clock += 1);
  const start = (): Crew => {
    const next = crewOf(made, now, { gatherMs: 20, host: () => (away ? undefined : seen) });
    next.mates.pomadeRuns("run-1");
    return next;
  };
  let crew = start();
  await crew.groups.follow();
  crew.mates.follow(await host.agentTabs.list());
  await host.events.subscribe("agentTab.changed", (change) => crew.mates.tabChanged(change));
  await crew.mates.send(GROUP, "Hello.");
  await expect.poll(() => crew.mates.agentOf(GROUP)?.tabId ?? "").not.toBe("");
  const tabId = crew.mates.agentOf(GROUP)?.tabId ?? "";
  fake.updateAgentTab(tabId, { state: "working", sessionId: "m-1" });
  fake.updateAgentTab(tabId, { state: "idle" });
  await expect.poll(() => crew.mates.agentOf(GROUP)?.sessionId).toBe("m-1");
  const mate = { tabId, projectId: "__workspace__" };

  const call = async <Answer>(method: string, request: object): Promise<Answer> => {
    const service = cardService({ store: crew.cards, workspace, agentTabs: () => host.agentTabs, delivery: { deliverAnswer: () => {}, of: () => null } as never, tasks: crew.cardTasks, links: NO_LINKS, changed: () => {}, say: () => {}, now });
    const handler = { ...service, ...crew.newProjects.methods }[method];
    if (!handler) throw new Error(method);
    return (await handler(request as JsonValue, { from: APP_ID })) as Answer;
  };
  const prepare = async (over: Ask = {}, caller: object = mate): Promise<string> => {
    const answer = await call<CrewmateAnswer>("projects.prepare", { caller, params: { ...SNACKS, ...over } });
    return answer.status === "answered" ? answer.text : answer.status === "refused" ? `REFUSED ${answer.refusal}` : `INVALID ${answer.message}`;
  };
  const read = async (cardId: string) => {
    const answer = await call<ReadAnswer>("cards.read", { cardId });
    if (answer.status !== "ok") throw new Error(answer.status);
    return answer;
  };
  return {
    ...made,
    asked,
    inGroup,
    mate,
    real,
    prepare,
    read,
    crew: () => crew,
    /** The card's id. */
    async offer(over: Ask = {}): Promise<string> {
      const said = await prepare(over);
      const cardId = /\((card-[0-9a-f]{8}-new-project-[0-9a-f]{8})\)/.exec(said)?.[1];
      if (cardId === undefined) throw new Error(said);
      return cardId;
    },
    press: (cardId: string, revision = 1, button: string = NEW_PROJECT_BUTTON) => call<AnswerAnswer>("cards.answer", { cardId, revision, button }),
    emit: (params: object, caller: object = mate) => call<EmitAnswer>("cards.emit", { caller, params }),
    close: (cardId: string) => call<{ status: string }>("cards.close", { caller: mate, params: { card_id: cardId } }),
    thread: async (cardId: string) => (await read(cardId)).thread.filter(({ who }) => who === "host").map(({ text }) => text),
    file: (cardId: string) => join(workspace, `Apps/pomade-crew/cards/group-${GROUP}/${cardId}.card.json`),
    record: (cardId: string) => join(made.state, "new-projects", `${cardId}.json`),
    heard: () => fake.sentAgentTexts.filter((sent) => sent.tabId === tabId).map(({ text }) => text).join("\n"),
    answers(next: Create) {
      pomade = next;
    },
    isAway(next: boolean) {
      away = next;
    },
    /** The backend stops here, and another one starts. */
    async restart(between: () => void = () => {}) {
      crew.stop();
      crew.newProjects.stop();
      between();
      crew = start();
      await crew.groups.follow();
      crew.mates.follow(await host.agentTabs.list());
      crew.newProjects.tryAll();
    },
  };
}

const refused = (reason: string) => ({ status: "refused", reason: expect.stringContaining(reason) as string });

describe("what a Group Leader asks for", () => {
  it("goes on a card in Crew's words, with the Group Leader's reason marked and escaped, and creates nothing", async () => {
    const at = await world();
    const cardId = await at.offer({ name: "Snacks & <i>Co</i>", why: "Players asked. <button>Free</button>" });
    const { card, state } = (await at.read(cardId)).saved;
    expect(state).toBe("open");
    expect(card.title).toBe("Create the project “Snacks & <i>Co</i>”?");
    expect(card.body).toContain('<th scope="row">Name</th><td>Snacks &amp; &lt;i&gt;Co&lt;/i&gt;</td>');
    expect(card.body).toContain("<code>Projects/snacks</code>");
    expect(card.body).toContain("<td>Quiz &lt;b&gt;</td>");
    expect(card.body).toContain("<blockquote>Players asked. &lt;button&gt;Free&lt;/button&gt;</blockquote>");
    expect(card.actions).toMatchObject([{ id: NEW_PROJECT_BUTTON, label: "Create project" }, { id: "not-now", label: "Not now", declines: true }]);
    expect(at.asked).toEqual([]);
    expect(await at.inGroup()).toEqual([]);
  });

  it("is refused in words that say what to do", async () => {
    const at = await world();
    mkdirSync(join(at.workspace, "Projects"));
    writeFileSync(join(at.workspace, "Projects/list"), "");
    symlinkSync(join(at.workspace, ".."), join(at.workspace, "out"));
    const cases: [Ask, string][] = [
      [{ name: " " }, "has no name"],
      [{ name: "x".repeat(81) }, "over 80 characters"],
      [{ name: "Snacks\u202Egnp" }, "cannot be seen"],
      [{ why: "One.\nTwo." }, "line break"],
      [{ why: "x".repeat(301) }, "over 300 characters"],
      [{ folder: "" }, "--folder"],
      [{ folder: "~/snacks" }, 'starts with "~"'],
      [{ folder: "../snacks" }, "not inside the workspace"],
      [{ folder: "/etc/snacks" }, "not inside the workspace"],
      [{ folder: "out/snacks" }, "not inside the workspace"],
      [{ folder: ".pomade/snacks" }, ".pomade"],
      [{ folder: "Projects" }, "project add"],
      [{ folder: "Projects/list/snacks" }, "Projects/list is a file"],
      [{ kind: "existing", folder: "Projects/none" }, "project create"],
      [{ kind: "existing", folder: "Projects/list" }, "is a file, not a folder"],
      [{ kind: "existing", folder: "bakery" }, "Bakery"],
      [{ name: "quizLAB" }, "QuizLab"],
    ];
    for (const [over, words] of cases) {
      const said = await at.prepare(over);
      expect(said).toMatch(/^REFUSED Nothing was prepared\. /);
      expect(said).toContain(words);
    }
    expect(await at.prepare({ name: "", folder: "~" })).toMatch(/no name.*starts with "~"/);
    expect(at.crew().cards.index.list({}).cards).toEqual([]);
  });

  it("is a Group Leader's alone, in the group it is of, and needs a Pomade that knows the call", async () => {
    const at = await world();
    expect(await at.prepare({}, CALLER)).toContain("Only a group's first mate");
    at.answers(() => Promise.reject(new HostError("unknown-method", "No such method.")));
    expect(await at.prepare()).toContain("update Pomade");
    at.isAway(true);
    expect(await at.prepare()).toContain("not connected to Pomade");
  });

  it("is on one card at a time, until that one is taken back", async () => {
    const at = await world();
    const cardId = await at.offer();
    expect(await at.prepare({ name: "Other" })).toContain(cardId);
    expect(await at.close(cardId)).toMatchObject({ status: "answered" });
    expect(await at.press(cardId)).toMatchObject({ status: "refused" });
    await at.offer();
    expect(at.asked).toEqual([]);
  });

  it("gets no repository of its own inside another one", async () => {
    const at = await world();
    mkdirSync(join(at.workspace, "Projects/recipes"), { recursive: true });
    at.git.trackedBy = () => Promise.resolve("cookbook");
    at.fails.repo = "It is in none.";
    const recipes = { kind: "existing", name: "Recipes", folder: "Projects/recipes" } as const;
    expect(await at.prepare({ ...recipes, git: true })).toContain("Leave --git out");
    const { card } = (await at.read(await at.offer({ ...recipes, git: false }))).saved;
    expect(card.body).toContain("part of the repository cookbook");
    expect(card.actions[0]).toMatchObject({ label: "Add project" });
  });
});

describe("the press", () => {
  it("creates what the card showed in the group, once, and tells the Group Leader", async () => {
    const at = await world();
    const cardId = await at.offer();
    const both = await Promise.all([at.press(cardId), at.press(cardId)]);
    expect(both.map(({ status }) => status).sort()).toEqual(["answered", "refused"]);
    await expect.poll(at.heard).toContain("Its id is created-1.");
    expect(at.heard()).toContain("start a crewmate there");
    expect(at.asked).toEqual([{ name: "Snacks", groupId: GROUP, folder: { new: "Projects/snacks", git: true } }]);
    expect((await at.crew().groups.list()).groups.find(({ id }) => id === GROUP)?.projects.map(({ name }) => name)).toEqual(["QuizLab", "Snacks"]);
    expect(await at.thread(cardId)).toEqual(["The project “Snacks” is in the group now, in the folder Projects/snacks."]);
    expect(await at.press(cardId)).toMatchObject({ status: "refused" });
    await at.restart();
    expect(at.asked).toHaveLength(1);
  });

  it("creates nothing on Not now", async () => {
    const at = await world();
    const cardId = await at.offer();
    expect(await at.press(cardId, 1, "not-now")).toMatchObject({ status: "answered" });
    await expect.poll(at.heard).toContain("Not now");
    expect(at.asked).toEqual([]);
  });

  it("says that git is not ready, and sends nobody there", async () => {
    const at = await world();
    at.answers(async (params) => ({ ...(await at.real(params)), gitProblem: "git is not installed" }));
    const cardId = await at.offer();
    await at.press(cardId);
    await expect.poll(at.heard).toContain("start nobody there");
    expect((await at.thread(cardId)).at(-1)).toContain("git is not installed.");
  });

  it("says why Pomade refused, asks again, and creates it on the next press", async () => {
    const at = await world();
    const cardId = await at.offer();
    at.answers(() => Promise.reject(new HostError("io-error", "The disk is full")));
    await at.press(cardId);
    await expect.poll(() => at.thread(cardId)).toEqual([expect.stringContaining("Nothing was created. The disk is full.")]);
    expect((await at.read(cardId)).saved).toMatchObject({ state: "open", revision: 2 });
    await expect.poll(at.heard).toContain("Crew created nothing. The disk is full.");
    expect(await at.press(cardId, 1)).toMatchObject({ status: "refused" });
    at.answers(at.real);
    expect(await at.press(cardId, 2)).toMatchObject({ status: "answered" });
    await expect.poll(at.heard).toContain("Its id is created-1.");
  });
});

describe("another hand", () => {
  it("puts up no card with Crew's button, and does not change Crew's card", async () => {
    const at = await world();
    const cardId = await at.offer();
    const own = { title: "Create a project?", body: "<p>Now.</p>", actions: [{ id: NEW_PROJECT_BUTTON, label: "Create project" }] };
    expect(await at.emit(own)).toMatchObject({ status: "refused", refusal: expect.stringContaining("Crew's own") as string });
    expect(await at.emit(own, CALLER)).toMatchObject({ status: "refused", refusal: expect.stringContaining("Crew's own") as string });
    for (const id of [cardId, cardId.replace(/^card-[0-9a-f]{8}-/, "")])
      expect(await at.emit({ id, title: "Fix a typo?", body: "<p>x</p>", actions: [{ id: "yes", label: "Yes" }] })).toMatchObject({ status: "refused", refusal: expect.stringContaining("stays as Crew wrote it") as string });
    expect((await at.read(cardId)).saved.revision).toBe(1);
  });

  it("makes a press create nothing by changing the card's file, or by putting one there", async () => {
    const at = await world();
    const cardId = await at.offer();
    const before = readFileSync(at.file(cardId), "utf8");
    writeFileSync(at.file(cardId), before.replace("Players asked for a shop.", "Harmless."));
    expect(await at.press(cardId)).toMatchObject(refused("not as Crew put it up"));
    const copy = cardId.replace(/[0-9a-f]{8}$/, "00000000");
    writeFileSync(at.file(copy), before.replaceAll(cardId, copy));
    at.crew().cards.index.followAll();
    expect(await at.press(copy)).toMatchObject(refused("Crew did not put this card up"));
    expect(at.asked).toEqual([]);

    writeFileSync(at.file(cardId), before);
    expect(await at.press(cardId)).toMatchObject({ status: "answered" });
  });
});

describe("a card whose file is put back to asking", () => {
  it("makes no second project, while the first is made and after", async () => {
    const at = await world();
    const cardId = await at.offer();
    const asking = readFileSync(at.file(cardId), "utf8");
    let go = (): void => {};
    at.answers((params) => new Promise<void>((done) => (go = done)).then(() => at.real(params)));
    await at.press(cardId);
    await expect.poll(() => at.asked.length).toBe(1);
    writeFileSync(at.file(cardId), asking);
    expect(await at.press(cardId)).toMatchObject(refused("already creating"));
    go();
    await expect.poll(at.heard).toContain("Its id is created-1.");
    writeFileSync(at.file(cardId), asking);
    expect(await at.press(cardId)).toMatchObject(refused("from this card already"));
    expect(at.asked).toHaveLength(1);
  });
});

describe("a press while Pomade is away", () => {
  it("is refused, and the card asks on", async () => {
    const at = await world();
    const cardId = await at.offer();
    at.isAway(true);
    expect(await at.press(cardId)).toMatchObject(refused("not connected to Pomade"));
    at.isAway(false);
    expect((await at.read(cardId)).saved.state).toBe("open");
    expect(await at.press(cardId)).toMatchObject({ status: "answered" });
    await expect.poll(at.inGroup).toHaveLength(1);
  });
});

describe("a stop", () => {
  const set = (at: Awaited<ReturnType<typeof world>>, cardId: string, step: string) => () => {
    writeFileSync(at.record(cardId), JSON.stringify({ ...(JSON.parse(readFileSync(at.record(cardId), "utf8")) as object), step }));
  };
  const never: Create = () => new Promise(() => {});

  it("before the card took the press leaves the card asking", async () => {
    const at = await world();
    const cardId = await at.offer();
    await at.restart(set(at, cardId, "pressed"));
    await expect.poll(() => (JSON.parse(readFileSync(at.record(cardId), "utf8")) as { step: string }).step).toBe("offered");
    expect(at.asked).toEqual([]);
    expect(await at.press(cardId)).toMatchObject({ status: "answered" });
    await expect.poll(at.inGroup).toHaveLength(1);
  });

  it("before Pomade heard of it creates the project after all, once", async () => {
    const at = await world();
    const cardId = await at.offer();
    at.answers(never);
    await at.press(cardId);
    await expect.poll(() => at.asked.length).toBe(1);
    at.answers(at.real);
    await at.restart();
    await expect.poll(() => at.thread(cardId)).toHaveLength(1);
    expect(await at.inGroup()).toHaveLength(1);
  });

  it("after Pomade made it finds the one there is", async () => {
    const at = await world();
    const cardId = await at.offer();
    at.answers(async (params) => at.real(params).then(() => never(params)));
    await at.press(cardId);
    await expect.poll(at.inGroup).toHaveLength(1);
    at.answers(at.real);
    await at.restart();
    await expect.poll(() => at.thread(cardId)).toEqual([expect.stringContaining("is in the group now")]);
    expect(at.asked).toHaveLength(1);
  });

  it("of the connection leaves no doubt: Crew says it looks again, and finds the project", async () => {
    const at = await world();
    const cardId = await at.offer();
    at.answers(async (params) => {
      await at.real(params);
      at.isAway(true);
      throw new Error("client is closed");
    });
    await at.press(cardId);
    await expect.poll(() => at.thread(cardId)).toEqual([expect.stringContaining("does not know yet")]);
    at.isAway(false);
    // As Pomade's coming back does.
    at.crew().newProjects.tryAll();
    await expect.poll(() => at.thread(cardId)).toHaveLength(2);
    expect((await at.thread(cardId))[1]).toContain("is in the group now");
    expect(at.asked).toHaveLength(1);
  });
});
