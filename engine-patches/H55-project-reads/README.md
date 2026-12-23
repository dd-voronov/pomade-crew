# H55 — The first mate reads its projects

**What:** where the host has the list of projects (`HostCapabilities.projects`, patch `H18`), the first mate has `read_project_file` and `search_project` as tools it calls by name, not only as commands. They open the projects on that list and nothing beside them: not the app's own workspace, and not a project the host has taken out of this crew. A link that leads out of a project's folder is refused, as in Infinitary's. With nothing given, only a first mate on commands has them.

**Why:** Crew's first mate has no shell and calls its tools by name. Without these two it starts a crewmate to read one file.

**Infinitary's files it changes:** `src/core/pi/projectReadTools.ts`, `src/core/orchestrator/firstmateTools.ts`.

**Its test:** `src/core/pi/hostProjectReads.test.ts`; that its texts name what it has: `src/crewHost/leftOut.test.ts`.
