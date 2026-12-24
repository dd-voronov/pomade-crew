# H36 — The lock on read-only projects

**What:** the host may name folders the crew reads and nobody of it changes (`readOnly` in the host seam, `src/core/workspace/readOnlyFolders.ts`).

- **File tools:** a hook before every tool of Claude Code's refuses `Write`, `Edit`, `MultiEdit` and `NotebookEdit` on a file there, for the first mate, crewmates and their helpers.
- **Shell commands:** the crew's shell program runs each command under the macOS sandbox profile the host names for the session's folder. It is read at each command. An empty file is no lock; a missing one, or no `sandbox-exec`, and the command does not run. A session without that shell gets it when something is locked (`withShellLock`), and does not start if it can't have it.
- **Work:** a task that only answers (a `read-only` constraint in its intent) works in the project's folder itself, with git or without, beside any number of others, and takes no turn there. Every other task there waits until the project is open.

With no `readOnly` given nothing is locked, as in Infinitary.

**Why:** the Owner adds folders for the crew to read. Infinitary has no such project: its tasks work in a copy, but a command may still write anywhere, and making a copy writes in the project's repository.

**Infinitary's files it changes:** `resources/axi-bin/infinitary-crew-shell`; in `src/core/claude/`: `claudeSessionOptions.ts`, `session.ts`; `biome.json`. It also edits `src/core/orchestrator/folderProjectWork.ts` of `H34`. New: `src/core/workspace/readOnlyFolders.ts`, `src/core/claude/claudeReadOnly.ts`. Crew's answers come in through `H50`.

**Its tests:** `src/core/claude/claudeReadOnly.test.ts`, `src/core/claude/claudeReadOnly.integration.test.ts`, `src/core/orchestrator/readOnlyWork.test.ts`. The sandbox itself is tried by Crew's `src/backend/engine/readOnlyFolders.test.ts`.
