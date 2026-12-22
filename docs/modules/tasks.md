---
doc: docs/modules/tasks.md
audience: engineers, product
holds: tasks and crewmates — the task record and its files, the index, how a crewmate is started, undone and recovered, its brief, the project's .crew folder, messages to a crewmate, the command pomade-crew, the backend's API, tests and known limits
kind: reference
---

# Tasks and crewmates

A task is one piece of work with one crewmate: an agent of Pomade's roster, in a background tab, in a git
worktree of its own. An agent in a Pomade terminal starts one with `pomade-crew start`.

```
agent → pomade-crew start → Pomade's broker → backend → worktree and branch (pomade-git)
      → the crewmate's texts → its tab (agentTabs.launch) → task.json → index
```

## Where a task lives

`<workspace>/Apps/pomade-crew/tasks/<owner>/<key>-<id>/`, the owner's folder named as for cards:

| File | |
|---|---|
| `task.json` | the record; a folder without one is no task |
| `history.jsonl` | what happened, a line each: `started`, `message` |
| `crewmate.md`, `brief.md` | what the crewmate was given to read |

The files are the truth and travel with the workspace. Only the backend writes them
(`src/backend/taskFiles.ts`).

**The record** (`src/tasks/record.ts`) has Infinitary's field names, those Crew has something behind:

| Field | |
|---|---|
| `format` | 1. It rises when a field's meaning changes |
| `id`, `key`, `seq` | eight hex characters; the project's key and the task's number in it, `QUIZ-3`; the number |
| `projectId`, `title`, `ticket?` | the ticket is the Owner's, as the project names it |
| `intent` | `goal`, `userWords`, `constraints?`, `deliveryNote?` |
| `rigor`, `delivery` | `quick`, `standard`, `reviewed`; `local-only`, `direct-pr` |
| `status` | `open` (nobody has started it), `active`, `done`, `dropped`. A start makes an `active` one |
| `repoDir?`, `worktreeDir?`, `branch?` | the folders relative to the workspace |
| `crewmate?`, `startedBy?` | `{ agentId, tabId, sessionId? }`; `{ tabId, sessionId? }` |
| `createdAt`, `updatedAt`, `startedAt?`, `closedAt?` | milliseconds |

A field this version does not know is kept when the file is written again, so a later one adds fields within
the format.

**The key** is Infinitary's: `deriveProjectKey` makes two to four letters from the project's name, free of the
other projects' keys. A project keeps the key its tasks have. The next number counts every task's folder and
every start on its way. Two computers may give one number at once, so the folder's name has the id, and a
command that is given such a key asks for the id.

**The index** (`src/backend/taskIndex.ts`) is a SQLite database made anew from the files at every start and
kept current by a watch (`watchTasks.ts`), as the cards' is; both are on `src/backend/fileIndex.ts`. A record in
a newer format, a broken one and one in a folder that names no task are rows with the reason; `*.tmp` files are
not.

## Starting a crewmate

`start` in `src/backend/startCrewmate.ts` is the one function that does it.

1. **Checks.** The title and intent in Infinitary's words; the project is the top of a git repository's own
   checkout; `.crew/settings.json` can be read and its delivery is one Crew can do. A title that is not given
   is made from the goal.
2. **The names** are taken, and the start is noted in the app's machine-local state, `starts/<id>.json`.
3. **The worktree and branch:** `pomade-git worktree <repo> <branch> --new --json`. The branch is
   `crew/<title in a few words>-<code>`, the code from the task's id.
4. **The texts:** `crewmate.md` and `brief.md`.
5. **The tab:** `agentTabs.launch` in the background, in the worktree, with the mode `full-autonomy` and a
   prompt of one line that names the two files.
6. **The record** is written, then the note goes and the tab is titled `<key> <title>`.

**Nothing half-made.** The record comes last, so before the tab is open there is no task. A step that fails
undoes the ones before it: `pomade-git remove` takes the branch and the worktree, and the task's folder goes.
What cannot be undone is said in the refusal, and its note stays.

