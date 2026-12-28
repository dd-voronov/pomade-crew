# H116 — Turns in a project's own folder

**What:** in a project with git, the tasks that work in the project's own folder (`in_folder`) take turns there, as those of a project without git do (patch `H34`). Tasks in working copies of their own, and tasks that only answer, take none.

- **The same folder** goes by the real path: the folder itself, one inside it and one around it are the same; two beside each other are not.
- **Whose it is:** a task has the folder from its start until it closes, or until it has reported, is between turns with nothing left to be told and no job running, and git has nothing uncommitted there. Where git can't tell, it has it until it closes. The person's own uncommitted edits keep it too.
- **The one that gave it back** stays open. The next one's start notes `in_place.gave_back` on its record, and from then on what it is told waits on its lane (`LaneHold` of the kind `folder`) until the folder is free again.
- **Words:** both waits name the task that has the folder.
- **A quit** leaves nothing taken: whose turn it is comes from the task records and git alone. The ready sweep looks each minute, after a turn that may have freed a folder, and after each close.
- **A folder inside the project:** `in_place.folder` is `true` or a path inside the project, such as `private`. The task starts and resumes there, its brief names it, a retry keeps it, and that folder's own git is asked. Nothing sets such a path yet.

A project without git keeps the rules of `H34` as they are.

**Why:** Infinitary lets any number of tasks work in one checkout at once. In Crew such tasks write the Owner's own files, and two at once overwrite each other's work.

**Infinitary's files it changes:** in `src/core/orchestrator/`: `crewFacts.ts`, `crewRuntime.ts`, `crewSessions.ts`, `crewTurns.ts`, `crewWatch.ts`, `inPlaceWork.ts`, `starts.ts`, `workShape.ts`; `src/core/pi/crewTools.ts`; `src/shared/routingPolicy.ts`. Of patch `H34`: `src/core/orchestrator/folderProjectWork.ts`. New: `src/core/orchestrator/folderTurns.ts`.

**Its test:** `src/core/orchestrator/folderTurns.test.ts`, on real folders and real git.
