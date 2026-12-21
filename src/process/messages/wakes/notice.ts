// The index entries of the notice wakes (`noticeWakes`), with made-up facts each renders from.

import type { NoticeFacts } from "../../ported/core/orchestrator/noticeWakes.ts";
import type { FamilyIndex } from "../types.ts";

const QUIZLAB = { id: "repo-1", name: "QuizLab" };
const QL_12 = {
  id: "task-12",
  key: "QL-12",
  title: "Add a timer to each quiz",
};
const SOURCE = {
  key: "card-1",
  kind: "card",
  at: 1_766_300_000_000,
  cardId: "card-1",
} as const;

export const noticeWakes: FamilyIndex<NoticeFacts> = {
  "correction-input": {
    receiver: "decision model",
    occasion:
      "The captain's words on a closed question may carry a lasting correction, queued for the decision model to judge.",
    step: "none",
    sample: {
      kind: "correction-input",
      source: SOURCE,
      state: { facts: { taskKey: "QL-12" } },
    },
  },
  "correction-review": {
    receiver: "first mate",
    occasion:
      "The decision model flagged the captain's words as a possible lasting correction for the first mate to weigh and offer.",
    step: "none",
    sample: { kind: "correction-review", inputId: 7, source: SOURCE },
  },
  "line-wait": {
    receiver: "first mate",
    occasion:
      "A task's heavy run has waited in a computer's heavy-run line past the bound while another computer could take it.",
    step: "none",
    sample: {
      kind: "line-wait",
      computerId: "computer-1",
      label: "Nora's MacBook",
      run: {
        id: "run-1",
        taskId: "task-12",
        key: "QL-12",
        taskState: "open",
        demand: { cpu: 4, memoryBytes: 8 * 1024 ** 3 },
        state: "waiting",
        ahead: 1,
        ageMs: 25 * 60_000,
      },
      running: [],
      destinations: [
        {
          computerId: "computer-2",
          label: "Nora's Mac mini",
          room: { cpu: 8, memoryBytes: 16 * 1024 ** 3 },
        },
      ],
      movable: [
        {
          taskId: "task-12",
          key: "QL-12",
          ageMs: 25 * 60_000,
          to: [
            {
              computerId: "computer-2",
              label: "Nora's Mac mini",
              moveTo: "computer-2",
            },
          ],
        },
      ],
    },
  },
  "kept-project-direction": {
    receiver: "crewmate",
    occasion:
      "The captain kept a new standing direction that reaches a running crewmate's work, so the crewmate is told it.",
    step: 8,
    sample: {
      kind: "kept-project-direction",
      id: "d-3",
      revision: 1,
      text: "Run the quiz tests before every push.",
    },
  },
  "direction-until-unmet": {
    receiver: "first mate",
    occasion:
      "A standing direction kept until a task is done outlived it: the task closed without finishing.",
    step: 8,
    sample: {
      kind: "direction-until-unmet",
      id: "d-4",
      revision: 2,
      text: "Hold releases of QuizLab until QL-12 is done.",
      taskKey: "QL-12",
      closed: "cancelled by the captain",
    },
  },
  "resource-pressure": {
    receiver: "first mate",
    occasion: "A computer reported memory pressure while tasks ran on it.",
    step: "none",
    sample: {
      kind: "resource-pressure",
      computerId: null,
      label: "Nora's MacBook",
      pressure: "warning",
      warning: { id: "warning-1", since: "2026-12-20T09:00:00Z" },
      tasks: [{ key: "QL-12", state: "idle", residentBytes: 6 * 1024 ** 3 }],
      machines: [{ taskKeys: ["QL-12"], kind: "ios-simulator", count: 2 }],
      swapUsedBytes: 2 * 1024 ** 3,
    },
  },
  "fseventsd-high-footprint": {
    receiver: "first mate",
    occasion: "The file events daemon on a computer grew past 1 GB of memory.",
    step: "none",
    sample: {
      kind: "fseventsd-high-footprint",
      computerId: null,
      label: "Nora's MacBook",
      daemon: {
        pid: 311,
        started: 1_766_200_000_000,
        footprintBytes: 1.4 * 1024 ** 3,
        compressedBytes: 300 * 1024 ** 2,
        cpuPercent: 12,
      },
    },
  },
  "memory-warning-ended": {
    receiver: "first mate",
    occasion:
      "A computer's memory warning ended: it read normal for the clear time.",
    step: "none",
    sample: {
      kind: "memory-warning-ended",
      computerId: null,
      label: "Nora's MacBook",
      warning: { id: "warning-1", since: "2026-12-20T09:00:00Z" },
      clearMinutes: 15,
      endedAt: "2026-12-20T10:30:00Z",
    },
  },
  "disk-filling": {
    receiver: "first mate",
    occasion:
      "A computer's disk is filling or low on free space while tasks run on it.",
    step: "none",
    sample: {
      kind: "disk-filling",
      computerId: null,
      label: "Nora's MacBook",
      warningId: "disk-warning-1",
      volumes: [
        { mount: "/", freeBytes: 8 * 1024 ** 3, totalBytes: 500 * 1024 ** 3 },
      ],
    },
  },
  "disk-writer-confirmed": {
    receiver: "first mate",
    occasion:
      "After a disk warning, the app confirmed which task's program writes the growing file.",
    step: "none",
    sample: {
      kind: "disk-writer-confirmed",
      computerId: null,
      label: "Nora's MacBook",
      warningId: "disk-warning-1",
      writer: {
        kind: "task-file",
        taskId: "task-12",
        root: "/Users/me/quizlab",
        program: "node",
        sizeBytes: 12 * 1024 ** 3,
        path: "logs/quiz-debug.log",
        growthBytesPerMinute: 200 * 1024 ** 2,
        readsItToo: false,
      },
    },
  },
  "disk-floor-paused": {
    receiver: "first mate",
    occasion:
      "A computer paused a task's program that kept writing at the disk space floor.",
    step: "none",
    sample: {
      kind: "disk-floor-paused",
      computerId: null,
      label: "Nora's MacBook",
      pause: {
        id: "pause-1",
        taskId: "task-12",
        program: "node",
        at: 1_766_300_000_000,
        file: { path: "logs/quiz-debug.log", root: "/Users/me/quizlab" },
      },
    },
  },
  "disk-warning-ended": {
    receiver: "first mate",
    occasion:
      "A computer's disk warning ended after half an hour without low space or filling.",
    step: "none",
    sample: {
      kind: "disk-warning-ended",
      computerId: null,
      label: "Nora's MacBook",
      warningId: "disk-warning-1",
    },
  },
  "line-blocked": {
    receiver: "first mate",
    occasion:
      "A finished task's heavy run still counts as running in a computer's heavy-run line while other runs wait.",
    step: "none",
    sample: {
      kind: "line-blocked",
      computerId: null,
      label: "Nora's MacBook",
      run: {
        taskId: "task-12",
        key: "QL-12",
        id: "run-1",
        demand: { cpu: 4, memoryBytes: 8 * 1024 ** 3 },
      },
      waiting: 2,
    },
  },
  "freeze-recorded": {
    receiver: "first mate",
    occasion:
      "The app first started on a new version, and the previous version's freeze tally is complete.",
    step: "none",
    sample: {
      kind: "freeze-recorded",
      project: QUIZLAB,
      summary: {
        version: "1.4.0",
        build: {
          computer: "Nora's MacBook",
          version: "1.4.0",
          commit: "abc1234",
          mutable: false,
        },
        runs: 3,
        runningMs: 120 * 60_000,
        stalls: 4,
        stallMs: 2_400,
        cpuMs: 1_900,
        interrupted: 0,
        firstAt: "2026-12-19T08:00:00Z",
        lastAt: "2026-12-20T17:00:00Z",
        locations: [
          {
            frames: [
              { name: "renderBoard", file: "board.ts", line: 42, column: 7 },
            ],
            stalls: 4,
            stallMs: 2_400,
            cpuMs: 1_900,
            longestMs: 900,
            firstAt: "2026-12-19T08:00:00Z",
            lastAt: "2026-12-20T17:00:00Z",
            waited: 0,
            late: 0,
          },
        ],
        example: {
          incidentId: "incident-1",
          status: "completed",
          at: "2026-12-20T17:00:00Z",
          wallMs: 900,
          cpuMs: 800,
          frames: [
            { name: "renderBoard", file: "board.ts", line: 42, column: 7 },
          ],
        },
      },
    },
  },
  "panel-update-asked": {
    receiver: "first mate",
    occasion:
      "The captain pressed Update panel on a panel whose code is written for a panel API this version no longer serves.",
    step: "none",
    sample: {
      kind: "panel-update-asked",
      panel: { id: "panel-1", title: "Quiz scores" },
      api: 1,
      serves: [2],
      repoId: "repo-2",
    },
  },
  "move-space-asked": {
    receiver: "first mate",
    occasion:
      "The captain pressed Look for space to free on a computer short of disk space for the first mate's move.",
    step: "none",
    sample: {
      kind: "move-space-asked",
      computerId: "computer-2",
      label: "Nora's Mac mini",
      line: "space",
      freeBytes: 4 * 1024 ** 3,
      needBytes: 10 * 1024 ** 3,
    },
  },
  "computer-move-unfinished": {
    receiver: "first mate",
    occasion:
      "A started task's move to another computer did not finish, so the task stayed where it was.",
    step: "none",
    sample: {
      kind: "computer-move-unfinished",
      task: QL_12,
      from: "Nora's MacBook",
      to: "Nora's Mac mini",
      reason: "Nora's Mac mini went out of reach during the copy.",
      by: "captain",
      card: "card-2",
      at: 1_766_300_000_000,
    },
  },
  "panel-reads-failing": {
    receiver: "first mate",
    occasion: "A read of the captain's own panel kept failing for an hour.",
    step: "none",
    sample: {
      kind: "panel-reads-failing",
      panel: { id: "panel-1", title: "Quiz scores" },
      failing: {
        read: { kind: "call", place: "Sheets", action: "read-range" },
        since: "2026-12-20T09:00:00Z",
        tries: 12,
        answer: "401 Unauthorized",
        asked: false,
      },
    },
  },
  "panel-reads-asked": {
    receiver: "first mate",
    occasion:
      "The captain pressed Ask the first mate on a panel whose reads keep failing.",
    step: "none",
    sample: {
      kind: "panel-reads-asked",
      panel: { id: "panel-1", title: "Quiz scores" },
      failing: [
        {
          read: { kind: "call", place: "Sheets", action: "read-range" },
          since: "2026-12-20T09:00:00Z",
          tries: 12,
          answer: "401 Unauthorized",
          asked: true,
        },
      ],
      repoId: "repo-2",
    },
  },
  "team-queue-left": {
    receiver: "first mate",
    occasion:
      "A project still carries the files of an old team queue workflow that nothing reads now.",
    step: "none",
    sample: {
      kind: "team-queue-left",
      project: QUIZLAB,
      files: [".github/workflows/queue.yml"],
      rule: "branch protection rule on main",
    },
  },
  "batch-held": {
    receiver: "first mate",
    occasion:
      "A batch of the captain's approved changes failed its checks and holds until it is repaired.",
    step: "none",
    sample: {
      kind: "batch-held",
      project: QUIZLAB,
      change: "pull request #41",
      url: "https://example.com/quizlab/pull/41",
      head: "abc1234",
      checks: ["unit tests"],
      members: [
        { task: "QL-12", title: "Add a timer to each quiz" },
        {
          task: "QL-13",
          title: "Show scores by week",
          sentBack: [
            {
              head: "def5678",
              reason: "The scores test failed",
              failed: ["unit tests"],
            },
          ],
        },
      ],
    },
  },
  "batch-stalled": {
    receiver: "first mate",
    occasion: "A held batch's repair task is open but nothing moves the batch.",
    step: "none",
    sample: {
      kind: "batch-stalled",
      project: QUIZLAB,
      change: "pull request #41",
      head: "abc1234",
      checks: ["unit tests"],
      repair: { task: "QL-14", status: "in-progress", activity: null },
    },
  },
  "batch-no-checks": {
    receiver: "first mate",
    occasion:
      "No check has started on a batch's version for two hours since its push.",
    step: "none",
    sample: {
      kind: "batch-no-checks",
      project: QUIZLAB,
      change: "pull request #41",
      head: "abc1234",
      waitedMs: 2 * 60 * 60_000,
      members: ["QL-12", "QL-13"],
    },
  },
  "batch-unmerged": {
    receiver: "first mate",
    occasion:
      "A batch's checks passed half an hour ago or more, yet it has not merged.",
    step: "none",
    sample: {
      kind: "batch-unmerged",
      project: QUIZLAB,
      change: "pull request #41",
      place: "GitHub",
      head: "abc1234",
      waitedMs: 40 * 60_000,
      tries: 2,
      said: "Base branch was modified",
      readiness: "clean",
      members: ["QL-12", "QL-13"],
    },
  },
  "away-copy-kept": {
    receiver: "crewmate",
    occasion:
      "A computer a task moved off while it was out of reach came back, with the task's old working copy kept there.",
    step: "none",
    sample: {
      kind: "away-copy-kept",
      computer: "Nora's Mac mini",
      folder: "/Users/me/quizlab",
      kept: { sha: "abc1234def", ref: "refs/crew/away/QL-12" },
      here: true,
    },
  },
  "work-handed-over": {
    receiver: "crewmate",
    occasion:
      "The first mate arrived on the computer whose work service ran a task and took that task's work over.",
    step: "none",
    sample: { kind: "work-handed-over", running: true },
  },
  "computer-move-ended": {
    receiver: "crewmate",
    occasion: "A task's move to another computer ended, whichever way.",
    step: "none",
    sample: {
      kind: "computer-move-ended",
      computer: "Nora's Mac mini",
      runs: [{ processors: 4, memoryMib: 8192 }],
      goesOn: true,
    },
  },
  "task-policies-changed": {
    receiver: "crewmate",
    occasion: "A running task's delivery, rigor or merging policies changed.",
    step: 9,
    sample: {
      kind: "task-policies-changed",
      task: QL_12,
      policies: {
        delivery: { value: "direct-pr", source: "project" },
        autonomy: { value: false, source: "task" },
        rigor: { value: "reviewed", source: "task", requested: "reviewed" },
        revision: 3,
      },
      guidance: ["Before you push, run the whole quiz test suite."],
    },
  },
  "review-from-card": {
    receiver: "crewmate",
    occasion:
      "The captain pressed Review carefully on a crewmate's merge card, and the app started the review or could not.",
    step: 9,
    sample: {
      kind: "review-from-card",
      task: QL_12,
      review: { key: "QL-15", head: "abc1234def" },
    },
  },
  "plan-critique-findings": {
    receiver: "crewmate",
    occasion:
      "An independent critic read a plan the captain asked to critique, and its findings go to the planner.",
    step: 9,
    sample: {
      kind: "plan-critique-findings",
      task: QL_12,
      cardId: "card-3",
      earlier: false,
      verdict: "findings",
      findings: [
        {
          id: "F1",
          seriousness: "serious",
          where: "Step 2",
          sentence: "The timer is stored only in the browser.",
          instead: "Keep the timer on the server.",
          way: "change-plan",
          evidence:
            "Scores are computed on the server in /Users/me/quizlab/server/score.ts.",
        },
      ],
      model: "a strong model",
    },
  },
  "task-override-changed": {
    receiver: "crewmate",
    occasion:
      "The captain's standing override on a task was given, changed or taken back.",
    step: 9,
    sample: {
      kind: "task-override-changed",
      task: QL_12,
      override: {
        words: "Go ahead without the checks.",
        holds: ["checks"],
        until: "task",
      },
    },
  },
  "task-allowed-changed": {
    receiver: "crewmate",
    occasion:
      "What the captain already allowed on a task changed: a yes was recorded or taken back.",
    step: 9,
    sample: {
      kind: "task-allowed-changed",
      task: QL_12,
      allowed: {
        allowances: [
          {
            words: "Yes, run the load test",
            covers: "one load test against the staging server",
            card: "card-4",
            at: 1_766_300_000_000,
          },
        ],
      },
    },
  },
  scheduled: {
    receiver: "first mate",
    occasion:
      "An automation's schedule came due, or its event rule saw new events.",
    step: "none",
    sample: {
      kind: "scheduled",
      prompt: "Review QuizLab's open tasks and tell me what is stuck.",
      catchUp: false,
      rule: { id: "rule-1", name: "Weekly review" },
      project: { key: "QL", name: "QuizLab" },
    },
  },
  "project-files-faulty": {
    receiver: "first mate",
    occasion:
      "A repository's project files hold a fault at a default-branch commit.",
    step: "none",
    sample: {
      kind: "project-files-faulty",
      repository: { name: "quizlab" },
      project: { key: "QL", name: "QuizLab" },
      commit: "abc1234def",
      faults: ["automations.yml: the rule 'Weekly review' has no schedule."],
    },
  },
  "automation-looks-failing": {
    receiver: "first mate",
    occasion: "Every look of a turned-on event automation failed for an hour.",
    step: "none",
    sample: {
      kind: "automation-looks-failing",
      rule: { id: "rule-2", name: "New issues" },
      integration: "GitHub",
      event: "issue opened",
      since: "2026-12-20T09:00:00Z",
      looks: 6,
      reason: "403 Forbidden",
    },
  },
  welcome: {
    receiver: "first mate",
    occasion:
      "The captain connected their first subscription on the app's first launch.",
    step: "none",
    sample: {
      kind: "welcome",
      account: { providerName: "Anthropic", label: "Nora's account" },
    },
  },
  "model-unasked": {
    receiver: "first mate",
    occasion: "A task answered on a model its routing did not choose.",
    step: "none",
    sample: {
      kind: "model-unasked",
      task: QL_12,
      asked: "Model A",
      served: "Model B",
      cause: "fallback",
      named: false,
    },
  },
  "seat-moved": {
    receiver: "first mate",
    occasion:
      "The first mate's seat moved to another provider or model on the captain's click.",
    step: "none",
    sample: {
      kind: "seat-moved",
      from: { provider: "Provider A", model: "model-a" },
      to: { provider: "Provider B", model: "model-b" },
      reason: "no_headroom",
      carried: false,
      recent: [
        {
          trigger: "captain",
          asked: "How is QL-12 going?",
          tools: ["read_task"],
        },
      ],
    },
  },
  "directions-to-confirm": {
    receiver: "first mate",
    occasion:
      "Standing directions saved before the app recorded where it heard the captain's words need confirming once.",
    step: "none",
    sample: { kind: "directions-to-confirm", directions: ["d-1", "d-2"] },
  },
};
