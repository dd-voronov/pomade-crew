# H49 — Several cores in one process

**What:** the route to the app's git door, the folder of a message's files and the folder of spilled texts belong to the core that set them. The host runs every entry into a core inside `OwnCore.run`; with none running, they are one value for the process, as Infinitary has them. The other way round, the list of models an account serves is passed on between the cores of a process.

**Why:** Crew runs one core for each top-level group in one process. As variables of a module, the core started last would answer for all. A core reads the list only while no session has the account's folder open, and all groups share that folder: the ones started later would stay on the shipped list.

**Infinitary's files it changes:** `src/core/hostEnv.ts`, `src/core/attachments.ts`, `src/core/overflow.ts`, `src/core/models/accountStore.ts`. New: `src/core/ownCore.ts`, `src/core/models/listsOfCores.ts`.

**Its test:** `src/core/ownCore.test.ts`, `src/core/models/listsOfCores.test.ts`.
