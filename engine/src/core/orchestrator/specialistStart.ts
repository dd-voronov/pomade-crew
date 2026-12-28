import { join } from "node:path";
import type { WorkShapeAsk } from "@shared/routingPolicy";
import type { SpawnIntent } from "./intentBrief";
import {
  type HostSpecialist,
  hostSpecialists,
  type SpecialistPlace,
  unknownSpecialist,
} from "./specialists";

export type StartSpecialistInput = {
  specialist: string;
  title: string;
  goal: string;
  userWords?: string;
  where?: SpecialistPlace;
  documents?: string[];
};

/** The project it is started in, as the caller found it. */
type Place = { id: string; path: string; kind: string } | undefined;

export type SpecialistFiling = {
  title: string;
  intent: SpawnIntent;
  repoId?: string;
  shape: WorkShapeAsk;
};

const byDefault = (project: Place): SpecialistPlace =>
  !project ? "none" : project.kind === "folder" ? "folder" : "worktree";

/** What `where` asks of the task: what it delivers, and into what. */
function placeShape(where: SpecialistPlace, folder: string | undefined): WorkShapeAsk {
  if (where === "folder")
    return { in_folder: true, ...(folder === undefined ? {} : { folder_inside: folder }) };
  // Its result goes in when the captain accepts it, and never by itself.
  return where === "worktree" ? { kind: "chore", delivery_ask: "local-only", rigor_ask: "quick" } : { kind: "research" };
}

/**
 * The commission of a specialist's task, for the first mate and a team lead
 * alike, or one sentence saying why there is none.
 */
export function specialistFiling(
  input: StartSpecialistInput,
  project: Place,
): SpecialistFiling | { refused: string } {
  const name = input.specialist.trim();
  const found: HostSpecialist | undefined = hostSpecialists()
    ?.list(project?.path)
    .find((each) => each.name === name);
  if (!found) return { refused: unknownSpecialist(name, project?.path) };
  const where = input.where ?? found.where ?? byDefault(project);
  // i18n-exempt: served to the model that starts one, never shown to a person
  if (where !== "none" && !project)
    return { refused: `where ${where} needs a project. Without one it can only answer, with where none.` };
  if (where === "worktree" && project?.kind === "folder")
    return { refused: "This project has no git, so there is no working copy to make: use where folder or none." };
  const closed =
    where === "folder" && project
      ? hostSpecialists()?.closedTo(found.folder ? join(project.path, found.folder) : project.path)
      : undefined;
  if (closed) return { refused: closed };
  if (!input.title.trim() || !input.goal.trim())
    return { refused: "Give the task a title and a goal, saying what done looks like." };
  return {
    title: input.title,
    intent: {
      goal: input.goal.trim(),
      userWords: input.userWords?.trim() ?? "",
      constraints: where === "none" ? [{ kind: "read-only" }] : [],
    },
    ...(project ? { repoId: project.id } : {}),
    shape: {
      specialist: name,
      ...placeShape(where, found.folder),
      ...(found.model ? { intelligence: found.model } : {}),
      ...(input.documents ? { documents: input.documents } : {}),
    },
  };
}

/**
 * Why a task may not be filed as a specialist's, or undefined. Who starts one
 * comes by `specialistFiling`; this holds for every other door.
 */
export function specialistFilingRefusal(
  ask: WorkShapeAsk | undefined,
  replaces: { specialist?: string } | null | undefined,
): string | undefined {
  // i18n-exempt: served to the first mate's tools, never shown to a person
  if (replaces?.specialist)
    return `That task is the specialist "${replaces.specialist}"'s: start another of it for the work done again.`;
  if (!ask?.specialist) return undefined;
  const clash = ask.role
    ? "a team lead"
    : ask.program
      ? "a program"
      : ask.review_of?.trim()
        ? "a review"
        : ask.unsafe_data_reader
          ? "an unsafe data reader"
          : ask.doer || ask.internal_step
            ? "your own step"
            : ask.side_effect
              ? "a side-effect task"
              : ask.runs_on_ask?.trim()
                ? "work on another computer"
                : undefined;
  return clash && `A specialist's task can't be ${clash}.`;
}
