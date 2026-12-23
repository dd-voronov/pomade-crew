# H03 — The account's folder is the host's, and never deleted

**What:** the host names one Claude Code folder (`nameHostClaudeFolder`), Crew's `Agents/Crew-agent/`. An account's first sign-in goes into it, its record may name it, sessions are read from it, and signing out clears its login only: the folder, and any folder that holds it, is never deleted. With no folder named, everything is as Infinitary has it.

**Why:** Infinitary makes a folder for each account and deletes it on sign-out. Crew's folder also holds the crew's instructions, skills and settings.

**Infinitary's files it changes:** `src/core/claude/claudeAuth.ts`, `src/core/claude/claudeTranscript.ts`. New: `src/core/claude/hostFolder.ts`.

**Its test:** `src/core/claude/hostFolder.test.ts`.
