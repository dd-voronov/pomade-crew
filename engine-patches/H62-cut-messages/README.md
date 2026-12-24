# H62 — A message a crash cut is served again

**What:** a host may set `servesCutAgain`. At the start the captain's messages that a quit or a crash cut before anything was done or shown for them go back on the first mate's lane, oldest first, and each is served whole in a turn of its own, as the same message. One that something already came of is not served twice: Infinitary judges it from what is saved. A message that waits on the lane already stays as it is, so a second crash in a row serves it once more, not twice. A first mate held by `restartHold` gets it when the captain goes on. A host that gives nothing has Infinitary's behaviour: the message is filed as failed, one turn that may only show an answer follows, then a card says that the first mate may have missed it.

**Why:** the turn that may only answer cannot start work, so a task the Owner asked for in the second before a crash was never begun, and they had to find the card and ask again. Crew restarts by itself after a crash, and what was asked must go on with it.

**Infinitary's files it changes:** in `src/core/`: `host.ts`; in `src/core/orchestrator/`: `firstmateAgent.ts`, `firstmateAgentOptions.ts`, `homeFirstmate.ts`. Crew's host (`src/crewHost/host.ts`, H50) sets it. For the tests: `tests/helpers/firstmateHarness.ts`.

**Its test:** `src/core/orchestrator/firstmateAgent.servesCutAgain.test.ts`.
