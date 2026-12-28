# H100-programs — Programs under Crew's guards

**What:** a crewmate's program, a script that files many parts as tasks of their own, with what Crew holds around it.

- **The parts that start with no question** (`programRules.ts`): the host names their number (`HostCapabilities.programRules`), counted over all programs of one task. Past it `start_program`, and a raise of the bound by the crewmate or the first mate, files nothing until the captain named that very number: in words of their own that reached the task, or on the button they pressed. What a card says, what the first mate passes on and a choice the app made by itself never count.
- **One cost limit** (`costLimitStore.ts`, `costLimits.ts`): what a program and its parts cost counts to the task whose crewmate started it. The link is the one a follow-up has too, so only a task with a program's shape counts. The limit's card stands on the starter and pauses all of it, and what still waited to start under it waits for the answer.
- **It ends with its starter**: a program is dropped, its script stopped and its parts closed with their work kept, once the task that started it closes or goes back to the backlog.
- **The captain's pause** (`restartHold.ts`, `starts.ts`) of a crewmate covers its program and the parts, and a part waits to start while its program is held.
- **A finished part** (`reportSorting.ts`) that also declares itself finished is read and closed by its program, not by the first mate.
- **A project without git** says why it runs no program.

**Why:** programs spend the captain's plan. Infinitary leaves the question to the crewmate, counts each part to a limit of its own and lets a program outlive its starter. With no `programRules` from the host the number is not held, as in Infinitary.

**Infinitary's files it changes:** in `src/core/orchestrator/` `crewmatePrograms.ts`, `firstmateTaskTools.ts`, `costLimits.ts`, `starts.ts`, `reportSorting.ts`, `intake.ts`, `intentBrief.ts`, `crewCore.ts`, `crewSupervisor.ts`, `homeCrew.ts`, `homeFirstmate.ts` and the options of the last three; `src/core/storage/costLimitStore.ts`, `src/core/restartHold.ts`, `src/core/host.ts`, and `src/crewHost/` of `H50`. New: `src/core/orchestrator/programRules.ts`. The words the crew reads are in `engine-exceptions/programs.json`.

**Its test:** `src/core/orchestrator/programRules.test.ts`, and the round trip's `programs`. `crewPrograms.test.ts` and `wakes.words.firstmate.starts.test.ts` hold Crew's words on a reached bound.
