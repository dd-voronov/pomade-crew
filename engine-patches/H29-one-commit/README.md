# H29 — The host lands local work as one commit

**What:** a host with `landing` puts approved local work on the main branch itself. The core asks it where it would have merged (`landTaskWork`), after the same last look, and asks it for what it landed wherever it reads what merged: `landedHead`, `commitOnMain`, `taskWorkStatus`, `keepUnlandedWork`, and the starting work of a combining task. A task that goes on after such a merge stands on the landed commit from there. With no `landing`, everything is as Infinitary has it.

- The merge is kept as the task's pending settle from the press on, not only while it waits for a turn, so one that a crash cuts off is asked again at the next start. A first mate's is kept from its last look on, since a pending settle is resumed in the captain's name.
- The crewmate's program is let go before the host is asked: Pomade's git leaves a worktree alone while an agent's program runs in it.

**Why:** Crew lands work as one commit made by `pomade-git`. Git's ancestry can't tell that a squashed branch is in, and the core would keep its commits as unmerged work and leave the task open. The host's side, which makes the landing one that happens once, is Crew's `src/backend/engine/landing.ts`.

**Infinitary's files it changes:** in `src/core/`: `host.ts`, `services.ts`, `homeProjectGit.ts`, `computers/computers.ts`, `workspace/workspaceService.ts`; in `src/core/orchestrator/`: `settleService.ts`, `settleLocks.ts`, `settleHost.ts`, `crewSupervisor.ts`, `crewBrief.ts`. New: `src/core/workspace/hostLanding.ts`. The host gives it through `src/crewHost/`, in `H50-crew-host`.

**Its test:** `src/core/orchestrator/hostLanding.git.test.ts`, and the round trip (`npm run engine:roundtrip`), which lands through `pomade-git`.
