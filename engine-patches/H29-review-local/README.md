# H29 — Review carefully on local work too

**What:** with a host that lands local work itself, the merge card of local work has the button Review carefully under the same rule as a pull request's: below Careful, and where the captain's own click merges. Without such a host only a pull request's card has it.

**Why:** most of the Owner's projects have no pull requests, and an independent review is worth as much there.

**Infinitary's files it changes:** in `src/core/orchestrator/`: `crewmateCards.ts`. New: `src/core/orchestrator/crewmateCards.reviewLocal.test.ts`.

**Its test:** `src/core/orchestrator/crewmateCards.reviewLocal.test.ts`.
