# H85 — A tool's line in plain words

**What:** `src/core/tasks/ownToolLines.ts` holds what a call of each of the app's own tools did, and of those of the client's that write no line of their own: `Started a crewmate`, `Looked up its tools`. A call the agent gave no description reads so in its session, also where the call names what it was about. `Used <tool>` is left for a tool nobody has words for.

**Why:** the Owner reads the sessions, the first mate's too, and `spawn_crewmate Used spawn_crewmate` tells them nothing. Infinitary shows a crewmate's session alone, where such calls are blocks or commands.

**Infinitary's files it changes:** `crewActions.ts` and `crewTranscript.ts` in `src/core/tasks/`; `docs/task-record.md`. For the tests: `src/core/tasks/crewActions.test.ts`.

**Its test:** `src/core/tasks/ownToolLines.test.ts`; `src/engine/toolLines.test.ts` of Crew's holds the words to the lists of tools.
