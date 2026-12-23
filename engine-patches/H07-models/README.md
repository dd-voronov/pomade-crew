# H07 — The host's hand in which model work runs on

**What:** `HostCapabilities.routing` (`src/core/routing/hostRouting.ts`): the core waits for the host before it weighs models, takes the host's order of levels in place of its own, starts nothing while the host refuses work, with the host's words as the reason, and asks the host for the first mate's effort at each turn. The levels themselves are the core's slot record, which the host writes. With nothing given, everything is as Infinitary has it.

**Why:** which model a level stands for is chosen in Crew's Settings, the limits are read by the Agents app, and a level of Crew's never takes a heavier model than the one asked for, as Infinitary's does. What is used up is no part of this seam: the host lays it over the core's quota readings (patch `H08`), so the wait for a reset and the start after it are the core's own.

**Infinitary's files it changes:** in `src/core/`: `host.ts`, `services.ts`, `orchestrator/homeFirstmate.ts`, `orchestrator/taskPlacement.ts`, `routing/homeRouting.ts`, `routing/router.ts`, `routing/routingEngine.ts`. New: `src/core/routing/hostRouting.ts`.

**Its test:** `src/core/routing/hostRouting.test.ts`.
