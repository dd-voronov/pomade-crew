/**
 * The documents a brief names (`briefDocuments.ts`): who is asked for them,
 * who is not, and whose brief they stand in. The host is a stand-in that
 * knows which files are there; what it makes of the files is Crew's.
 */
import { join } from "node:path";
import type { WorkShapeAsk } from "@shared/routingPolicy";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  fakeCrewmate,
  fakeCrewTimersEachTest,
  intentOf,
  setup,
  tick,
} from "../../../tests/helpers/crewHarness";
import { firstmateSeat, toolsCrew } from "../../../tests/helpers/firstmateTools";
import type { HostDocumentPlaces } from "../host";
import { seedTask } from "../tasks/seedTask";
import { seedProject } from "../workspace/seedProject";
import { nameHostDocuments } from "./briefDocuments";
import { checkPlanDeclaration } from "./planStarts";

fakeCrewTimersEachTest();

const ASKED = "Name in documents the files its crewmate must read for this work";
const there = new Set(["docs/a.md", "docs/b.md"]);
const check = vi.fn((named: readonly string[], _: HostDocumentPlaces, mayCome: boolean) => {
  const notYet = named.filter((name) => !there.has(name));
  return notYet.length && !mayCome
    ? { refused: `${notYet[0]} is not there.` }
    : { documents: [...named], notYet };
});
const brief = vi.fn(
  (documents: readonly string[], _: HostDocumentPlaces, nameOnly?: boolean) =>
    `HANDED OVER${nameOnly ? " BY NAME" : ""}: ${documents.join(", ") || "none"}`,
);

beforeEach(() => {
  check.mockClear();
  brief.mockClear();
  nameHostDocuments({ check, brief });
});
afterEach(() => nameHostDocuments(undefined));

const project = (h: Pick<ReturnType<typeof toolsCrew>, "db" | "paths">) =>
  seedProject(h.db, {
    id: "meter",
    name: "meter",
    path: join(h.paths.fleetDir, "meter"),
    setupKind: "init",
  });

describe("the first mate's tools", () => {
  async function seat() {
    const crew = toolsCrew();
    project(crew);
    const { tools, tasks } = await firstmateSeat(crew);
    const run = async (name: string, params: Record<string, unknown>) => {
      const tool = tools.find((each) => each.name === name);
      if (!tool) throw new Error(`the first mate has no ${name}`);
      return (await tool.run(params as never)).text;
    };
    return { tasks, run };
  }
  const ASK = {
    title: "Fix the meter",
    goal: "The meter reads right",
    user_words: "fix the meter",
    repo_id: "meter",
  };

  it("start and file nothing on a brief that says nothing of documents, and say in one sentence what to add", async () => {
    const { tasks, run } = await seat();
    for (const tool of ["spawn_crewmate", "create_task"]) {
      const text = await run(tool, ASK);
      expect(text).toContain(ASKED);
      expect(text.slice(text.indexOf("Name in"))).toMatch(/^[^.]*\.$/);
      expect(tasks.list()).toEqual([]);
    }
  });

  it("keep what is named, and that nothing is needed", async () => {
    const { tasks, run } = await seat();
    await run("create_task", { ...ASK, documents: ["docs/a.md"] });
    await run("create_task", { ...ASK, title: "Look at the meter", documents: [] });
    expect(tasks.list().map((row) => row.shape?.documents).sort()).toEqual([[], ["docs/a.md"]]);
  });

  it("refuse a file that is not there for work that is ready, and only say so for work that waits", async () => {
    const { tasks, run } = await seat();
    expect(
      await run("create_task", {
        ...ASK,
        documents: ["gone.md"],
        start_policy: "when-ready",
        blocked_by: [],
      }),
    ).toContain("Nothing was filed. gone.md is not there.");
    expect(tasks.list()).toEqual([]);
    expect(await run("create_task", { ...ASK, documents: ["gone.md"] })).toContain(
      "Not there yet: gone.md.",
    );
    expect(tasks.list()[0]?.shape?.documents).toEqual(["gone.md"]);
  });

  it("change them before the work starts, and not after", async () => {
    const { tasks, run } = await seat();
    await run("create_task", { ...ASK, documents: [] });
    const row = tasks.list()[0];
    expect(await run("update_task", { task: row?.key, documents: ["docs/b.md"] })).toContain(
      "documents docs/b.md",
    );
    expect(tasks.get(row?.id ?? "")?.shape?.documents).toEqual(["docs/b.md"]);
    expect(await run("update_task", { task: row?.key, documents: ["later.md"] })).toContain(
      "Not there yet: later.md.",
    );
    seedTask(tasks, { id: "busy", title: "At work", status: "running" });
    expect(await run("update_task", { task: "busy", documents: ["docs/b.md"] })).toContain(
      "only change on open work that has not started",
    );
  });

  it("ask nobody where the host hands nothing over", async () => {
    nameHostDocuments(undefined);
    const { tasks, run } = await seat();
    await run("create_task", ASK);
    expect(tasks.list()).toHaveLength(1);
  });
});

