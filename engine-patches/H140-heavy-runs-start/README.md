# H140 — A declared heavy run starts when the Mac has room

**What:** Crew's host reads the Mac's memory (`src/crewHost/memory.ts`): `vm_stat`, macOS's memory pressure level and the installed memory. A crewmate on this Mac has `pomade-crew-load` only when the host can read it.

**Why:** the line for heavy runs starts nothing without a reading, and Infinitary's reader is on its Electron side, which Crew doesn't take. Every declared run waited for ever, with the reason `unavailable`. With a reading a run may still wait, with the reason `pressure`, while macOS warns of memory pressure: that is the line's rule.

**What else the reading does:** the first mate is told once when a memory warning has lasted two minutes, or a critical level one, and once when it has ended, as Infinitary does it.

**Infinitary's files it changes:** `src/core/orchestrator/homeCrew.ts`, and the list of integration tests in `biome.json`. Crew's own: `src/crewHost/host.ts` (H50) and the new `src/crewHost/memory.ts`.

**Its tests:** `src/crewHost/heavyRun.integration.test.ts`, a whole core with Crew's own host and the real command, and `src/crewHost/memory.test.ts`.
