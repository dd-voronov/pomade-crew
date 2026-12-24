# H89 — A turn the app cut by closing is nobody's refusal

**What:** a crewmate whose turn was cut when the app closed, with no message to serve again, reads that nobody refused or interrupted it and that it waits for nobody. A turn with a message to serve again says the same by the exception in `engine-exceptions/closing.json`. After the captain's own Pause and Stop a crewmate still reads that they were the captain's (patch `H21`).

**Why:** an orderly close interrupts a running call, and Claude Code records an interrupted call as the user's refusal, with the order to stop and wait for them. A crewmate that was only told of a restart took that for the captain's word, and did not go on. The sentence is a patch here and not an exception, because `H21` changes the same line.

**Infinitary's files it changes:** `src/core/orchestrator/turnWakes.ts`; for the tests `src/core/orchestrator/wakes.words.crewmate.test.ts`.

**Its test:** `src/core/orchestrator/restartHold.test.ts`, which also holds the captain's Stop and Pause in the wait after a restart.
