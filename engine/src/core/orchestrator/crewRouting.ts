import type { TaskRecord } from "../storage/taskRecords";
import type { TaskService } from "../tasks/taskService";
import { FIRSTMATE_CARD_PREFIX } from "./cardIds";
import { leadOf } from "./chain";
import type { FirstmateHooks } from "./crewSupervisorOptions";
import type { TypedWake, WakeFacts } from "./wakes";

/**
 * The one place that decides which agent hears of a task. Every wake of the
 * supervisor passes the hooks it was given (`CrewSupervisor.setFirstmateHooks`),
 * so a wake about a task of a team lead's crew goes to the lead's lane here
 * and to nobody else. What names no task, or one with no lead above it, goes
 * to the first mate.
 */
export function routedToLeads(
  hooks: FirstmateHooks,
  tasks: TaskService,
  toLead: (lead: TaskRecord, wake: TypedWake, ref: string) => number | null,
): FirstmateHooks {
  const leadFor = (wake: TypedWake, ref: string | undefined): TaskRecord | undefined =>
    ref === undefined || staysFirstmates(wake.facts) ? undefined : leadOf(tasks, ref);
  /** What the lead's lane answered, or undefined when the first mate must hear it. */
  const told = (wake: TypedWake, ref: string | undefined): { row: number | null } | undefined => {
    const lead = leadFor(wake, ref);
    if (!lead || ref === undefined) return undefined;
    try {
      return { row: toLead(lead, wake, ref) };
    } catch (caught) {
      console.warn("[crew] a team lead's lane took no wake, so the first mate hears it:", caught);
      return undefined;
    }
  };
  return {
    ...hooks,
    notifyOp: (wake, origin, ref) => {
      const heard = told(wake, ref);
      return heard ? heard.row : hooks.notifyOp(wake, origin, ref);
    },
    ...(hooks.notifyCaptainChoice
      ? {
          notifyCaptainChoice: (wake: TypedWake, ref?: string) => {
            if (!told(wake, ref)) hooks.notifyCaptainChoice?.(wake, ref);
          },
        }
      : {}),
  };
}

/**
 * A choice on the first mate's own card is its to carry out, whatever task
 * the card names, and so is a yes the captain wants kept as a direction.
 */
function staysFirstmates(facts: WakeFacts): boolean {
  return (
    facts.kind === "card-choice" &&
    facts.to === "firstmate" &&
    (facts.card.id?.startsWith(FIRSTMATE_CARD_PREFIX) === true || facts.standing !== undefined)
  );
}
