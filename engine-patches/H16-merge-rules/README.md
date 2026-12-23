# H16 — A merge by the host's rules

**What:** a host may give the core its rules for a merge without the captain's click (`HostCapabilities.mergeRules`, typed in `src/core/orchestrator/hostMerges.ts`). `asks` says why the captain is asked, in the card's words and in the agent's. `mergeGate`, the one gate every merge of the app or the first mate passes, asks it each time: as a merge card goes up, at the last look before the merge, and on each run of a kept approval. The small model's merge question is then never asked. The captain's own press passes, as before. With nothing given, the core decides as Infinitary does.

**Why:** in Crew the standing directions are files the Owner edits. While they cannot be read, nobody knows whether a line says "ask first", so nothing merges and the card says why. Whether a line asks is worked out in code, from the line's words and the ratings it names. Crew's side is `src/backend/engine/mergeRules.ts` in Crew's code; patch `H50` hands it on.

**Infinitary's files it changes:** in `src/core/`: `host.ts`, and in `orchestrator/`: `crewSupervisor.ts`, `crewSupervisorOptions.ts`, `crewmateCards.ts`, `homeCrew.ts`, `keptMerge.ts`, `settleHost.ts`, `settleRefusals.ts`, `settleService.ts`; and `tests/helpers/crewHarness.ts`, `tests/helpers/crewHarnessGit.ts`. New: `src/core/orchestrator/hostMerges.ts`.

**Its test:** `src/core/orchestrator/hostMerges.test.ts`, with Crew's modules over real files.
