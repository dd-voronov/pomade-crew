import { isHostAssessment } from "@shared/planCritique";
import type { WorkShape } from "@shared/routingPolicy";
import { seatTool } from "../axi/appToolWords";
import type { HostDocuments } from "../host";
import { OwnCoreValue } from "../ownCore";
import type { Given } from "../session/given";
import type { TaskRecord } from "../storage/taskRecords";
import type { TaskService } from "../tasks/taskService";
import { isLead } from "./chain";
import type { CrewSupervisorOptions } from "./crewSupervisorOptions";

/**
 * The documents a brief names (`WorkShape.documents`). With a host that
 * hands them over, whoever writes a brief names what its crewmate must read
 * or says that it needs nothing, and nothing is filed or started without
 * that. A task filed by the app itself, or before anybody was asked, has
 * none on its record, and its brief says nothing of them.
 */

const host = new OwnCoreValue<HostDocuments>();

/** Named once as the core starts (`HostCapabilities.documents`); absent, nobody is asked for documents. */
export function nameHostDocuments(documents: HostDocuments | undefined): void {
  host.set(documents);
}

/** What the tools say of the field. The rule is the first mate's, in its prompt. */
export const DOCUMENTS_DESCRIPTION =
  "The files its crewmate must read for this work, each by its path in the project, or by its whole path in another project of the group; [] when it needs none. The app hands them over with the brief.";

/** Why a brief that says nothing of documents is refused, or undefined. */
export function documentsUnsaid(named: readonly string[] | undefined): string | undefined {
  return named !== undefined || !host.get()
    ? undefined
    : // i18n-exempt: served to the model that writes the brief, never shown to a person
      "Name in documents the files its crewmate must read for this work, how the project's checks are run among them, or pass [] when it needs none.";
}

/** The first part of a plan that says nothing of documents, or names one that lies in no project of the group. */
export function partDocumentsRefusal(
  options: Pick<CrewSupervisorOptions, "repos">,
  parts: readonly { id: string; repo?: string | undefined; documents?: string[] | undefined }[],
  /** The project a part is for. */
  repoOf: (repo: string | undefined) => string | null | undefined,
): string | undefined {
  for (const part of parts) {
    const unsaid = documentsUnsaid(part.documents);
    // i18n-exempt: served only to the model that declares the chain
    if (unsaid) return `part ${part.id} says nothing of documents. ${unsaid}`;
    const checked = checkDocuments(options, part.documents, repoOf(part.repo) ?? null, true);
    if ("refused" in checked) return `part ${part.id}: ${checked.refused}`;
  }
  return undefined;
}

function placesOf(
  { repos }: Pick<CrewSupervisorOptions, "repos">,
  repoId: string | null,
  copy?: string,
) {
  return {
    project: (repoId ? repos.get(repoId)?.path : undefined) ?? null,
    ...(copy ? { copy } : {}),
    projects: repos.list().map(({ path }) => path),
  };
}

/** The names as the record keeps them, or what is wrong with one; nothing where none were given. */
export function checkDocuments(
  options: Pick<CrewSupervisorOptions, "repos">,
  named: readonly string[] | undefined,
  repoId: string | null,
  /** The work starts after other work, which may write them. */
  mayCome: boolean,
  copy?: string,
): { documents?: string[] } | { refused: string } {
  const documents = host.get();
  if (!named || !documents) return {};
  const checked = documents.check(named, placesOf(options, repoId, copy), mayCome);
  return "refused" in checked ? checked : { documents: checked.documents };
}

/** What the filing's answer adds when a named document is not there yet: a slip in a path shows at once. */
export function documentsNotYet(
  options: Pick<CrewSupervisorOptions, "repos">,
  record: Pick<TaskRecord, "shape" | "repoId"> | undefined,
): string {
  const named = record?.shape?.documents;
  if (!named?.length) return "";
  const checked = host.get()?.check(named, placesOf(options, record?.repoId ?? null), true);
  if (!checked || "refused" in checked || !checked.notYet.length) return "";
  // i18n-exempt: served to the first mate's tool, never shown to a person
  return ` Not there yet: ${checked.notYet.join(", ")}. The brief takes it as it is when the task starts; if the path is wrong, correct it with ${seatTool("update_task")} documents.`;
}

/** Whose documents a task reads, and whether whole. A part of a program is only told where they lie: many run at once. */
function sourceOf(
  tasks: TaskService,
  record: TaskRecord,
): { shape: WorkShape | null | undefined; nameOnly?: true } {
  const own = record.shape;
  if (own?.documents) return { shape: own };
  const parent = record.parentId ? tasks.get(record.parentId) : undefined;
  // A review judges the work against what its builder was given.
  if (own?.kind === "review" && !isHostAssessment(own)) return { shape: parent?.shape };
  if (own?.program_part && parent)
    return {
      shape: parent.shape?.documents ? parent.shape : tasks.crewFilingOrigin(parent.id)?.shape,
      nameOnly: true,
    };
  return { shape: undefined };
}

/** The section of a fresh brief; undefined for a task on whose record nobody said anything of documents. */
export function documentsSection(
  options: Pick<CrewSupervisorOptions, "repos" | "tasks">,
  record: TaskRecord | undefined,
): Given | undefined {
  const documents = host.get();
  if (!record || !documents) return undefined;
  const { shape, nameOnly } = sourceOf(options.tasks, record);
  if (!shape?.documents || (nameOnly && !shape.documents.length)) return undefined;
  return documents.brief(
    shape.documents,
    {
      ...placesOf(options, record.repoId, record.worktreeDir || undefined),
      ...(isLead(record) ? { role: "team-lead" as const } : {}),
      ...(record.shape?.specialist ? { role: "specialist" as const } : {}),
    },
    nameOnly,
  );
}
