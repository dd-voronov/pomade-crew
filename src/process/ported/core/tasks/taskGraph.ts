import { seatTool } from "../axi/appToolWords";

// The words this file writes inline in its mechanism, as data: each one the upstream expression
// as it is, a function of what it reads (docs/ARCHITECTURE.md, "Lifted words").
export const PORTED_WORDS = {
  // upstream line 1470
  closeWaits: ({ task, names, one, holding, them, blockers }: { task: { key: string }; names: string; one: boolean; holding: readonly unknown[]; them: string; blockers: readonly { key: string }[] }) =>
    `Cannot close ${task.key} while ${one ? "it waits on" : `it waits on ${holding.length} tasks`}: ${names}. Leaving it waiting needs no one: the link already holds ${task.key} until ${one ? "that task closes" : "they close"}. When ${one ? "that task" : "one of them"} does ${task.key}'s work itself, close ${task.key} with ${seatTool("settle_task")} done, why carried_on, carried_by ${one ? blockers[0]?.key : "that task"}. The wait also ends when ${one ? "that task closes" : "they close"}: merge ${them}, close ${one ? "it" : "one"} with ${seatTool("settle_task")} done, why answered, when it is a step whose report was all ${task.key} needed, or drop ${them} if the work is not wanted; remove ${one ? "the" : "a"} wait with ${seatTool("link_tasks")} remove only when it names the wrong task.`,
  // upstream line 565
  carrierSelf: ({ key }: { key: string }) =>
    `Refused: ${key} cannot be replaced by itself.`,
  // upstream line 572
  carrierDropped: ({ other, key }: { other: string; key: string }) =>
      `Refused: ${other} is dropped itself, so it does not do ${key}'s work.`,
};
