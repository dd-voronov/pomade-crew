# H04 — What a session reads, given by the host

**What:** the host may name what every coding session reads as its project's instructions and which folders of skills it has (`nameHostResources` in `src/core/session/hostResources.ts`, one for the process). The instructions are asked for at each attach by the session's folder and take the place of the project's own file; the skills come ahead of the working copy's own. With nothing named, a session reads its working copy alone, as in Infinitary.

**Why:** Infinitary keeps a person's Claude Code settings off and gives a session the project's `CLAUDE.md` or `AGENTS.md` alone, with no `@imports`. Crew's agents also read the instructions of `Agents/Crew-agent` and of the workspace, imports followed, and have the skills of `Agents/Crew-agent/skills`. Crew's side is `src/backend/engine/instructions.ts` in Crew's code; patch `H50` hands it on. The first mate has no working copy: its instructions are a section of its context (patch `H10`).

**Infinitary's files it changes:** `src/core/session/projectResources.ts`. New: `src/core/session/hostResources.ts`.

**Its test:** `src/core/session/hostResources.test.ts`.
