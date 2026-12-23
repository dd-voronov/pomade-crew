# H20 — A wait on a task of another crew

**What:** a host may give the core waits on tasks of the person's other crews (`HostCapabilities.outsideWaits`, typed in `src/core/orchestrator/outsideWaits.ts`). `create_task`, `update_task` and `link_tasks` take a name of such a task where they take a task to wait for; the host knows what it names, keeps the wait and says when it is over. Such a wait holds a start as one inside the crew does, and the task says what it waits for. The first mate is woken when it ends (`outside-wait`): the other task is done, or will never be, and why. A wait of the second kind stands until somebody removes it. Work that has started takes none. A task that replaces another takes over its waits. With nothing given, a task waits only for this crew's, as in Infinitary.

**Why:** Crew runs one core for each group, and none knows another's tasks. Infinitary has one core with all projects in it, where a link between any two is its own graph's.

**Infinitary's files it changes:** in `src/core/`: `host.ts`, `services.ts`, and in `orchestrator/`: `crewSupervisor.ts`, `crewSupervisorOptions.ts`, `firstmateTaskTools.ts`, `homeCrew.ts`, `hostOps.ts`, `intake.ts`, `startWakes.ts`, `starts.ts`, `wakes.words.firstmate.starts.test.ts`; and `tests/helpers/crewHarness.ts`, `tests/helpers/wakeWords.ts`. New: `src/core/orchestrator/outsideWaits.ts`.

**Its test:** `src/core/orchestrator/outsideWaits.test.ts`; the links themselves are Crew's: `src/backend/engine/groupLinks.test.ts`, and `npm run engine:roundtrip -- linked`.
