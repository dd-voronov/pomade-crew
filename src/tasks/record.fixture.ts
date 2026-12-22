// A task as the tests have it: at work, with its crewmate in the tab `tab-2`.

import { TASK_FORMAT, type TaskRecord } from "./record.ts";

export const NOW = Date.UTC(2026, 0, 5, 10);

export const taskRecord = (fields: Partial<TaskRecord> = {}): TaskRecord => ({
  format: TASK_FORMAT,
  id: "0a1b2c3d",
  key: "QUIZ-1",
  seq: 1,
  projectId: "quizlab",
  title: "Add a timer",
  intent: { goal: "A question closes after 30 seconds.", userWords: "Give them a clock!" },
  rigor: "standard",
  delivery: "local-only",
  status: "active",
  repoDir: "quizlab",
  worktreeDir: "quizlab/.pomade/worktrees/quizlab/inf-add-a-timer-0a1b",
  branch: "crew/add-a-timer-0a1b",
  crewmate: { agentId: "claude", tabId: "tab-2", sessionId: "c-1" },
  createdAt: NOW,
  updatedAt: NOW,
  startedAt: NOW,
  ...fields,
});
