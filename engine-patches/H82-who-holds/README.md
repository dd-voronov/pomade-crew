# H82 — The host reads what a change of its way would cut off

**What:** `src/crewHost/holding.ts` gives, at the moment it is asked and with no wait: the tasks whose crewmate is in mid-turn, those whose crewmate's command goes on, also between turns, those whose merge is under way, and whether the first mate is on a turn. `src/crewHost/entry.ts` offers it as `holding`. `SettleLocks.merging` names the tasks whose merge or landing has begun; one that waits for its crewmate's turn to end has not. `CrewFacts.clientWorkTasks` names the tasks that `clientWorkDevices` counts.

**Why:** Crew ends every engine when the Owner has the crew work in Pomade's terminals, and does it only while no crewmate works. What `atWork.ts` tells comes a moment late, names no task of a command, and knows no merge.

**Infinitary's files it changes:** in `src/core/orchestrator/`: `crewFacts.ts`, `settleLocks.ts`.

**Its test:** `src/crewHost/holding.test.ts`.
