# H60 — The host reads the cards that are off the stage

**What:** `src/crewHost/closedCards.ts` gives the host the newest cards that were answered or taken back, each whole as the core kept it and as `inf:cards:past` shows it, whether its author has read the answer, whether a request for help with a page closed as the captain gave the page back, and what a chosen merge waits for. It also tells the task of any card, however long that is closed. It only reads. `src/crewHost/entry.ts` offers it as `cards`.

**Why:** Crew's screens list answered cards beside open ones. The core's own requests give one closed card by its id and never say which there are, and the board drops a task a week after it closed.

**Infinitary's files it changes:** none.

**Its tests:** `src/crewHost/closedCards.test.ts`; `src/crewHost/answers.test.ts` holds the answers Crew's own tests stand on against the core's schemas.
