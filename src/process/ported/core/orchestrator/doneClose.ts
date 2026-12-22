import { seatTool } from "../axi/appToolWords";
import type { TaskRecord } from "../../../local/core/storage/taskRecords.ts";
import { describeStatus } from "../../../local/core/orchestrator/settleService.ts";

// The words this file writes inline in its mechanism, as data: each one the upstream expression
// as it is, a function of what it reads (docs/ARCHITECTURE.md, "Lifted words").
export const PORTED_WORDS = {
  // upstream line 178
  refused: ({ handle, why }: { handle: string; why: string }) =>
      `Cannot close ${handle} as done: ${why}`,
  // upstream line 187
  underWay: () =>
      "another settle of it is already in progress. Wait for its outcome.",
  // upstream line 666
  alreadyClosed: ({ record }: { record: TaskRecord }) =>
    `it is already ${describeStatus(record)}.`,
  // upstream line 195
  needsWhy: () =>
        "name why it is done with why, or pass the captain's words that ask this close.",
  // upstream line 199
  needsCarrier: () =>
      "carried_on needs carried_by, the task carrying this task's work.",
  // upstream line 209
  needsRelease: () =>
      "released needs evidence: the release and what shows it delivered the work.",
  // upstream line 211
  needsResult: () =>
      "finished needs evidence: the completed result and what verifies it.",
  // upstream line 217
  needsDelivery: () =>
        "merged needs delivered_in, the pull request or the commit on the main branch that holds its work.",
  // upstream line 95
  deliveryUnread: ({ named }: { named: string }) =>
    `delivered_in "${named}" names neither a pull request number nor a commit; name one, such as 812 or a commit id.`,
  // upstream line 343
  cardAsks: ({ asking }: { asking: { title: string } }) =>
    `its card "${asking.title}" still asks the captain.`,
  // upstream line 400
  stillWorking: () =>
      "its crewmate is still working; wait for its report.",
  // upstream line 414
  notReported: () =>
    "its crewmate has not reported yet.",
  // upstream line 126
  ownOpenCarried: () =>
  "When another task carries its work, close this one with why carried_on.",
  // upstream line 128
  ownOpen: ({ upstream, name, carried }: { upstream: boolean; name: string; carried: string }) =>
  upstream
    ? `its own pull request ${name} to the original project is still open, and that project's maintainers merge it: leave this task open while its crewmate follows their answer. ${carried}`
    : `its own pull request ${name} is still open. Its merge card merges it: steer its crewmate with ${seatTool("steer_crewmate")} to show it. ${carried}`,
  // upstream line 709
  notMerged: () =>
      "the pull request or commit it names does not read merged on the main branch.",
  // upstream line 727
  notStarted: () =>
      "it has not started, and the close names nowhere else its work went; name the task carrying it on, or the pull request, commit or release that delivered it.",
  // upstream line 735
  workNotMerged: () =>
      "its working copy holds work that is not merged, and the close names nowhere else it went; name the pull request or commit that holds it, the release, or the task carrying it on.",
  // upstream line 467
  commitMissing: ({ short }: { short: string }) =>
        `Commit ${short} could not be found`,
  // upstream line 473
  commitRead: ({ on, short }: { on: boolean; short: string }) =>
          on
            ? `Commit ${short} is on the main branch`
            : `Commit ${short} is not on the main branch`,
  // upstream line 503
  ownPullOpen: ({ why, name }: { why: string | undefined; name: string }) =>
            why === "carried_on"
              ? `Its own pull request ${name} was open`
              : `Its own pull request ${name} is still open`,
  // upstream line 540
  carriedBy: ({ carrier }: { carrier: { key: string; id: string } }) =>
        `Carried on by ${carrier.key || carrier.id}`,
  // upstream line 561
  evidenceNamed: ({ why, evidence }: { why: string | undefined; evidence: string }) =>
          why === "released"
            ? `Release named by the first mate: ${evidence}`
            : `Result named by the first mate: ${evidence}`,
  // upstream line 795
  mergedIn: ({ name }: { name: string }) =>
          `Merged in ${name}.`,
  // upstream line 801
  closedMerged: ({ handle, merged, factLine }: { handle: string; merged: { text: string }; factLine: string }) =>
      `Closed ${handle} as done. ${merged.text}${factLine}`,
  // upstream line 811
  closedAs: ({ handle, close, words, factLine }: { handle: string; close: { reason: string }; words: string | undefined; factLine: string }) =>
      `Closed ${handle} as ${close.reason}${words ? " on the captain's word" : ""}.${factLine}`,
};
