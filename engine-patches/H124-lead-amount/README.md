# H124 — A team lead's amount

**What:** the cost limit has two amounts of the host's: `taskCost` for a crewmate's task and `leadCost` for a team lead with everything under it. Under a lead both hold. Past the lead's amount the lead, its crewmates, their reviews and all programs with their parts stop at a safe point, on one card on the lead, which says whose limit it is and what it covers. Past a crewmate's own amount that one stops alone, and its card says that the rest go on. What was answered for a lead ("Allow more", "No limit", an amount in words) is the lead's and no crewmate's. A program or a review that a lead starts for its own work has the lead's amount and none apart. "Stop here" on the lead's card also takes down a crewmate's own card.

**Why:** a lead's crew is several crewmates' work, so one amount for both would stop a lead early or let one crewmate spend a whole crew's. The one function `costLine` says whose amount a task has, for the hold, for the card and for what a task's record shows, so they can't differ. Without a lead above it a task has the limit, the card and the words it had.

**Infinitary's files it changes:** `costLimits.ts` and `homeCrew.ts` in `src/core/orchestrator/`; `costLimitStore.ts`, `homeUsage.ts` and `settingsStore.ts` in `src/core/storage/`, with `hostLimits.ts` of `H73` and `taskChain.ts` of `H121`; `src/core/services.ts`. New: `costWords.ts` in `orchestrator/`. In Crew's own files the setting `leadCostLimit`, in `src/backend/engine/limits.ts`.

**Its test:** `src/core/orchestrator/leadCosts.test.ts`; `hostLimits.test.ts`; Crew's `src/backend/engine/limits.test.ts`.
