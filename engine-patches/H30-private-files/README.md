# H30 — The host looks through a branch before a version of it is fixed

**What:** with a host's `clearing`, the engine gives it a task's branch before a review reads its version, before the story names it and before the merge card offers it. The host may commit on the branch; the version is read after that. Its words go to the crewmate with the card's other steps, and its refusal stops that step with the reason. Without a host nothing happens.

**Why:** private files do not land. What is reviewed has to be what lands, so copies of them are taken out before the review, not at the landing. Which files are private is Crew's knowledge (`src/backend/engine/clearing.ts`).

**Infinitary's files it changes:** in `src/core/`: `host.ts`, `services.ts`, `homeProjectGit.ts`, `computers/computers.ts`, `workspace/workspaceService.ts`; in `src/core/orchestrator/`: `changeContext.ts`, `changePublication.ts`, `mergeCardSteps.ts`, `reviews.ts`. New: `src/core/workspace/hostClearing.ts`, `src/core/orchestrator/hostClearing.test.ts`.

**Its test:** `src/core/orchestrator/hostClearing.test.ts`.
