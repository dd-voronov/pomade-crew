# H19 — No new work in a project that left

**What:** a host that keeps the projects itself (`H18`) says of one why no new work starts there (`closed`). Filing a task there is refused with that reason, a start somebody asked for too, and one that was planned waits with it on its card. A task at work goes on to its end, with its reviews and its parts: a start whose parent is at work, and a review of a task, are that task's own.

**Why:** when the Owner moves a project to another group, its running tasks stay with the first mate that started them, and the new work is the other's. The core refuses to take a project off its list while tasks are planned or at work there, so it stays on the list for that time and must take nothing more.

**Infinitary's files it changes:** in `src/core/orchestrator/`: `intake.ts`, `starts.ts`. New: `src/core/orchestrator/leavingProjects.ts`. It adds `closed` to `H18`'s `src/core/workspace/hostProjects.ts` and waits as `H34`'s folder work does.

**Its test:** `src/core/orchestrator/leavingProjects.test.ts`; which projects are closed, and in what words, is Crew's: `src/backend/engine/projects.test.ts`.
