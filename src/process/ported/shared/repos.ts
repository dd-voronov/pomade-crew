import type { RepoDelivery as CrewRepoDelivery } from "../../local/shared/repos.ts";
export type RepoDelivery = CrewRepoDelivery;

export type PullRequestDelivery = Exclude<RepoDelivery, "local-only">;

export function opensPullRequest(
  delivery: string | null | undefined,
): delivery is PullRequestDelivery {
  return delivery === "direct-pr" || delivery === "queue-pr";
}
import type { RepoView as CrewRepoView } from "../../local/shared/repos.ts";
export type RepoView = CrewRepoView;


/**
 * A task's own Runs on that names this Mac (`WorkShape.runs_on_ask`,
 * docs/helper.md "A task's own Runs on"); any other value is a device id.
 */
export const RUNS_ON_THIS_MAC = "this-mac";