**A start cut short** by a stop of the backend, or by Pomade closing while it opens the tab, leaves its note.
When Pomade is ready Crew finishes it if an agent's tab is in the worktree, and undoes it if none is
(`recover`).

**The agent** is `claude` unless `--agent` names another of the roster. One whose profile has Full autonomy off
is refused, with what to do: nobody sits at a crewmate's terminal to answer a permission prompt.

## What a crewmate reads

`src/tasks/crewmateTexts.ts`. `crewmate.md` is Infinitary's crewmate prompt for Claude Code, with its app's
tools named as commands. `brief.md` is Infinitary's brief: the user's words first, exactly as given, then the
goal, the constraints, the delivery, the rigor. It ends with one passage of Crew's own:

- where the worktree is, and to write there alone;
- where the project's main folder is, that the files git ignores are there, to read what the brief names, and
  to hand back in the report what has to change outside the worktree;
- to commit on its branch, and never to push, open a pull request or merge: Crew does that;
- that `pomade-crew` is not for it;
- the commands the ported texts name that Crew does not install: `COMMAND_INVENTORY` less the manifest's
  commands, so the list shortens as commands are built;
- the ticket, when the start named one.

## The project's `.crew/` folder

In the project's main folder, made at its first start and never written over (`src/backend/crewFolder.ts`):

- `.gitignore` with `*`, so git does not see the folder and the project's own `.gitignore` is not touched;
- `settings.json`: `{ "delivery": "local-only" }`. `direct-pr` is a value Crew knows and cannot do: a start is
  refused.

## Messages to a crewmate

`send` types a text into the crewmate's session, under a line that says whose message on which task it is. It
is kept on disk and tried again as a card's answer is ([cards](cards.md), "The answer's way to the agent"); both
are on `src/backend/keptTexts.ts`. The call waits up to 5 seconds for the first try and says whether the text
was delivered, or why it waits. Several texts go in order.

`src/backend/crewmateTabs.ts` keeps the record on the crewmate's tab and session: its first session, one after
`/clear` or a fork, and its session resumed in another tab. Another conversation resumed in its tab is not it.

## The command

`pomade-crew` (`src/command/crewCli.ts`), in a Pomade terminal; its answers and exit codes are in the form of
`pomade-crew-card`'s ([cards](cards.md), "The command").

| Verb | Does, and its flags |
|---|---|
| `start` | starts a crewmate in the project the caller's tab is in. `--title`, `--goal`, `--user-words`, `--constraints`, `--delivery-note`, `--rigor`, `--ticket`, `--agent`; `--input` takes the whole call as JSON |
| `list` | this project's tasks, open and active first, with what each crewmate does now; `--state open\|active\|done\|dropped`, `--all`, `--limit <n>` (30) |
| `show <task>` | one task by its key or id: what was asked, its crewmate, its worktree, its history, and where the last message is |
| `send <task> <text>` | a message to its crewmate |

With no verb it lists the project's active tasks. A key is looked for in the caller's project first, then
everywhere. `start` waits up to 60 seconds; past that it says to look at `list` before starting again.

## The API

Types in `src/tasks/api.ts`; the handlers in `src/backend/taskService.ts`. `tasks.list` and `tasks.read` answer
every caller, `tasks.start` and `tasks.send` Crew alone ([cards](cards.md), "The API").

## Tests

- Unit: the record, the index, a start's rules with git and Pomade set by the test, `.crew/` with real git, the
  brief, the session a crewmate is in, a test a method of the API.
- `e2e/crewmates.spec.ts`: the built command and backend, a real repository, the kit's fake host, and a
  stand-in for `pomade-git` on real git (`e2e/support/pomade-git.mjs`) whose output the kit's own check reads.
  `CREW_E2E_POMADE_GIT=<path of a built pomade-git>` runs the same specs with Pomade's.

## Known limits

- A project whose folder is not the top of its own repository gets no crewmate.
- `list` shows a crewmate on another computer as `closed`: Pomade tells of its own tabs alone.
- No event tells that a task changed; nothing on the screen shows one.
