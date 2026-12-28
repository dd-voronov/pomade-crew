# H73 — Limits the host keeps

**What:** a host may keep two of the app's limits itself (`limits` in the host seam, `src/core/storage/hostLimits.ts`): what a task may cost before it asks, and where long conversations summarize. The core reads and saves them there in place of its settings, at each use as before: a cost limit holds from the next answer of a model, a summary point from the next time a session's client is opened. At its start the core tells the host what its own settings had. When the host's limits change, a task that waits at its cost limit and has spent less than the new one goes on, and its card goes. A host that gives nothing has Infinitary's behaviour.

**Why:** Crew runs a core for each group, and a limit is one choice for all of them, made in Crew's settings or by any first mate on the Owner's word.

**Infinitary's files it changes:** in `src/core/`: `host.ts`, `services.ts`, `orchestrator/costLimits.ts`, `runbooks/homeRunbooks.ts`, `storage/settingsStore.ts`. New: `src/core/storage/hostLimits.ts`. Crew's answers come in through `H50`.

**Its test:** `src/core/storage/hostLimits.test.ts`; Crew's own hand in it, `src/backend/engine/limits.test.ts`.
