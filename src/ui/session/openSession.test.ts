import { describe, expect, it, vi } from "vitest";

import { parseRoute } from "../core/routes";
import { foundTab, sessionOf, sessionOpener, sessionPlace, sessionPopup, sessionPopupKey, sessionTab } from "./openSession";

const PROJECT = { id: "quizlab", name: "QuizLab" };
const CREWMATE = { groupId: "g-quiz", lane: "t-1", title: "Theme toggle", project: PROJECT };
const VIEW = sessionPopup(CREWMATE, "Quiz");

describe("the popup of a session", () => {
  it("is named by whose session it is, and read back", () => {
    for (const key of [{ groupId: "g-quiz", lane: "t-1" }, { groupId: "g-quiz", lane: "firstmate", past: "c-2" }]) expect(sessionOf(sessionPopupKey(key))).toEqual(key);
    expect(sessionOf("file:a.md")).toBeUndefined();
  });

  it("leads to one tab in the project, whose route is that session", () => {
    expect(VIEW).toMatchObject({ title: "QuizLab · Theme toggle", label: "Session", page: { tab: { projectId: "quizlab", title: "Theme toggle" } } });
    const route = VIEW.page && "tab" in VIEW.page ? VIEW.page.tab.route : undefined;
    expect(parseRoute(route ?? "")).toEqual({ page: "session", key: { groupId: "g-quiz", lane: "t-1" } });
  });

  it("is that same tab when Pomade knows only the Claude session", () => {
    const found = { status: "ok", key: { groupId: "g-quiz", lane: "t-1" }, title: "Theme toggle", project: PROJECT } as const;
    expect(VIEW.page).toEqual({ tab: foundTab(found) });
    const past = foundTab({ status: "ok", key: { groupId: "g-quiz", lane: "firstmate", past: "c-2" }, title: "Quiz", project: null });
    expect(past).toMatchObject({ title: "Quiz · Group Leader", projectId: "__workspace__" });
    expect(parseRoute(past.route)).toEqual({ page: "session", key: { groupId: "g-quiz", lane: "firstmate", past: "c-2" } });
    expect(parseRoute("session-of/c-9")).toEqual({ page: "session-of", session: "c-9" });
  });

  it("has no page for a Group Leader, who has no project", () => {
    const view = sessionPopup({ groupId: "g-quiz", lane: "firstmate" }, "Quiz");
    expect([view.title, view.page]).toEqual(["Quiz · Group Leader", undefined]);
  });

  it("is the tab of the Group Leader that was left open, under the process's name for it", () => {
    const [key, route] = ["session:g-quiz:firstmate", "session/g-quiz%2Ffirstmate"];
    expect(sessionOf(key)).toEqual({ groupId: "g-quiz", lane: "firstmate" });
    expect(parseRoute(route)).toEqual({ page: "session", key: { groupId: "g-quiz", lane: "firstmate" } });
    expect(sessionTab({ groupId: "g-quiz", lane: "firstmate" }, "Quiz")).toMatchObject({ key, route });
  });

  it("opens by itself, or beside what is open", () => {
    expect(sessionPlace({ main: null }, VIEW)).toEqual({ main: VIEW });
    expect(sessionPlace({ main: VIEW }, VIEW)).toEqual({ main: VIEW });
    expect(sessionPlace({ main: { kind: "card", key: "card:c" } }, VIEW)).toEqual({ beside: VIEW });
  });
});

it("asks for the name of a task it was not told, and says when Pomade refuses", async () => {
  const call = vi.fn(() => Promise.resolve({ status: "ok", title: "Theme toggle", project: PROJECT }));
  const open = vi.fn();
  const tell = vi.fn();
  const openSession = sessionOpener({
    host: { apps: { call } } as never,
    group: "Quiz",
    now: () => ({ main: null }) as never,
    ask: (does) => {
      void does({ open } as never);
      return Promise.resolve("invalid-params");
    },
    openBeside: () => Promise.resolve(undefined),
    tell,
  });
  await openSession({ groupId: "g-quiz", lane: "t-1" });
  expect(open).toHaveBeenCalledWith({ main: VIEW });
  expect(tell).toHaveBeenCalledTimes(1);
});
