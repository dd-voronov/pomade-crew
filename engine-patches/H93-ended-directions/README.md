# H93 — A direction that ended is named once

**What:** when a standing direction a conversation was told is taken back, changed or meant for another place, the next turn says so once, by its old words, before the list as it stands (`endedDirections` in `core/knowledge/endedDirections.ts`). Both the first mate and a crewmate that goes on are told; a direction they never had is no news for them, and a conversation that begins is told of none.

What a conversation was told last is kept with the rest it was given, in the file beside its transcript (`directions()` in `core/session/givenRecord.ts`), so a restart, after which the whole list is sent again, neither loses a change nor tells one twice. While the files of the directions cannot be read nothing counts as taken back.

**Why:** a conversation holds the older lists too. A first mate went on keeping to a direction its owner had deleted, since only the newest list was without it.

**Infinitary's files it changes:** `src/core/knowledge/directions.ts` (`held`) and `fileDirections.ts`, `src/core/session/givenRecord.ts`, `src/core/claude/claudeRollingSession.ts`, and in `src/core/orchestrator/`: `firstmateContext.ts`, `firstmateAgent.ts`, `promptContext.ts`, `crewTurns.ts`.

**Its tests:** `src/core/knowledge/fileDirections.agents.test.ts`.
