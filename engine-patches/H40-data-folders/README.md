# H40 — The working copies in one folder the host names

**What:** a host may name the folder of the working copies (`workingCopiesDir` in the host seam). The core then keeps them in `tasks`, `pool`, `seeds` and `trash` there, on the volume of its data, since it moves folders between the four and its data by renaming. A host that names none has Infinitary's four folders among its data. The two cleaning runbooks name both places.

**Why:** Pomade skips a folder named `.pomade` at any depth, when it searches, watches and keeps local history. Crew puts both a group's data and its working copies under one, `engine/<group>/.pomade/data` and `.pomade/worktrees`; names the folders carry inside a `.pomade` are short ones. Everything of Infinitary that asks whether a folder is a working copy compares it with `AppPaths.worktreesDir`, so the one place that makes the paths is the one that changes. The parts that spell `worktrees` themselves (moving the home, the folder move, another computer's helper) are left out of Crew.

**Infinitary's files it changes:** `src/core/host.ts`, `src/core/paths.ts`, `src/core/services.ts`; under `resources/runbooks/computer-cleanup/skills/`: `computer-cleanup/SKILL.md`, `disk-cleanup/SKILL.md`.

**Its test:** `src/core/workspace/workingCopiesFolder.test.ts`, and the round trip (`npm run engine:roundtrip`).
