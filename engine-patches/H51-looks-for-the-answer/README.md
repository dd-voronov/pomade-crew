# H51 — A warm cache while a crewmate waits for the captain

**What:** a host may give `quietLooks`. With `forCaptain`, the quiet look, which Infinitary sends only while a crewmate waits for a time, also goes to one that waits for the captain: its card is up, or it said that it waits for them. Not one whose card the captain put off or that is in the backlog. With `restAtUse`, no look goes while a limit of the account that has not reset is used to that share, as its sessions last told. All of Infinitary's own rules stand: four in a row at most, none on a held lane, only for a cache of an hour. A host that gives nothing has Infinitary's behaviour.

**Why:** the Owner may take hours to answer. A look reads the conversation from the cache at a tenth of the price of writing it anew, so about four hours of waiting cost less than one cold start.

**Infinitary's files it changes:** in `src/core/`: `host.ts`, `services.ts`, `quota/pushedQuota.ts`; in `src/core/orchestrator/`: `crewSupervisorOptions.ts`, `crewWatch.ts`, `homeCrew.ts`, `idleLadder.ts`, `quietLook.ts`. For the tests: `tests/helpers/crewHarness.ts`.

**Its test:** two cases in `src/core/orchestrator/quietLook.crew.test.ts`, and "how far the nearest limit is used" in `src/core/quota/pushedQuota.test.ts`.
