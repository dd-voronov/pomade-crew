// The key of a project's next task: the project's two to four letters and a number, `QUIZ-3`.

import { deriveProjectKey } from "../process/ported/core/tasks/projectKey.ts";
import { ownerFolderOf, taskPlaceOf } from "../tasks/record.ts";

/** `folders` are those of all tasks there are. The name makes the letters of a project that has no task yet. */
export function nextKey(folders: readonly string[], project: { id: string; name: string }): { key: string; seq: number } {
  const places = folders.flatMap((folder) => taskPlaceOf(folder) ?? []);
  const owner = ownerFolderOf(project.id);
  const own = places.filter((place) => place.owner === owner).sort((a, b) => b.seq - a.seq);
  const others = places.filter((place) => place.owner !== owner).map(({ prefix }) => prefix);
  const prefix = own[0]?.prefix ?? deriveProjectKey(project.name, others);
  const seq = (own[0]?.seq ?? 0) + 1;
  return { key: `${prefix}-${seq}`, seq };
}
