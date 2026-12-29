# H125 — What the screens are told of a lead, its crew and a program

**What:** the engine tells Crew, of every task on the board at once, who leads it, whom it leads, which specialist does it, whose work it only helps with (a program, a part, a review), the steps of its plan, the programs that run for it with their parts, what it costs with all under it, its limit, and whose limit holds it. For a lead's crew at work also the last sentence each wrote.

**Why:** Crew's screens read each task they draw, and each of these facts needs the tasks above and under it. Asked task by task, a screen would walk the whole tree once per task at every change. So all of it is read in four statements and given again until something is written, for a second at most. The amounts come from `costLineBy`, the rule the limit itself follows (`H124`).

**Infinitary's files it changes:** `src/core/tasks/taskProtocol.ts` (`saidOf`, the sentence that `detail` has). New in the engine's host of Crew: `src/crewHost/crewFacts.ts`; `entry.ts` gives it as `crew`. In Crew's own files `src/backend/engine/leadShapes.ts` makes the screens' fields of it.

**Its test:** `src/crewHost/crewFacts.test.ts`; Crew's `src/backend/engine/tasks.test.ts`; the round trip `lead`.
