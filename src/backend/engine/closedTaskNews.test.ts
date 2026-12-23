import { expect, test } from "vitest";

import { closedTaskNews } from "./closedTaskNews.ts";
import { fakeEngine } from "./engineCards.fixture.ts";

test("a line on a closed task may tell of kept work; other news, a task at work and another group do not", () => {
  const { running, tasks } = fakeEngine("g-shop");
  tasks["c31f0a96"] = { key: "SHOP-3", title: "A brand", project: "r-shop", closed: true, works: false };
  const tells = (channel: string, payload: unknown, group = "g-shop") => closedTaskNews([running], group, channel, payload);
  expect(tells("inf:event", { type: "task_event", taskId: "c31f0a96", kind: "note" })).toBe(true);
  expect(tells("inf:event", { type: "task_event", taskId: "9f2c1a7b", kind: "note" })).toBe(false);
  expect(tells("inf:event", { type: "task_event", taskId: "00000000" })).toBe(false);
  expect(tells("inf:event", { type: "repo_configured" })).toBe(false);
  expect(tells("inf:event", null)).toBe(false);
  expect(tells("inf:tasks", { type: "task_event", taskId: "c31f0a96" })).toBe(false);
  expect(tells("inf:event", { type: "task_event", taskId: "c31f0a96" }, "g-home")).toBe(false);
});
