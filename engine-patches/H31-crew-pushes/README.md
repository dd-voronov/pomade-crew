# H31 — The app pushes a task's branch, not its crewmate

**What:** with a host's `pushes`, the app itself sends the branch a crewmate's working copy is on, at the committed version: when `show_merge_card` or `open_change` is called, and with `check_change` once the branch is there (a Careful change's repair only when it is declared). The version is read first, so the host's look at it (H30) comes before every push. What the host has is replaced only if the new version builds on it or the app sent it itself; anybody else's commits stop the push with words. A crewmate's key opens no push at the app's git endpoint. Without a host crewmates push, as in Infinitary.

**Why:** a push can't be taken back, and it takes each commit of a branch along. Copies of private files have to be out before it, which nobody can hold a shell to.

The sentences that told crewmates to push are in `engine-exceptions/pushes.json`.

**Infinitary's files it changes:** in `src/core/`: `host.ts`, `services.ts`, `homeProjectGit.ts`, `computers/computers.ts`, `workspace/workspaceService.ts`; in `src/core/forge/gitEndpoint/`: `gitEndpoint.ts`, `openGitRoute.ts`, `refRule.ts`, `refRule.test.ts`; in `src/core/orchestrator/`: `changeContext.ts`, `changeDelivery.ts`, `changePublication.ts`, `checkChangeTool.ts`, `mergeCardSteps.ts`. New: `src/core/workspace/pushVersion.ts`, `src/core/orchestrator/appPushes.git.test.ts`.

**Its tests:** `src/core/orchestrator/appPushes.git.test.ts`, the last one in `src/core/forge/gitEndpoint/refRule.test.ts`.
