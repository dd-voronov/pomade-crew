# H29 — Unsaved files are kept whatever happens

**What:** what an ended task left in its working copy is looked for with `--untracked-files=normal`, in both places that ask whether the copy holds anything: before it is kept, and before the copy goes. A close that comes again when the copy is gone and its branch is not leaves the save made of the copy as it is.

**Why:** with `status.showUntrackedFiles` set to `no`, in the project or for the person, git's status names no untracked file. A copy whose only work was a new file counted as empty and was removed with it. And when the app ended between the copy's removal and its branch's, the next close saved the branch over the earlier save: the unsaved files were only in that save's parent, where nobody looks. This holds with and without a host.

**Infinitary's files it changes:** in `src/core/workspace/`: `workspaceService.ts`, `unmergedWork.ts`. New: `src/core/workspace/keptUntracked.git.test.ts`.

**Its test:** `src/core/workspace/keptUntracked.git.test.ts`.
