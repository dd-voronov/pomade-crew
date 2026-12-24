# H58 — One limit of crewmates over all crews

**What:** a host may give the core a limit of its crewmates (`HostCapabilities.crewPlaces`, typed in `src/core/orchestrator/crewPlaces.ts`). The last thing a start does is to ask for a place; without one the task waits with the host's reason on it, and the ready sweep looks again when a place is free. The captain's own start always gets one. With nothing given, as many crewmates start as there is work, as in Infinitary.

**Why:** Crew runs one core for each group on one Mac, and none knows of another's crewmates.

**Infinitary's files it changes:** in `src/core/`: `host.ts`, `services.ts`, and in `orchestrator/`: `crewSupervisorOptions.ts`, `homeCrew.ts`, `starts.ts`; and `tests/helpers/crewHarness.ts`. New: `src/core/orchestrator/crewPlaces.ts`.

**Its test:** `src/core/orchestrator/crewPlaces.test.ts`; who has a place is Crew's: `src/backend/engine/crewPlaces.test.ts`, and `npm run engine:roundtrip -- linked`.
