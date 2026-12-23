# H50 — Crew as the engine's host

**What:** the entry Crew's backend loads (`src/crewHost/entry.ts`), which starts one core with Crew's side of Infinitary's host seam (`host.ts`), a fixed policy that turns off what Crew leaves out (`policy.ts`), a new data folder's account and settings (`firstStart.ts`), and what is set once for the process (`process.ts`). `forkChildProcess` takes the environment of the programs it starts. `atWork.ts` tells Crew who is in mid-turn and whether a command goes on between turns, whenever that changed.

**Why:** Infinitary's own host is its desktop app. What is absent in `host.ts` is off in the core; a capability a later part of Crew gives is added there. The entry is typed by Crew's `src/engine/contract.ts`, the one file both sides read.

**Infinitary's files it changes:** `src/core/sql/forkChildProcess.ts`. New: `src/crewHost/`; the type check's settings of `H00` cover it.

**Its test:** `src/crewHost/crewHost.test.ts`, and the round trip (`npm run engine:roundtrip`).
