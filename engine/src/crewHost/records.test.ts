import { CardStore } from "@core/storage/cardStore";
import { seedTask } from "@core/tasks/seedTask";
import { TaskService } from "@core/tasks/taskService";
import { seedProject } from "@core/workspace/seedProject";
import { describe, expect, it } from "vitest";
import { freshDatabase } from "../../tests/helpers/database";
import { crewRecords } from "./records";

function world() {
  const db = freshDatabase();
  seedProject(db, { id: "r1", name: "shop", path: "/work/shop", delivery: "direct-pr", addedAt: 1 });
  const tasks = new TaskService({
    db,
    repos: { get: () => ({ delivery: "direct-pr" as const }) },
    strict: true,
  });
  return { db, tasks, records: crewRecords({ tasks, recordDatabase: db }) };
}
const intent = { goal: "A flat fee", userWords: "one price for all please" };

describe("the records of the crew's work for its files", () => {
  it("gives a task whole: what was asked, how it goes, its sessions and what happened", () => {
    const { tasks, records } = world();
    seedTask(tasks, { id: "aaaaaaaa", title: "First", repoId: "r1", status: "queued" });
    seedTask(tasks, {
      id: "bbbbbbbb",
      title: "Shipping fee",
      prompt: "The brief.",
      repoId: "r1",
      status: "running",
      intent,
      difficulty: "medium",
      model: { provider: "anthropic", id: "claude-sonnet-5" },
      repoDir: "/work/shop",
      worktreeDir: "/copies/b",
      branch: "crew/fee",
      blockedBy: ["aaaaaaaa"],
      outcome: "It is in.",
    });
    for (const file of ["s-1", "s-2"])
      tasks.turns.setSessionFile("bbbbbbbb", file, {
        file,
        computer: null,
        device_id: null,
        provider: "anthropic",
        model: null,
        account_id: null,
        began: "start",
      });
    expect(records.tasks()).toEqual(expect.arrayContaining(["aaaaaaaa", "bbbbbbbb"]));
    const task = records.task("bbbbbbbb");
    expect(task).toMatchObject({
      ...intent,
      title: "Shipping fee",
      prompt: "The brief.",
      project: "r1",
      status: "active",
      level: "medium",
      model: expect.stringContaining("claude-sonnet-5"),
      delivery: "direct-pr",
      worktreeDir: "/copies/b",
      branch: "crew/fee",
      waitsOn: ["aaaaaaaa"],
      sessions: ["s-1", "s-2"],
    });
    expect(task?.events.map(({ kind }) => kind)).toEqual(
      expect.arrayContaining(["created", "dispatched", "report"]),
    );
    expect(task).not.toHaveProperty("closedAt");
    tasks.close("bbbbbbbb", { status: "done", reason: "settled", actor: "host" });
    expect(records.task("bbbbbbbb")).toMatchObject({ status: "done", closedAt: expect.any(Number) });
  });

  it("gives no question of the captain's, and nothing for a task that is not there", () => {
    const { tasks, records } = world();
    seedTask(tasks, { id: "cccccccc", title: "Why?", status: "queued", kind: "question" });
    expect(records.task("cccccccc")).toBeUndefined();
    expect(records.task("dddddddd")).toBeUndefined();
  });

  it("names every card, with when it closed", () => {
    const { db, records } = world();
    const cards = new CardStore(db);
    const card = { author: "crewmate", priority: 30, title: "Fee?", meta: "", body: "", actions: [], status: "ready", createdAt: 1 } as const;
    cards.upsert({ ...card, id: "card-b-1", taskId: "bbbbbbbb", actions: [] });
    cards.upsert({ ...card, id: "card-fm-2", author: "firstmate", actions: [] });
    cards.resolve("card-fm-2", "ok");
    expect(records.cards()).toEqual(
      expect.arrayContaining([
        { id: "card-b-1", task: "bbbbbbbb" },
        { id: "card-fm-2", closedAt: expect.any(Number) },
      ]),
    );
  });

  it("tells of each change once it is saved, and of a task that is gone", () => {
    const { tasks, records } = world();
    const heard: unknown[] = [];
    const end = records.onChange((change) =>
      heard.push({ ...change, there: change.tasks.map((id) => records.task(id) !== undefined) }),
    );
    seedTask(tasks, { id: "aaaaaaaa", title: "First", repoId: "r1", status: "queued" });
    expect(heard.at(-1)).toEqual({ tasks: ["aaaaaaaa"], removed: [], all: false, there: [true] });
    tasks.archive.discardFailedSpawn("aaaaaaaa");
    expect(heard.at(-1)).toMatchObject({ tasks: [], removed: ["aaaaaaaa"] });
    end();
    const before = heard.length;
    seedTask(tasks, { id: "bbbbbbbb", title: "Second", repoId: "r1", status: "queued" });
    expect(heard).toHaveLength(before);
  });
});
