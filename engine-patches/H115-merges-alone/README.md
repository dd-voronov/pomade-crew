# H115 — What merges without the captain, for all work of a host

**What:** the host's rules for merges (patch `H16`) may have `alone`: whether the captain chose, for all work this host runs, that this merge needs no click of theirs. It is a third word after the task's own setting and its project's: `CrewFacts.taskAutonomy`, which every look of the merge gate reads, asks it where the task says nothing and its project does not merge on its own. `asks` is read after it as before, so a standing direction that asks still wins.

- **Which merges:** a task's own change into its project's branch (`mergesByHostsChoice`). Not one into a branch of its own, not another pull request the task reads.
- **Which ratings:** those of the merge card the merge is of. `mergeGate` hands on the ratings of a card that is just going up, before the record has them, and those of the open card, so that a newer card of the task never stands for an older one.
- **What the captain is told:** the merge card loses its buttons and says "Merges on its own · Set for this group.", then when it merged. A merge that only this choice let through, and that no card of the task tells, gets a note of its own (`TaskClosing.tellAloneMerge`): the first mate can merge with no card up, and the core then stays quiet where it wrote no closing sentence.

Without `alone` the core decides as before.

**Why:** in Crew the Owner chooses for each group what merges into main without them: nothing, what is rated low on everything, or everything. Crew's side is `src/backend/engine/mergeAlone.ts` and `alone` in `src/backend/engine/mergeRules.ts` in Crew's code.

**Infinitary's files it changes:** in `src/core/orchestrator/`: `crewFacts.ts`, `crewSupervisor.ts`, `crewmateCards.ts`, `settleHost.ts`, `settleRefusals.ts`, `settleService.ts`, `settleWords.ts`, `taskClose.ts`; `mergeSetForGroup` in each `src/shared/i18n/messages/*/merge.json`; `tests/helpers/crewHarnessGit.ts`. Of patch `H16`: `src/core/orchestrator/hostMerges.ts`.

**Its test:** `src/core/orchestrator/hostsChoice.test.ts`, with Crew's own rules; `src/backend/engine/mergeAlone.test.ts` and `src/backend/engine/mergeRules.test.ts` in Crew's code.