describe("the brief", () => {
  const started = async (shape?: WorkShapeAsk) => {
    const sessions = [fakeCrewmate(), fakeCrewmate()];
    const h = setup(sessions[0] as (typeof sessions)[0], { crewmates: sessions.slice(1) });
    const { taskId } = await h.supervisor.intake.commission({
      title: "Fix the meter",
      intent: intentOf("fix the meter"),
      ...(shape ? { shape } : {}),
    });
    await tick();
    return { ...h, sessions, taskId, text: sessions[0]?.promptCalls[0] ?? "" };
  };

  it("holds the documents, or that there are none", async () => {
    expect((await started({ documents: ["docs/a.md"] })).text).toContain("HANDED OVER: docs/a.md");
    expect((await started({ documents: [] })).text).toContain("HANDED OVER: none");
  });

  it("says nothing of them for a task on whose record nobody did, and it starts", async () => {
    const { text } = await started();
    expect(text).toContain("fix the meter");
    expect(text).not.toContain("HANDED OVER");
  });

  it("of a follow-up holds what the crewmate that filed it named", async () => {
    const h = await started({ documents: [] });
    const file = (documents?: string[]) =>
      h.specs[0]?.onFollowup?.({
        title: "Mend the clock",
        goal: "The clock runs",
        why: "It stops",
        ...(documents ? { documents } : {}),
      });
    await expect(Promise.resolve().then(() => file())).rejects.toThrow(ASKED);
    await expect(Promise.resolve().then(() => file(["gone.md"]))).rejects.toThrow("is not there");
    await file(["docs/b.md"]);
    const row = h.tasks.list().find(({ title }) => title === "Mend the clock");
    await h.supervisor.starts.startQueuedNow(row?.key ?? "");
    await tick();
    expect(h.sessions[1]?.promptCalls[0]).toContain("HANDED OVER: docs/b.md");
  });

  it("of a follow-up filed before anybody was asked goes on with no question", async () => {
    const h = await started();
    const { record } = h.tasks.fileFollowup({
      id: "old",
      originId: h.taskId,
      title: "Mend the clock",
      goal: "The clock runs",
      why: "It stops",
      prompt: "Goal: the clock runs",
    });
    await h.supervisor.starts.startQueuedNow(record.key);
    await tick();
    expect(h.sessions[1]?.promptCalls[0]).toContain("the clock runs");
    expect(h.sessions[1]?.promptCalls[0]).not.toContain("HANDED OVER");
  });
});

describe("a plan card", () => {
  const declare = (documents?: string[]) => {
    const h = setup(fakeCrewmate());
    project(h);
    const plan = seedTask(h.tasks, {
      id: "plan",
      title: "Plan the meter",
      status: "completed",
      repoId: "meter",
      shape: { kind: "plan", deliverable: "answer" },
    });
    return () =>
      checkPlanDeclaration({ tasks: h.tasks, repos: h.repos }, plan.id, true, {
        body: "<p>The plan.</p>",
        planParts: [
          {
            id: "gauge",
            title: "Build the gauge",
            goal: "The gauge shows",
            kind: "implement",
            needs: [],
            ...(documents ? { documents } : {}),
          },
        ],
      });
  };

  it("is refused while a part says nothing of documents, and may name what another part writes", () => {
    expect(declare()).toThrow(`part gauge says nothing of documents. ${ASKED}`);
    expect(declare([])).not.toThrow();
    expect(declare(["docs/written-by-another-part.md"])).not.toThrow();
    expect(check.mock.lastCall?.[1].project).toMatch(/meter$/);
  });
});
