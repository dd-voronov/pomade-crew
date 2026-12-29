---
doc: docs/modules/groups.md
audience: engineers, product
holds: groups of projects — whose work a task and a card are, a project that moves to another group, what the crew may do in a project, work in the folder of a project without git and the queue for it, the group's document GROUP.md, the API, tests and known limits
kind: reference
---

# Groups, access and work without git

A **group** is a top-level group of Pomade's sidebar with every project inside it, those of its sub-groups too
(`src/groups/tree.ts`). The Workspace and a project in no group have none.

## Whose work a task is

A task's record keeps the group it was started for, `groupId`, null for none. It stays when the project moves. A task
nobody has started, one in the queue too, is its project's group's: the field has the group of its filing, and the start
writes the one of that moment. A card is its task's group's, a card a group owns is
that group's, and any other is its project's group's. `tasks.list`, `cards.list` and `cards.search` take a `groupId`.

`src/backend/groups.ts` reads `project.list` when Crew connects, when Pomade is ready and at each event of a project.
What it saw last is in the app's machine-local state, `groups.json`, so a move made while Crew was not running is
noticed too.

**A project moved to another group.** What is at work there stays with the agent that started it, and so do its cards;
new work, and what is filed there and not started, is the new group's. That agent is told, in one text for all its tasks there; so are the Group Leaders of the two
groups, with their next turn, where there are any (`groupNews.ts`). A move inside one top-level group, and a rename, change nothing.

**A new project** comes from the Owner in Pomade, or from Crew: the group's leader prepares it and the Owner presses
([Group Leader](group-leader.md), "A new project"). Crew creates no groups, and moves, renames and removes no project.

With Crew's own sessions a group also has a choice of [what merges without the Owner](../ARCHITECTURE.md#merges-and-the-standing-directions), and the
[First Mate](first-mate.md) stands above all groups.

## What the crew may do in a project

| Project | Until the Owner says otherwise | A crewmate works in |
|---|---|---|
| has a git repository of its own | open | a worktree |
| has none, is a folder inside another repository, or is itself a worktree | read-only | the project's folder itself, once it is open |

The Owner opens a project, once, or sets any project to read-only, on Crew's screen ([Group Leader's screen](group-leader-screen.md), "The Group popup"), or asks the group's leader, which
does it by `pomade-crew settings project` and names where they asked ([Group Leader](group-leader.md), "Settings"). No other agent's command does it, and
`groups.setAccess` answers Crew alone. A start in a read-only project is refused, whatever the task is, and the refusal
says what to ask the Owner. A crewmate at work goes on when its project is set to read-only.

The choice is in `<workspace>/Apps/pomade-crew/access/<owner>.json`, the owner's folder name as for tasks
(`src/backend/projectAccess.ts`). A file that cannot be read opens nothing. Open is what a git project is anyway, so
opening one keeps no file, and its folder is read-only again should it lose its git.

## Work in the folder itself

The task's record has `inFolder` and no `branch` and no `worktreeDir`. No `.crew/` folder is made, and a start with
`--delivery direct-pr` or `--main pull` is refused. A task can be filed in a read-only project: only its start is refused.

**The end of it.** There is nothing to merge or to discard, so Crew refuses a card with either. In place of a merge
card the crewmate shows one note that says what it changed (`emit --answering`), and the Owner's **Done** on it ends the
crewmate and closes the task. The changes are in the folder from the moment they are made, and nothing takes them back;
the brief has the crewmate ask before it replaces or deletes what its task does not name. An agent's `settle`, done or
discarded, ends the crewmate and closes the task the same way: Crew touches no file, and a discard says so.

**One at a time.** The folder is taken while

- a task there is at work and Pomade has its crewmate's tab, in whatever state: between its turns, paused, or cut off by a
  restart, which leaves the tab;
- any other agent is on a turn or asks for something, in the project's folder or below it. One in the folder of a
  project inside this one is that project's;
- a start there was cut short and Crew does not know yet what became of it.

A start that finds it taken records its task as `open` and answers that it waits and for what. The agent that asked
counts too, when it is at work there: its crewmate starts once its turn ends.

**A crewmate with no tab,** stopped or broken, does not have the folder: the next task may start. It comes back, by
Continue, the Owner's words or a press on its card, only while nobody else has the folder. Otherwise it stays as it is and
the answer says who has it; a press waits. Coming back and starting are done one after another
(`intoFolder` in `startCrewmate.ts`), so no two crewmates find the same folder free.

**The queue** (`src/backend/folderQueue.ts`) is in the app's machine-local state, `folder-queue.json`: another Mac does not start
what this one put off. The first of each project starts by itself; one that was linked to wait on
another task lets those behind it go first. Closing a task or giving it a start policy takes it out. Crew looks when a tab changes, a task closes or an
access is set, when Pomade is ready, and every 10 seconds while something waits. A project set to read-only holds
its queue. A task that cannot start when its turn comes leaves the queue and stays open, and the agent that started it
is told why.

**A start cut short** is told by its tab as in [tasks](tasks.md), "Starting a crewmate". The folder may have other
agents' tabs, so the note names those that were there before.

## GROUP.md

`<workspace>/Apps/pomade-crew/groups/<group's id>/GROUP.md` is what a group shares: what it is for, how its projects
depend on each other, what is agreed for all. The id keeps it the group's through a rename. `groups.document` makes it
with a first text on demand (`src/backend/groupDocuments.ts`). Crew limits and checks nothing in it.

The brief of each crewmate names the file, when there is one, to be read first and not changed.

Writing names the version that was read; if the document is another one by then, nothing is written and the answer has
the text there is.

## The API

Types in `src/groups/api.ts`; the handlers in `src/backend/groupService.ts`.

| Method | Answers | Open to other apps |
|---|---|---|
| `groups.list` | the groups with their projects, and the projects in none | yes |
| `groups.access` | the access of a group's projects, or of one project | yes |
| `groups.setAccess` | sets a project's access | no |
| `groups.document` | the document; with `make`, made when there is none | no |
| `groups.writeDocument` | writes it over the version named | no |

The event `groups.changed` says that any of this may have changed.

## Tests

- Unit: the top-level group of a project; moves, also while Crew does not run; the access and the document through the
  API (`src/backend/groups.test.ts`); the start in a folder, the queue and its cards (`src/backend/folderWork.test.ts`).
- `e2e/groups.spec.ts`: a start refused in a folder without git, then two tasks there one after the other, with the
  backend started again between them.

## Known limits

- Pomade tells of no group that is deleted, and an app cannot hold a deletion back: there is no warning when crewmates
  are at work in it. Its projects are then in no group, and are treated as moved.
- Pomade does not tell Crew's screen from Crew's commands. An agent that calls Pomade's broker itself, past the commands, could open a
  project.
- A crewmate on another Mac is not seen in the folder.
- A Group Leader at work in the folder has it, so it cannot send on a stopped crewmate there. The Owner can, in a terminal
  with no agent, once that turn is over; or an agent elsewhere.
- "Open agent" on a stopped crewmate's card brings it back beside whoever has the folder by then.
- An agent at work in a plain terminal, not in an agent tab, is not seen.
