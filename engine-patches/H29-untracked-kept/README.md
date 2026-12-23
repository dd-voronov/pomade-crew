# H29 — Untracked files are kept whatever git is told to show

**What:** what an ended task left in its working copy is looked for with `--untracked-files=normal`, in both places that ask whether the copy holds anything: before it is kept, and before the copy goes.

**Why:** with `status.showUntrackedFiles` set to `no`, in the project or for the person, git's status names no untracked file. A copy whose only work was a new file counted as empty and was removed with it. This holds with and without a host.

**Infinitary's files it changes:** in `src/core/workspace/`: `workspaceService.ts`, `unmergedWork.ts`. New: `src/core/workspace/keptUntracked.git.test.ts`.

**Its test:** `src/core/workspace/keptUntracked.git.test.ts`.
