// One operation of the engine's own code on a project, in the process that `steps.ts` ends.

import { pushVersion } from "../../../engine/src/core/workspace/pushVersion.ts";
import { WorkspaceService } from "../../../engine/src/core/workspace/workspaceService.ts";

const [operation = "", given = "{}"] = process.argv.slice(2);
type Work = { cwd: string; repoDir: string; branch: string; taskId: string; head: string; there?: string; copies: string };
const work = JSON.parse(given) as Work;

// The one that ends this process is told which it is.
process.send?.("ready");
await new Promise((resolve) => process.once("message", resolve));

const answer =
  operation === "push"
    ? await pushVersion({ dir: work.cwd, branch: work.branch, head: work.head, there: work.there })
    : await new WorkspaceService({ worktreesDir: work.copies } as never, { pool: false }).retireTaskWorktree(work as never);
console.log(JSON.stringify(answer));
process.exit(0);
