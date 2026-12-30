# H141 — One update card for the whole workspace

**What:** a host may set `tellsOfUpdates`: it tells the captain of a new version of the app itself. The engine then writes no update card and takes down the ones it wrote before at its next start. It goes on recording the version, as it does where a package has no notes.

**Why:** Crew runs an engine for each group, and each would tell of the same update on its own screen. Crew tells of it once, on the First Mate's screen (`src/backend/firstMate/updates.ts`).

**Infinitary's files it changes:** in `src/core/`: `firstLaunch.ts`, `host.ts`. Crew's host (`src/crewHost/host.ts`, `H50`) sets it.

**Its test:** `src/crewHost/tellsOfUpdates.test.ts`, over the data folders of two groups. For the tests: `biome.json`.
