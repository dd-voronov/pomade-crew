# H81 — The host reads each task and card as it is saved

**What:** `src/crewHost/records.ts` gives the host every task whole, as it is saved: what was asked, its state, its links, its crewmate's sessions and what happened. It names every card there is with when it closed, and says which tasks a write changed or took away, once that write is saved. It only reads. `src/crewHost/entry.ts` offers it as `records`. It stands for the rows H37 and H38, and is numbered after the patches whose entry it adds to.

**Why:** Crew keeps its cards and tasks as files, which a person, git and other tools read. In the engine a press saves a card's end, the approval and the message in one database step, so the database is the truth and Crew writes the files right after (`src/backend/engine/files.ts`). No request of the core's lists its closed tasks, gives a task as it is stored, or says that a failed start took one away.

**Infinitary's files it changes:** `tests/helpers/statementWalks.ts`, the list of allowed walks through a table.

**Its test:** `src/crewHost/records.test.ts`.
