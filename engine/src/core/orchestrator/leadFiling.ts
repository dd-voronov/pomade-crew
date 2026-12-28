import type { WorkShapeAsk } from "@shared/routingPolicy";
import type { TaskRecord } from "../storage/taskRecords";
import { TaskService } from "../tasks/taskService";
import { isLead, leadOf } from "./chain";

/**
 * Why a task may not be filed to run as a team lead (`WorkShape.role`), or
 * undefined. A lead works beside its crew in a project of its own copies, so
 * work in a shared folder has none; no lead stands under another; and a
 * program, a review, a reader of strangers' words and the first mate's own
 * step have no crewmate that could lead. Nor may a task stand under a lead of
 * another project.
 */
export function leadFilingRefusal(
  tasks: TaskService,
  ask: WorkShapeAsk | undefined,
  place: {
    parentId?: string | undefined;
    repoId?: string | null | undefined;
    folder?: unknown;
    personal: boolean;
  },
): string | undefined {
  const above = leadAbove(tasks, place.parentId);
  if (above?.repoId && place.repoId !== above.repoId) return elsewhere(above);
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

/** The lead a task filed or put under `parentId` would work for. */
function leadAbove(tasks: TaskService, parentId: string | null | undefined): TaskRecord | undefined {
  const above = parentId ? tasks.get(parentId) : undefined;
  return above && isLead(above) && !TaskService.isClosed(above)
    ? above
    : above && leadOf(tasks, above.id);
}

/** What every task of a team lead's crew is filed and started with: its lead's branch, merged on this Mac, never on its own. */
type CrewBranchAsk = { into: string; delivery_ask: "local-only"; autonomy_ask: false };

function askOnBranch(lead: TaskRecord | undefined): CrewBranchAsk | undefined {
  return lead?.branch && !lead.deviceId
    ? { into: lead.branch, delivery_ask: "local-only", autonomy_ask: false }
    : undefined;
}

/**
 * What a task is filed with, once it stands under a team lead: its work goes
 * into the lead's branch, whoever files it. A review and a program keep
 * their own ways. Any other ask is given back as it is.
 */
export function filedUnderLead<Ask extends { parent?: string; shape?: WorkShapeAsk }>(
  tasks: TaskService,
  ask: Ask,
): Ask {
  if (!ask.parent || ask.shape?.program || ask.shape?.review_of) return ask;
  // A specialist that writes in the project's folder has no branch to bring into the lead's.
  if (ask.shape?.specialist && ask.shape.in_folder) return ask;
  const branch = askOnBranch(leadAbove(tasks, tasks.resolve(ask.parent)?.id));
  return branch ? { ...ask, shape: { ...ask.shape, ...branch } } : ask;
}

/**
 * The same as its task starts, for one that was filed before its lead had a
 * branch, or put under the lead later. Any other record is given back as it is.
 */
export function stampCrewBranch(tasks: TaskService, record: TaskRecord): TaskRecord {
  const { shape } = record;
  if (shape?.program || shape?.program_part || shape?.in_place || TaskService.isDeliveryChild(record))
    return record;
  const branch = askOnBranch(leadOf(tasks, record.id));
  if (!branch || shape?.into === branch.into) return record;
  tasks.placement.setCrewBranch(record.id, branch.into);
  return tasks.get(record.id) ?? record;
}

/**
 * Why an edit may not take work of a team lead's crew off the lead's branch,
 * nor put work under a lead that did not start from there, or undefined.
 */
export function crewEditRefusal(
  tasks: TaskService,
  record: TaskRecord,
  edit: { into?: unknown; delivery?: unknown; project?: unknown; parent?: string | null },
): string | undefined {
  const lead = leadOf(tasks, record.id);
  const next = edit.parent ? leadAbove(tasks, tasks.resolve(edit.parent)?.id) : undefined;
  // i18n-exempt: served to the first mate's tools, never shown to a person
  if (next && next.id !== lead?.id) {
    if (record.status !== "open")
      return `${nameOf(record)} has started, and the crew of ${nameOf(next)} starts from that team lead's branch; file it anew under the lead.`;
    if (next.repoId !== record.repoId) return elsewhere(next);
  }
  if (!lead || (edit.into === undefined && edit.delivery === undefined && edit.project === undefined))
    return undefined;
  // i18n-exempt: served to the first mate's tools, never shown to a person
  return `${nameOf(record)} is of the crew of ${nameOf(lead)}: its work goes into that team lead's branch, so its project, into and delivery stay as they are.`;
}

const nameOf = (record: TaskRecord): string => `${record.key || record.id} "${record.title}"`;

const elsewhere = (lead: TaskRecord): string =>
  // i18n-exempt: served to the first mate's tools, never shown to a person
  `The crew of ${nameOf(lead)} works in that team lead's project, since its work goes into the lead's branch; leave parent out for work in another one.`;
