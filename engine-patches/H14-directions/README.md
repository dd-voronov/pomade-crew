# H14 — Standing directions from the host

**What:** a host may give the core its standing directions (`HostCapabilities.directions`, typed in `src/core/knowledge/hostDirections.ts`): read them, change one, hear that they changed. `FileDirections` is then the core's `StandingDirections`: the same readers over the host's list in place of the database's rows, with one more scope, `group`, for every crewmate of this first mate. A change goes to the host, which allows or refuses it. With nothing given, the core keeps directions as Infinitary does.

- **What counts:** a new line is served as advice, an approved one as an instruction. Only one with the captain's words on the host's record is a yes, by Infinitary's own checks (`heard`).
- **Not readable (H17):** no start and no turn waits. A crewmate's turn carries no directions, the first mate is told why, and nothing is a yes. Only what a merge is decided by (`forMerge`) fails.

**Why:** Crew's directions are files the Owner reads and edits, with Keep, Dismiss and a memory of what was turned down. Crew's side is `src/backend/engine/directions.ts` in Crew's code; patch `H50` hands it on.

**Infinitary's files it changes:** in `src/core/`: `host.ts`, `services.ts`, `knowledge/directions.ts`, `knowledge/homeKnowledge.ts`, `knowledge/knowledgeService.ts`, `orchestrator/firstmateAgent.ts`, `orchestrator/firstmateContext.ts`, `orchestrator/firstmateLane.ts`, `orchestrator/homeCrew.ts`, `orchestrator/promptContext.ts`; and `tests/helpers/firstmateHarness.ts`. New: `src/core/knowledge/fileDirections.ts`, `src/core/knowledge/hostDirections.ts`.

**Its test:** `src/core/knowledge/fileDirections.test.ts`, which also names every method of `StandingDirections`, so that one a newer Infinitary adds is looked at; and `fileDirections.agents.test.ts` beside it, a first mate and a crewmate with Crew's module over real files.
