// The index entries of the job wakes (`jobWakes`), with made-up facts each renders from.

import type { JobFacts } from "../../ported/core/orchestrator/jobWakes.ts";
import type { FamilyIndex } from "../types.ts";

const task = { id: "task-12", title: "Score quizzes by difficulty" };

export const jobWakes: FamilyIndex<JobFacts> = {
  "job-bound": {
    receiver: "first mate",
    occasion:
      "A crewmate's background job ran past its bound and no longer counts as the task moving.",
    step: 9,
    sample: {
      kind: "job-bound",
      task,
      jobId: "job-1",
      command: "npm run build",
      runMs: 7_200_000,
    },
  },
  "check-back-bound": {
    receiver: "first mate",
    occasion: "A check-back a crewmate set with nothing running stood past the bound a job has.",
    step: 9,
    sample: {
      kind: "check-back-bound",
      task,
      waitingFor: "the quiz import to finish",
      setMs: 7_200_000,
      dueMs: 600_000,
    },
  },
  "timed-wait-over": {
    receiver: "crewmate",
    occasion: "A timed wait on an active task came due, or the event it waited for came.",
    step: 8,
    sample: {
      kind: "timed-wait-over",
      reason: "the quiz import should be done",
    },
  },
  "check-back-ask": {
    receiver: "crewmate",
    occasion: "A crewmate's turn ended with a background job running and no check-back named.",
    step: 8,
    sample: {
      kind: "check-back-ask",
      command: "npm test",
      runMs: 300_000,
      boundMs: 3_600_000,
    },
  },
  "job-exit": {
    receiver: "first mate or crewmate",
    occasion: "A background job finished, or never exited because its run or client ended first.",
    step: 8,
    sample: {
      kind: "job-exit",
      to: "crewmate",
      jobId: "job-2",
      command: "npm test",
      exitCode: 0,
      durationMs: 95_000,
      tail: "42 tests passed",
    },
  },
  "heavy-run-quiet": {
    receiver: "crewmate",
    occasion:
      "A crewmate's heavy run used almost no processor for ten minutes while other runs waited in its line.",
    step: "none",
    sample: {
      kind: "heavy-run-quiet",
      label: "Nora's laptop",
      hold: "run-1",
      demand: { cpu: 4, memoryBytes: 8 * 1024 ** 3 },
      quietMs: 600_000,
      runningMs: 1_200_000,
      waiting: 2,
    },
  },
  "crew-memory": {
    receiver: "crewmate",
    occasion:
      "The system held or stopped a crewmate's programs at the crew's memory ceiling on a Linux computer.",
    step: "none",
    sample: {
      kind: "crew-memory",
      label: "build-box",
      event: "stopped",
      program: "node",
      memoryBytes: 6 * 1024 ** 3,
      ceilingBytes: 8 * 1024 ** 3,
    },
  },
};
