# H80 — The host reads the first mate's sessions, and knows whose a session is

**What:** `src/crewHost/agentSessions.ts` gives the host the first mate's session as lines in the form of `inf:tasks:crewmate`, with what moved since a revision, the result and the pictures of a call, what it writes now, and its conversations that ended. It also tells whose a Claude session is, by its id: a crewmate's, also an earlier one of the same task, or the first mate's. It only reads. `src/crewHost/entry.ts` offers it as `sessions`.

**Why:** Crew shows a first mate's session in the same view as a crewmate's, and Pomade, which knows an agent only by its Claude session, opens that view. The core's requests give the sessions of tasks alone, and none looks for a task by its session.

**Infinitary's files it changes:** `tests/helpers/statementWalks.ts`, the list of allowed walks through a table.

**Its test:** `src/crewHost/agentSessions.test.ts`.
