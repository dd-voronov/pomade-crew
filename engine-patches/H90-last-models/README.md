# H90 — The models an account had last

**What:** a host may set `goesByLastModels`. After a start an account's models are then those its last successful read named, in whatever run that was, until the list is read again; also when no read lands. That earlier list is no read: no model is news or gone by it. With nothing read before, and under a host that sets nothing, the shipped list serves, as Infinitary has it.

**Why:** a new model is served before the shipped list names it, and the read waits while a session holds the login's folder, which can take minutes. A crewmate started in that time would work on the family's older model, and the first mate would go to it and back, each change sending its whole conversation anew, past the cache.

**Infinitary's files it changes:** in `src/core/`: `homeAccountStartup.ts`, `host.ts`, `models/accountStore.ts`, `models/servedModels.ts`, `quota/homeQuota.ts`. Crew's host (`src/crewHost/host.ts`, `H50`) sets it.

**Its test:** `src/core/models/accountStore.test.ts`, and `src/crewHost/lastModels.test.ts` over a whole core. For the tests: `biome.json`.
