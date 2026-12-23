# H57 — One reader of macOS's privacy log

**What:** the core looks for crewmates stuck on a question of macOS's by reading the system's log with a `log stream` program that runs as long as the core does. The cores of one process share one such program (`src/core/privacy/sharedPrivacyLog.ts`): the first to ask starts it, each gets every line, and it ends with the last. A core that comes later hears the lines from then on.

**Why:** Crew runs a core for each group. One program reads the same log for all of them; one each is waste.

**Infinitary's files it changes:** `src/core/devices/homeDevices.ts`. New: `src/core/privacy/sharedPrivacyLog.ts`.

**Its test:** `src/core/privacy/sharedPrivacyLog.test.ts`.
