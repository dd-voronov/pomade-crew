# H50 — Crew as the engine's host

**What:** the entry Crew's backend loads (`src/crewHost/entry.ts`), which starts one core with Crew's side of Infinitary's host seam (`host.ts`), a fixed policy that turns off what Crew leaves out (`policy.ts`), a new data folder's account and settings (`firstStart.ts`), and what is set once for the process (`process.ts`). `forkChildProcess` takes the environment of the programs it starts. `notes.ts` puts up a card of Crew's own. `atWork.ts` tells Crew who is in mid-turn and whether a command goes on between turns, whenever that changed.

- **The login** (`login.ts`, the entry's second function): who is signed in to the crew's folder, a sign-in by link and code, and a sign-out, all by Claude Code's own commands and apart from any core.
- **Models** (`models.ts`, with patch `H07`): writes Crew's table into the core's slot record and its first mate's setting, and lays what the Agents app calls used up over the readings as a limit of that one model.
- **Limits** (`limits.ts`, with patch `H08`): what crosses of the one account.
- **Pages** (`browserPages.ts`, with patch `H48`): Crew's pages for the crewmates' browsers. What Pomade says of them is heard once the core is up and has read the account's models, and no more once it ends.
- **The Keychain** (`keychain.ts`): only whether Claude Code keeps a login for the folder there and since when. The login itself is never read. In a process with another home than the person's there is none.

- **A task by its id or key** (`task`): whether it is done and what it waits for, which other groups' waits need.

**Why:** Infinitary's own host is its desktop app. What is absent in `host.ts` is off in the core; a capability a later part of Crew gives is added there. The entry is typed by Crew's `src/engine/contract.ts`, the one file both sides read.

**Infinitary's files it changes:** `src/core/sql/forkChildProcess.ts`. New: `src/crewHost/`; the type check's settings of `H00` cover it.

**Its test:** `src/crewHost/crewHost.test.ts`, and the round trip (`npm run engine:roundtrip`).
