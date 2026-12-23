# H49 — Several cores in one process

**What:** the route to the app's git door, the folder of a message's files and the folder of spilled texts belong to the core that set them. The host runs every entry into a core inside `OwnCore.run`; with none running, they are one value for the process, as Infinitary has them.

**Why:** Crew runs one core for each top-level group in one process. As variables of a module, the core started last would answer for all.

**Infinitary's files it changes:** `src/core/hostEnv.ts`, `src/core/attachments.ts`, `src/core/overflow.ts`. New: `src/core/ownCore.ts`.

**Its test:** `src/core/ownCore.test.ts`.
