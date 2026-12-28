# H120 — Where the copies lie of what the captain sent under a card

**What:** `cards.sent` gives the paths of the copies the core keeps of the files that went with a line under a card or with the press that answered it, pictures first. For that a line's record keeps each file with its path, and a choice's record the paths beside the names (`sentPaths`). No view is told a path: readers take the name and the size, as before.

**Why:** Infinitary keeps a copy of every file and shows only pictures again. For any other file its record has the name and the size alone, so the captain could not open what they sent.

**Infinitary's files it changes:** `src/core/storage/cardThreadStore.ts`, `src/core/orchestrator/cardSubmissionValue.ts` and `src/shared/choiceCarriedRecord.ts`. In Crew's own files, `src/crewHost/sentCopies.ts` new, and `closedCards.ts` and `entry.ts` (H50).

**Its test:** `src/crewHost/sentCopies.test.ts`.
