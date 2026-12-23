# H42 — What the host leaves out of its agents' reach

**What:** the host names tools, task commands, actions and reads of the app, built-in runbooks and single fields of a tool (`HostCapabilities.leftOut`). A tool left out is served to nobody, whatever the core has behind it. A command is not granted, an action or a read is neither listed nor run, a runbook is as if it weren't there. The first mate's list of panels goes with `personalize`, the schedules in its context with the read `schedules`. With nothing named, all is offered.

**Why:** Crew has no integrations, secrets, calls, other computers, panels, plugins, look or updates of its own. The core puts their tools into every session, and an agent calls what it is given. Which ones is Crew's to say: `src/engine/leftOut.ts`. The sentences that named them are exceptions (`engine-exceptions/`), not part of this patch.

**Infinitary's files it changes:** `src/core/host.ts`, `src/core/index.ts`, `src/core/session/tools.ts` (`bindTools`, where a crewmate's tools are put together), `src/core/orchestrator/firstmateTools.ts` (the first mate's), `src/core/orchestrator/crewToolHooks.ts` (the commands of a task), `src/core/orchestrator/firstmateContext.ts`, `src/core/pi/appTools.ts`, `src/core/pi/appReads.ts`, `src/core/runbooks/runbooks.ts`. New: `src/core/leftOut.ts`, `src/crewHost/leftOut.test.ts`, `tests/helpers/crewAgents.ts`.

**Its test:** `src/core/leftOut.test.ts`, and `src/crewHost/leftOut.test.ts` with Crew's own list.
