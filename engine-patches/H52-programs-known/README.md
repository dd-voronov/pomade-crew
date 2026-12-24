# H52 — The host knows each Claude client

**What:** `src/core/hostPrograms.ts` tells the host the process id of every Claude client a core starts, at its start and at its exit, and the Claude session it works in when it has one. Without a host that listens nothing changes.

**Why:** a client that does not go when its session ends, or that a killed backend left, works on with nobody to hear it. Only the host outlives the core, so it keeps the list and ends them (`src/backend/engine/programs.ts` in Crew). The session is what tells the Agents app which process a session of the crew's is. Shell jobs have Infinitary's own record.

**Infinitary's files it changes:** `src/core/claude/claudeClientProcess.ts`.

**Its test:** `src/core/hostPrograms.test.ts`; the end of what is left in Crew's `programs.test.ts` and `npm run engine:holds`.
