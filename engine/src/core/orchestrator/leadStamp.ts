import { TaskService } from "../tasks/taskService";
import type { TaskRecord } from "../storage/taskRecords";
import { kindEstablished } from "../routing/kindClassifier";
import { crewOf, isLead, leadOf } from "./chain";
import { leadFilingRefusal } from "./leadFiling";

const HARD = new Set<string | undefined>(["high", "premium"]);

/**
 * Whether somebody rated the task hard, by the latest word as the routing
 * reads it (`tierFor`): a level it was switched to counts before the one it
 * was filed with. Some kinds of work, such as research, are high by default,
 * and that is nobody's word.
 */
const isRatedHard = ({ shape }: TaskRecord): boolean =>
  shape?.premium_ask === true || HARD.has(shape?.level_ask ?? shape?.intelligence);

/** Whether nobody settled yet who does the task: it never started, and neither its filing nor the attempt it replaces says. */
const isUnsettled = (record: TaskRecord): boolean =>
  record.kind === "work" &&
  record.status === "open" &&
  record.startedAt === null &&
  record.shape?.role === undefined &&
  !record.shape?.escalation;

/**
 * Whether a task becomes a team lead by itself: a change that was rated
 * hard, in a project whose crew can work beside it. What a lead can't be
 * (`leadFilingRefusal`) it doesn't become either.
 */
export function needsLead(tasks: TaskService, record: TaskRecord, isPersonal = false): boolean {
  const { shape } = record;
  if (!shape || !isUnsettled(record) || !isRatedHard(record)) return false;
  if (shape.deliverable !== "change" || shape.kind === "review" || shape.in_place || !record.repoId) return false;
  // A program's part and work in a role of its own have their one doer.
  if (shape.program || shape.program_part || shape.specialist !== undefined) return false;
  if (TaskService.isDeliveryChild(record) || leadOf(tasks, record.id)) return false;
  const ask = {
    role: "lead" as const,
    ...(shape.unsafe_data_reader ? { unsafe_data_reader: true as const } : {}),
    ...(shape.doer ? { doer: shape.doer } : {}),
    ...(shape.side_effect ? { side_effect: true as const } : {}),
  };
  const place = { parentId: record.parentId ?? undefined, repoId: record.repoId, personal: isPersonal };
  return leadFilingRefusal(tasks, ask, place) === undefined;
}

/** As its task starts, with its kind known: work that needs a lead gets the role, for good. Any other record is given back as it is. */
export function stampLead(tasks: TaskService, record: TaskRecord, isPersonal: boolean): TaskRecord {
  if (!needsLead(tasks, record, isPersonal)) return record;
  tasks.placement.setLead(record.id);
  return tasks.get(record.id) ?? record;
}

/**
 * What the first mate is told as it files work: that a hard task runs as a
 * team lead, or why not, and which leads of the project still live, whose
 * work a fault may be in. Empty for an ordinary task beside no lead.
 */
export function leadNote(tasks: TaskService, record: TaskRecord, isPersonal: boolean): string {
  const said: string[] = [];
  // i18n-exempt: served to the first mate's tools, never shown to a person
  if (needsLead(tasks, record, isPersonal))
    said.push(
      kindEstablished(record.shape?.kind_source)
        ? "Rated hard, so it runs as a team lead."
        : "Rated hard, so it runs as a team lead once it proves to be a change.",
    );
  else if (isUnsettled(record) && isRatedHard(record) && record.shape?.in_place && record.shape.deliverable === "change")
    said.push("Rated hard, but its folder is one that tasks share, so it runs with no team lead.");
  const leads = record.repoId
    ? tasks
        .listLive()
        .filter((task) => task.id !== record.id && task.repoId === record.repoId && task.status === "active" && isLead(task) && !crewOf(tasks, task.id).some(({ id }) => id === record.id))
    : [];
  if (leads.length > 0)
    said.push(
      `Team lead${leads.length > 1 ? "s" : ""} still at this project: ${leads.map((task) => `${task.key || task.id} "${task.title}"${task.shape?.lead_end?.merged !== undefined ? ", whose work is merged" : ""}`).join("; ")}. A fault in such a lead's own work goes to it with steer_crewmate; a new wish is better with a new crewmate than with a lead that has done much.`,
    );
  return said.length > 0 ? ` ${said.join(" ")}` : "";
}
