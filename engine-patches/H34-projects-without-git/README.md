# H34 — Projects without git

**What:** the host may say of a project's folder that it has no git repository of its own, whether the person opened it, and who works there (`folders` in the host seam). Such a folder is added as a project of the kind `folder`: no `git init`, nothing written there, and no git command of the app's runs in it, so a repository around it is never touched. A task there waits until the folder is open and nobody else has it, works in the folder itself, and has it until it closes. It has no worktree, no delivery and no merge card, and a report that says the work is finished closes it. With no `folders` given, a plain folder gets a repository, as in Infinitary.

**Why:** Infinitary starts a repository in every folder it is given. Crew's projects may be plain folders, often inside the workspace's own repository, and their files are the Owner's. The way to work there is Infinitary's own folder work (`in_folder`); the patch makes it the only one there, and adds the turns and the close.

**Infinitary's files it changes:** in `src/core/`: `host.ts`, `runbooks/homeRunbooks.ts`, `storage/projectStore.ts`; `workspace/`: `git.ts`, `projectChanges.ts`, `repoRegistry.ts`; `orchestrator/`: `crewFacts.ts`, `crewToolHooks.ts`, `crewTurns.ts`, `crewmatePrograms.ts`, `firstmateContext.ts`, `homeAutomation.ts`, `inPlaceWork.ts`, `intake.ts`, `intentBrief.ts`, `leftoverBranches.ts`, `starts.ts`, `workShape.ts`. In `src/shared/`: `placement.ts`, `repos.ts`, `routingPolicy.ts`. In `tests/helpers/`: `crewHarness.ts`, `statementWalks.ts`. New: `src/core/workspace/folderProjects.ts`, `src/core/orchestrator/folderProjectWork.ts`. It uses `ownCore.ts` of `H49`; Crew's answers come in through `H50`.

**Its test:** `src/core/orchestrator/folderProjectWork.test.ts`.
