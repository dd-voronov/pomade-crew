# H142 — How full a context is, and who started an agent

**What:** `sessions.count` gives a session's context in three figures: of a client that runs, counted now; else the last count its record keeps. That record gets a count at the end of each turn, and only one that differs from the last. A claimed start says in its event whose word it was (`startedBy`: `captain`, `firstmate`, or `queue` when nobody asked for it just then). `crewFacts.ts` tells of each task who started its agent and who filed it, where that is somebody else: the captain, the first mate, a team lead, a crewmate or a program.

**Why:** a session shows how full its context is while it is read, also once it is closed, and a task shows which agent started it. The engine wrote every claim as `host`. A task from before this patch that was claimed from the backlog names no starter.

**Infinitary's files it changes:** `src/core/claude/claudeRollingSession.ts`, `src/core/orchestrator/starts.ts`, `src/core/tasks/taskStarts.ts`. New: `src/shared/leadStart.ts`. Of earlier patches: `givenRecord.ts`, `leadCrew.ts`, `specialistWork.ts`, and in `src/crewHost/`: `agentSessions.ts`, `crewFacts.ts`, `entry.ts`, `inside.ts`.

**Its test:** `src/crewHost/crewFacts.test.ts`, `src/crewHost/inside.test.ts` and `src/core/claude/claudeGiven.test.ts`.
