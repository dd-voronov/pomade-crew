import { englishOf, said } from "@shared/i18n/said";
import type { DecisionStore, MergeReceipt } from "../storage/decisionStore";
import type { DirectionApproval, TaskRecord } from "../storage/taskRecords";
import type { CrewSupervisorOptions } from "./crewSupervisorOptions";
import type { HostMergeRules } from "./hostMerges";
import { mergeAnswerWords, type MergeRecheck, target } from "./mergeDirections";
import { hostMergeOf } from "./settleRefusals";

/** The ledger's `version` of a merge the first mate named a direction for: no question was asked of a model. */
const NAMED = "named-by-the-first-mate";

/**
 * Merges under a standing direction where the host has the rules
 * (`HostMergeRules`): the first mate names the direction, and the host's code
 * says whether it covers the merge, here and at every later look. The answer is
 * kept as the merge question's is, in the same ledger, so the gate, a kept
 * approval and the task's record read it the same way. It counts only at the
 * version and in the words it was given for.
 */
export class NamedMerges {
  constructor(
    private readonly host: Pick<CrewSupervisorOptions, "tasks" | "repos" | "now">,
    private readonly ledger: Pick<DecisionStore, "merge" | "recordMerge">,
    private readonly rules: HostMergeRules,
  ) {}

  /** The first mate names a direction for the merge of the task's change, or of the one `review` names. */
  name(
    record: TaskRecord,
    review: string | undefined,
    directionId: string,
  ): MergeReceipt | { refused: string } {
    const at = target(record, review);
    // i18n-exempt: a refusal served to the first mate, never shown to a person
    if (!at) return { refused: "its crewmate has not shown a version of its change to merge." };
    const permitted = this.permits(record, directionId);
    if ("agent" in permitted) return { refused: permitted.agent };
    const { direction } = permitted;
    const receipt = this.ledger.recordMerge(
      record.id,
      at.key,
      this.host.now?.() ?? Date.now(),
      {
        head: at.head,
        version: NAMED,
        stateSha: "",
        contextSha: "",
        choice: `merge:d:${direction.id}`,
        outcome: "answered",
        direction,
      },
    );
    const line = said("mergeDirectionAtVersion", {
      head: at.head.slice(0, 12),
      answer: mergeAnswerWords(receipt),
    });
    this.host.tasks.note(record.id, englishOf(line), {
      news: true,
      data: { mergeDecision: receipt.row, head: at.head, said: line },
    });
    return receipt;
  }

  current(record: TaskRecord, review?: string, head?: string): MergeReceipt | undefined {
    const at = target(record, review);
    if (!at || (head && at.head !== head)) return undefined;
    const receipt = this.ledger.merge(record.id, at.key);
    const { direction } = receipt ?? {};
    if (!receipt || receipt.version !== NAMED || receipt.head !== at.head || !direction)
      return undefined;
    const now = this.permits(record, direction.id);
    return "direction" in now && now.direction.revision === direction.revision
      ? receipt
      : undefined;
  }

  /** Why a kept approval ends: only what `current` no longer reads comes here. */
  async recheck(
    record: TaskRecord,
    _review: string | undefined,
    approval: DirectionApproval,
  ): Promise<MergeRecheck> {
    const now = this.permits(record, approval.id);
    return {
      ends: "agent" in now ? now.agent : englishOf(said("mergeDirectionInvalidated")),
    };
  }

  private permits(record: TaskRecord, directionId: string) {
    return this.rules.permits(hostMergeOf(this.host, record), directionId);
  }
}
