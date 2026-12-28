import type { AgentTabInfo } from "pomade-kit/protocol";
import { describe, expect, it } from "vitest";

import type { TaskRow } from "../tasks/api.ts";
import { taskRecord } from "../tasks/record.fixture.ts";
import { CALLER_REFUSALS, whoCalls } from "./whoCalls.ts";

const GROUP = "g-quiz";
const tab = (tabId: string, projectId: string): AgentTabInfo => ({ tabId, projectId, agentId: "claude", sessionId: `s-${tabId}`, title: "", titleSource: "default", state: "working", openedByApp: false }) as unknown as AgentTabInfo;
const MATE = tab("tab-mate", "__workspace__");
const CREWMATE = tab("tab-crew", "quizlab");
const OWNERS = tab("tab-own", "quizlab");
const TABS = [MATE, CREWMATE, OWNERS];
const callerIn = ({ tabId, projectId }: AgentTabInfo) => ({ tabId, projectId });

const rowOf = (key: string, projectId: string): TaskRow => ({ key, id: key, path: key, projectId, status: "ok" }) as TaskRow;
const ROWS = [rowOf("QUIZ-1", "quizlab"), rowOf("SHOP-1", "shop")];

const who = whoCalls({
  ownTask: ({ tabId }) => (tabId === CREWMATE.tabId ? { folder: "f", task: taskRecord() } : undefined),
  mateOf: ({ tabId }) => (tabId === MATE.tabId ? GROUP : undefined),
  index: { named: (ref) => ROWS.filter(({ key }) => key === ref) },
  groupOfTask: ({ projectId }) => (projectId === "quizlab" ? GROUP : "g-shop"),
  group: () => Promise.resolve({ id: GROUP, name: "Quiz", projects: [{ id: "quizlab", name: "QuizLab", root: "quizlab" }, { id: "bakery", name: "Bakery", root: "bakery" }] } as never),
  ownersWords: (_group, from) => (from === "message:1" ? ({ words: "Leave it." } as never) : `There is no message "${from}".`),
});
const admit = (from: AgentTabInfo, params: Record<string, unknown>, makes = false) => who.admit(callerIn(from), TABS, params, makes);

describe("who calls", () => {
  it("is told by the session in the caller's tab, whatever the call says of itself", () => {
    expect(TABS.map((each) => who.of(callerIn(each), TABS))).toEqual([{ is: "mate", groupId: GROUP }, { is: "crewmate" }, { is: "other" }]);
    expect(who.of({ tabId: OWNERS.tabId, projectId: "__workspace__" }, TABS)).toEqual({ is: "other" });
  });

  it("a crewmate makes and changes no task and steers nobody", async () => {
    expect(await admit(CREWMATE, { title: "More" }, true)).toEqual({ ok: false, refusal: CALLER_REFUSALS.crewmate });
    expect(await admit(CREWMATE, { task: "QUIZ-1" })).toEqual({ ok: false, refusal: CALLER_REFUSALS.crewmate });
    expect(who.steerRefusal({ is: "crewmate" }, ROWS[0])).toBe(CALLER_REFUSALS.crewmate);
  });

  it("a Group Leader makes a task in a project of its group that it names, by id or name", async () => {
    expect(await admit(MATE, { title: "x", project: "quizlab" }, true)).toMatchObject({ ok: true, projectId: "quizlab", params: { title: "x" }, agent: { tabId: "tab-mate", sessionId: "s-tab-mate", mateOf: GROUP } });
    expect(await admit(MATE, { title: "x", project: "bakery " }, true)).toMatchObject({ ok: true, projectId: "bakery" });
    expect(await admit(MATE, { title: "x", project: "BAKERY" }, true)).toMatchObject({ ok: true, projectId: "bakery" });
    expect(await admit(MATE, { title: "x" }, true)).toMatchObject({ ok: false, refusal: expect.stringContaining("quizlab (QuizLab), bakery (Bakery)") as string });
    expect(await admit(MATE, { title: "x", project: "shop" }, true)).toMatchObject({ ok: false, refusal: expect.stringContaining('"shop" is no project of your group') as string });
  });

  it("a Group Leader touches its own group's tasks alone, in every field that names one", async () => {
    expect(await admit(MATE, { task: "QUIZ-1" })).toMatchObject({ ok: true });
    for (const params of [{ task: "SHOP-1" }, { task_id: "SHOP-1" }, { task: "QUIZ-1", blocked_by: ["QUIZ-1", "SHOP-1"] }, { from: "SHOP-1", to: "QUIZ-1" }, { from: "QUIZ-1", to: "SHOP-1" }, { task_id: "QUIZ-1", replaced_by: "SHOP-1" }, { task_id: "QUIZ-1", carried_by: ["SHOP-1"] }]) {
      expect(await admit(MATE, params), JSON.stringify(params)).toEqual({ ok: false, refusal: CALLER_REFUSALS.otherGroup("SHOP-1") });
    }
    expect(who.steerRefusal({ is: "mate", groupId: GROUP }, ROWS[1])).toBe(CALLER_REFUSALS.otherGroup("SHOP-1"));
    expect(who.steerRefusal({ is: "mate", groupId: GROUP }, ROWS[0])).toBeUndefined();
  });

  it("a Group Leader's word that the Owner said it counts only with a message or an answer Crew has", async () => {
    for (const claim of [{ captain_words: "Leave it." }, { confirm: true }]) {
      expect(await admit(MATE, { task_id: "QUIZ-1", ...claim })).toMatchObject({ ok: false, refusal: expect.stringContaining("counts only with `from`") as string });
      expect(await admit(MATE, { task_id: "QUIZ-1", ...claim, from: "message:9" })).toMatchObject({ ok: false, refusal: expect.stringContaining('There is no message "message:9"') as string });
      expect(await admit(MATE, { task_id: "QUIZ-1", ...claim, from: "message:1" })).toMatchObject({ ok: true, params: { task_id: "QUIZ-1", ...claim } });
    }
  });

  it("the Owner's own agents act on any task and are asked for no proof, in the project they are in", async () => {
    expect(await admit(OWNERS, { task_id: "SHOP-1", confirm: true, captain_words: "Leave it." })).toMatchObject({ ok: true });
    expect(await admit(OWNERS, { title: "x" }, true)).toMatchObject({ ok: true, projectId: "quizlab" });
    expect(await admit(OWNERS, { title: "x", project: "bakery" }, true)).toEqual({ ok: false, refusal: CALLER_REFUSALS.projectIsTheMates });
    expect(await admit(OWNERS, { task_id: "SHOP-1", from: "message:1" })).toEqual({ ok: false, refusal: CALLER_REFUSALS.fromIsTheMates });
    expect(await admit(OWNERS, { from: "SHOP-1", to: "QUIZ-1" })).toMatchObject({ ok: true, params: { from: "SHOP-1", to: "QUIZ-1" } });
    expect(who.steerRefusal({ is: "other" }, ROWS[1])).toBeUndefined();
  });
});
