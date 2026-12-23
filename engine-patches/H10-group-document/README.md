# H10 — The host's own words for the agents

**What:** a host may give `agentTexts` (`HostAgentTexts` in `host.ts`): named sections of the first mate's context, and one section of every fresh crewmate's brief (`H11`). Both are asked for each time they are served. The first mate's go through Infinitary's own delivery of saved facts: whole at first and after a fold, then only when their words change, and named as removed when they are gone. A section of the app's own name keeps the app's words. With no `agentTexts`, everything is as Infinitary has it.

**Why:** a group's `GROUP.md` belongs in what its agents read. What is said of it, how much of it, and what stands for a file that can't be read is Crew's (`src/backend/engine/groupTexts.ts`); another fact of Crew's for the first mate is one more name there and no line here.

**Infinitary's files it changes:** in `src/core/`: `host.ts`; in `src/core/orchestrator/`: `firstmateContext.ts`, `firstmateAgentOptions.ts`, `homeFirstmate.ts`, `crewBrief.ts`, `crewSupervisorOptions.ts`, `homeCrew.ts`; in `tests/helpers/`: `firstmateHarness.ts`, `crewHarness.ts`. Crew's entry (`H50`) passes the words on.

**Its test:** `src/core/orchestrator/hostAgentTexts.test.ts`, and the round trip.
