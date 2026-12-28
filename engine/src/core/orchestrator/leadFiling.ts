import type { WorkShapeAsk } from "@shared/routingPolicy";
import type { TaskService } from "../tasks/taskService";
import { isLead, leadOf } from "./chain";

/**
 * Why a task may not be filed to run as a team lead (`WorkShape.role`), or
 * undefined. A lead works beside its crew in a project of its own copies, so
 * work in a shared folder has none; no lead stands under another; and a
 * program, a review, a reader of strangers' words and the first mate's own
 * step have no crewmate that could lead.
 */
export function leadFilingRefusal(
  tasks: TaskService,
  ask: WorkShapeAsk | undefined,
  place: { parentId?: string | undefined; folder?: unknown; personal: boolean },
): string | undefined {
  if (ask?.role !== "lead") return undefined;
  const { parentId } = place;
  // i18n-exempt: served to the first mate's tools, never shown to a person
  if (parentId && (isLead(tasks.get(parentId)) || leadOf(tasks, parentId)))
    return "A team lead's crew has no lead of its own; leave role out, or file it with no parent.";
  const clash = ask.program
    ? "a program"
    : ask.review_of?.trim()
      ? "a review"
      : ask.unsafe_data_reader
        ? "an unsafe data reader"
        : ask.doer
          ? "your own step"
          : ask.side_effect
            ? "a side-effect task"
            : place.folder || place.personal || ask.in_folder
              ? "work in a folder that tasks share"
              : undefined;
  // i18n-exempt: served to the first mate's tools, never shown to a person
  return clash && `A team lead can't be ${clash}; leave role out.`;
}
