---
doc: docs/modules/tasks.md
audience: engineers, product
holds: tasks and crewmates — the task record and its files, the index, how a crewmate is started, undone and recovered, the agent, model and effort it runs on, its brief, the project's .crew folder, messages to a crewmate, its reports and who hears them, its merge card, the private files kept out of it, how its work lands, is dropped or ends, pull requests on GitHub, check-backs and turns with no report, pausing a crewmate and sending it on, what a restart of Pomade does, its times, the Group Leader's edits: filing, changing, linking and closing a task, the commands pomade-crew and pomade-crew-task, the backend's API, tests and known limits
kind: reference
---

# Tasks and crewmates

A task is one piece of work for one crewmate: an agent of Pomade's roster, in a background tab, in a git
worktree of its own, or in the folder itself of a project without git ([groups](groups.md)). An agent in a Pomade terminal starts one with `pomade-crew start`; the crewmate reports
with `pomade-crew-task`, and the session that started it hears of it.

The Owner's Merge on the crewmate's card lands the work: Crew does it, not the agent.

```
agent → pomade-crew start → Pomade's broker → backend → worktree and branch (pomade-git)
      → the crewmate's texts → its tab (agentTabs.launch) → task.json → index
crewmate → pomade-crew-task report → backend → history.jsonl, report-<n>.md
         → the turn ends (agentTab.changed) → the starting session (agentTabs.sendText)
Merge on its card → backend → the crewmate ends (agentTabs.close) → the merge (pomade-git, or the pull request)
      → the branch and worktree go → the task closes
```

## Where a task lives

`<workspace>/Apps/pomade-crew/tasks/<owner>/<key>-<id>/`, the owner's folder named as for cards:

| File | |
|---|---|
| `task.json` | the record; a folder without one is no task |
| `history.jsonl` | what happened, a line each: `started`, `queued` (it waits for its project's folder), `message`, `report`, `progress`, `followup` (one was filed from it), `filed` (it is a follow-up), `landed`, `discarded`, `closed` (what a press on a card did), `paused`, `continued`, `stopped`, `broken`, `cut-off`, `created`, `changed`, `not-started` (it was to start by itself and could not), `settled` (closed on an agent's word); and `state`, a change of the crewmate's state, which only the task's times are made of ("The times of a task") |
| `crewmate.md`, `brief.md` | what the crewmate was given to read; a filed task has its `brief.md` from its filing |
| `report-<n>.md` | a report with what it declares, whole, for reading; the history has the same as data |

The files are the truth and travel with the workspace. Only the backend writes them
(`src/backend/taskFiles.ts`). The tasks of a crew that works in Crew's own sessions are apart, in
`Apps/pomade-crew/own-sessions/tasks/`, written from its engine's database ([its files](../ARCHITECTURE.md#cards-and-tasks-as-files)).

**The record** (`src/tasks/record.ts`) has Infinitary's field names, those Crew has something behind:

| Field | |
|---|---|
| `format` | 1. It rises when a field's meaning changes |
| `id`, `key`, `seq` | eight hex characters; the project's key and the task's number in it, `QUIZ-3`; the number |
| `projectId`, `title`, `ticket?` | the ticket is the Owner's, as the project names it |
| `groupId?`, `inFolder?` | the group it was started for, or filed in while nobody has started it; it works in the project's folder itself ([groups](groups.md)) |
| `own?` | `true` for a task of the crew's own sessions |
| `intent` | `goal`, `userWords`, `constraints?`, `deliveryNote?` |
| `shortTitle?` | up to three words |
| `resultSchema?` | the JSON Schema a report's `result` must fit |
| `waitsOn?` | the ids of the tasks it waits on; one that is closed holds nothing |
| `discoveredFrom?`, `testPath?` | a follow-up's: the id of the task it was found in; the failing test it is about |
| `startPolicy?` | `when-ready` on a filed task that starts by itself; none is on request |
| `relatedTo?`, `replacedBy?` | the ids of the tasks it is linked to; the id of the task that does its work |
| `offers?` | what each open merge card offers: `{ cardId, head, after, subject, body, pushed?, lookedAt?, leftOut?, held? }` ("The merge card") |
| `leftOut?` | every file Crew took out of the branch since its last landing, `{ path, hash, original, same, mode }`: `hash` is git's of the content, `original` the private file, from the workspace ("Private files") |
| `pullRequest?` | `{ number, url }` of the pull request that shows its work; it goes when a merge leaves the task open, and stays on a closed one ("Pull requests") |
| `putBack?` | the versions of files, `{ path, hash }`, the Owner let land though they are copies |
| `rigor`, `delivery` | `quick`, `standard`, `reviewed`; `local-only`, `direct-pr` |
| `level?`, `model?`, `effort?` | how hard the work is, `low`, `medium`, `high` or `premium`, and what its crewmate was started on; an agent on its own model has no `model` and no `effort` ("What a crewmate runs on") |
| `status` | `open` (nobody has started it), `active`, `done`, `dropped`. A start makes an `active` one, or an `open` one that waits for its project's folder |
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

1. **Checks.** The title (64 characters at most), the intent and the `result_schema` in Infinitary's words; the
   project is open for the crew ([groups](groups.md), which has what is different in one without git); `.crew/settings.json` can be read and its delivery is one
   Crew knows; there is an agent and a model to start on ("What a crewmate runs on"); for a change delivered as a pull request, GitHub is ready and the local main is GitHub's ("Pull
   requests"), or the captain has chosen what to do about it. A blank title is made
   from the goal.
2. **The names** are taken, and the start is noted in the app's machine-local state, `starts/<id>.json`.
3. **The worktree and branch:** `pomade-git worktree <repo> <branch> --new --json`. The branch is
   `crew/<title in a few words>-<code>`, the code from the task's id.
4. **The texts:** `crewmate.md` and `brief.md`.
5. **The tab:** `agentTabs.launch` in the background, in the worktree, with the mode `full-autonomy`, the model, the
   effort, a prompt of one line that names the two files, and the mark `crewmate`: Pomade does not count such a tab as
   unread, and names the crewmates at work when it is to quit. Each resume of a crewmate has the mark too.
6. **The record** is written, then the note goes and the tab is titled `<key> <title>` ("The tab's title").

**Nothing half-made.** The record comes last, so before the tab is open there is no task. A step that fails
undoes the ones before it: `pomade-git remove` takes the branch and the worktree, and the task's folder goes.
What cannot be undone is said in the refusal, and its note stays.

**A start cut short** by a stop of the backend, or by Pomade closing while it opens the tab, leaves its note.
When Pomade is ready Crew finishes it if an agent's tab is in the worktree, and undoes it if none is
(`recover`).

**A filed task** (status `open`) starts by the same steps, `startFiled` in the same file: its key, its words and its level
are those of the record, and the model and its group are those of the start. A follow-up's why stays in its brief. An undone start leaves
the task filed as it was.

**An agent** whose profile has Full autonomy off, or that the project does not offer, is refused by Pomade, and the
refusal says what to do: nobody sits at a crewmate's terminal to answer a permission prompt.

## What a crewmate runs on

`chooseModel` in `src/backend/chooseModel.ts` picks the agent, the model and the effort right before each start, from
how hard the work is. The levels, the starting table and the order are in `src/tasks/models.ts`, the words in
`src/tasks/modelTexts.ts`.

| `--intelligence` | A person reads | Starts on | When that is used up |
|---|---|---|---|
| `low` | Simple | Sonnet, Medium | the model of Normal, then of Hard |
| `medium`, or none given | Normal | Opus, Medium | the model of Simple |
| `high` | Hard | Fable, Medium | the model of Normal |
| `premium` | On demand | Fable, Extra high | none |

- **The table and the agents** that may be crewmates are the captain's choice in Crew's settings, kept in Crew's state
  in Pomade (`modelsByLevel`, `crewmateAgents`). Until then the models are those above, and the one agent is `claude`.
- **`premium`** is refused without `--premium-ask`, which says that the captain asked for it in words.
  `--premium-ask` makes the level `premium` whatever `--intelligence` says.
- **The Agents app** (`pomade-agents`; what Crew reads of its answers is in `src/tasks/projectRoster.ts`) is asked for the
  project roster, the agents the project offers with their models and efforts (`roster.options`). Then it is asked for an
  agent with room for the level's model (`models.choose`), among the ticked Claude agents that have the model and the
  effort. A model that takes no effort is started with none; efforts that are not known do not hold a start back.
- **Used up** is the one answer after which the next model is tried, with the effort of the level it is from. A model or an
  effort the project roster no longer has counts as used up. With none left nothing is started or made, and the
  refusal has the first reset that is known. Crew keeps no queue.
- **Any other refusal,** such as an account that allows no automatic starts, stops the start with its reason. Only
  `not-read-yet` is asked again, for four seconds; after that the limits count as not known.
- **Limits nobody knows** do not hold a start back. With the Agents app off, silent or answering in another shape, the
  crewmate starts on the model it was about to be asked for, on `claude` when that is ticked, else on the first ticked
  agent. The answer to `start` says that the limits were not checked, or are not known.
- **`--agent`** names the one agent to start, ticked or not. One that is not Claude's runs on its own model. So does one that
  is neither ticked nor `claude` while the Agents app does not answer: nothing else tells whether it takes a Claude
  model.
- **The answer to `start`** names the agent, the model and the effort, and says why when the model is not the level's own.
  The record keeps the level, the model and the effort, and a crewmate that comes back after a landing runs on the same.

## What a crewmate reads

`src/tasks/crewmateTexts.ts`. `crewmate.md` is Infinitary's crewmate prompt for Claude Code, with its app's
tools named as commands. `brief.md` is Infinitary's brief: the user's words first, exactly as given, then the
goal, the constraints, the delivery, the rigor, and the shape of the result when one was asked. Then come the
[standing directions](directions.md) that hold for it, when there are any. It ends with one passage of Crew's own:

- where the worktree is, and to write there alone;
- where the project's main folder is, that the files git ignores are there, to read what the brief names, and
  to hand back in the report what has to change outside the worktree;
- to commit on its branch, and never to push, open a pull request or merge: Crew does that;
- to show its merge card when the work is done, and what Merge then does; for `direct-pr`, that showing it opens the
  pull request, and not to wait for the checks before it;
- that `pomade-crew` is not for it;
- the commands the ported texts name that Crew does not install: `COMMAND_INVENTORY` less the manifest's
  commands, so the list shortens as commands are built;
- the document of the project's group, when there is one;
- the ticket, when the start named one.

## The project's `.crew/` folder

In the project's main folder, made at its first start and never written over (`src/backend/crewFolder.ts`):

- `.gitignore` with `*`, so git does not see the folder and the project's own `.gitignore` is not touched;
- `settings.json`: `{ "delivery": "local-only", "rigor": "standard" }`. `local-only` merges into main on this computer;
  `direct-pr` delivers through a pull request on GitHub ("Pull requests"). Both are the project's defaults: `start
  --delivery` and `--rigor` choose for one task, and the record keeps what was chosen.

## Messages to a crewmate

`send` types a text into the crewmate's session, under a line that says whose message on which task it is. It
is kept on disk and tried again as a card's answer is ([cards](cards.md), "The answer's way to the agent"); both
are on `src/backend/keptTexts.ts`. The call waits up to 5 seconds for the first try and says whether the text
was delivered, or why it waits. Several texts go in order.

`src/backend/crewmateTabs.ts` keeps the record on the crewmate's tab and session, and on those of the agent that
started it: its first session, one after
`/clear` or a fork, and its session resumed in another tab. Another conversation resumed in its tab is not it. The sessions the record names no more are kept for the Agents app
([agents reports](agents-reports.md)).

**The tab's title.** The Agents app takes a session's name for its tab's title and marks the tab of a session without a name
unnamed: a new session, and the one after `/clear`. When a tab of a crewmate or of a Group Leader is marked so,
`src/backend/tabNames.ts` names the session through `sessions.rename`, `<key> <title>` or `Group Leader · <group>`, and the Agents
app titles the tab. When that fails, Crew titles the tab itself. Each session is named once: a name the Owner gives it or
takes away stays, and the session after `/clear` is named only when the tab's title before was Crew's own or none. A new title
of a task names its crewmate's session anew.

## A crewmate's calls

`src/backend/crewmateCalls.ts` (`report`, `progress`, `followup`) and `taskQuery.ts` (`tasks`). The fields, the
refusals and the receipts are Infinitary's; `src/tasks/crewmateCall.ts` picks the fields Crew has something
behind. The caller's task is the one whose crewmate has the session in the caller's tab, or the tab itself
while the session is not known. A caller that is no crewmate is refused, except for `tasks`. A refused call
writes nothing.

- **A report** is kept whole. It is refused when it is empty, one word or garbled; when `finished` comes with any
  wait, or `check_back` with a wait for the Owner; when `stop` comes with `finished`, a wait for the Owner or
  `check_back`; when a wait or a stop has no reason; when the wait for the Owner names a card that is not the
  crewmate's; when `waits_on` names no task, a closed one, itself or a circle; and when the task has a
  `resultSchema` and `result` does not fit, or is missing from a report with no wait for the Owner, no
  `needs_firstmate` and no `check_back`. The five headings are an instruction, not a check. `finished` closes
  nothing. `risk`, with `finished` alone, rates the change in up to seven dimensions, each `low`, `medium` or `high` with a
  one-line why; the report keeps the branch's commit beside it.
- **Progress** is a line of up to 500 characters, with a plan when one is given.
- **A follow-up** is a task with status `open` and no crewmate. `blocks_me` adds it to the `waitsOn` of the task
  it was found in. A second one for the same `test_path` answers with the first.

`result_schema` is read by `src/process/local/typeboxSchema.ts`, a small JSON Schema checker; a start with a
keyword it does not read is refused.

## Filing, changing and closing a task

What the Group Leader does to tasks, and the Owner's own agents from their terminals ([Group Leader](group-leader.md), "Who may
call what"): `src/backend/groupLeaderCalls.ts` over `taskEdits.ts` (the
links and the record), `queuedStarts.ts` and `settleTask.ts`. The fields, refusals and answers are Infinitary's;
`src/tasks/groupLeaderCall.ts` picks the fields Crew has something behind.

- **File** (`create`): a task with status `open` and a brief, with no worktree, branch or crewmate. It waits for
  `--start-now` (`on-request`), or starts by itself (`when-ready`).
- **Start** (`update --start-now`): refused while a task in its `waitsOn` is not `done`. One that was dropped holds the
  start until its link is taken away: what it was waited on for will not come.
- **Starts by itself** (`when-ready`) are looked at after every close and when Pomade is ready. One that fails goes back to
  `on-request`, and the agent that asked for it is told why.
- **In a project without git** both starts go through the queue for the project's folder ([groups](groups.md)). A task is in
  that queue or has a start policy, never both: coming into the queue takes the policy away, and giving either policy takes
  the task out. In the queue it is `open`, and what is changed on it is what starts. Filing makes no `.crew/` there.
- **Link:** `blocks`, `related`, `discovered-from`, `replaced-by`; `--remove` takes one away. A circle is refused. Whoever
  waited on a replaced task waits on the one that does its work.
- **Drop** (`update --drop`) closes a task nobody has started.
- **Discard** (`settle --mode discard`) ends the crewmate, and removes the worktree, the branch and the open pull
  request. Work that is not merged needs `--confirm`; files that are not committed refuse it always.
  Of a task in the project's folder itself Crew touches no file, and the answer says that what was changed stays.
- **Done** (`settle --mode done`) needs a `--why`, or the captain's own words. Refused without those words: a task whose
  card asks the captain, that waits on an open task, whose crewmate works or has not reported, or whose work is
  nowhere on main. A branch with work that is not on main stays, and so does an open pull request.
- **A merge** (`settle --mode land`) is the captain's press on the merge card, and refused here. The one exception is a Group
  Leader that names an approved standing direction ([directions](directions.md), "Merging under a direction").
- **After any close** the tasks that waited hear of it as after a landing ("Landing"). A settle, a press on the task's
  card and a new version of that card exclude one another; an edit is refused while the task's start is on its way.

## Who hears a report

`src/backend/crewmateTurns.ts` follows each crewmate's turns by its tab's state: `working` begins one; `idle`,
`exited` and a closed tab end it. `needs_firstmate` is told at once. Any other report is sorted when its turn
ends (`src/tasks/reportSort.ts`, the first row that fits); the last report of a turn counts.

| The report | The starting session |
|---|---|
| asks the Group Leader to act | is told, once for the same words |
| is of a task that work underway waits on | is told |
| is finished, the crewmate's note up | is told, once |
| comes while a card that asks the Owner to decide is up, a merge card too; or waits on the Owner or is finished with any card up | is not |
| is finished | is told |
| comes with a follow-up filed | is told |
| waits on work nobody has started | is told |
| stopped the work | is told |
| goes on by itself: a check-back, a wait on work underway, a message on its way | is not |
| anything else | is told |

A report that is not told is on the task: `pomade-crew show`, `pomade-crew-task tasks --field reports`.

**The text** (`src/tasks/newsTexts.ts`) is Infinitary's wake under a line of Crew's that says which task it is
about and that the reader started its crewmate. It has the report, the follow-ups filed, what the crewmate
waits for and its result. Of a report over 10,000 characters, or one that does not fit Pomade's 16,384 with
the rest, it has the start and the path of `report-<n>.md`. The text is kept and tried again until the session
takes it (`src/backend/keptTexts.ts`, the folder `news`).

## The merge card

A crewmate's card belongs to its task: the ids start with the task's id, the card names the task, and the head
shows its key and title. The rest of a card is in [cards](cards.md).

`src/backend/mergeCards.ts` fixes what a merge card offers when it goes up, in the record's `offers`:

| Field | |
|---|---|
| `head` | the version of the branch the card shows; its Merge lands this one and no other |
| `after` | `close` or `continue`: what the merge leaves of the task |
| `subject`, `body` | the message of the commit on main: `--squash-subject` and `--squash-body`, else the branch's one commit's, else the card's title over the subjects of its commits |
| `lookedAt?`, `leftOut?` | the commit that was looked at, and the files kept out of it, as in the record's `leftOut` |
| `pushed?` | the commit the pull request shows for this version, with `direct-pr` |
| `held?` | why the card has no Merge now |

- **Refused at `emit`,** with nothing shown: a task that delivers an answer or an operation; a merge that closes a
  task which waits on open work; a branch with nothing to merge; changes that are not committed; while a press
  on a card of the task is being carried out.
- **Behind.** When a crewmate's turn ends, and at a press, Crew looks at the branch. After a newer commit, with
  changes that are not committed, or with the branch gone, the card's Merge is taken off and a line on top of the
  body says why (`src/cards/heldMerge.ts`); the crewmate is told once. Merge is back when the card is shown
  again, or when the branch is what the card shows again.
- **A step before the card** (`BeforeMergeCard`) may add one commit of Crew's and name the new head, or refuse the
  card with a reason: it takes copies of private files out.
- Crew's own commits are left out of the message made from the branch's.
- **One at a time:** while a card of a task is made ready, a second `emit` for it and a press on any of its cards are
  refused, and while a press is carried out an `emit` is.

## Private files

`src/backend/privateFiles.ts` keeps copies of private files out of what a merge card lands.

- **Compared:** each file the branch adds, renames or gives a new content, with every file under the project's
  `private/`, the workspace's `Knowledge/` and `Apps/pomade-crew/` (`privateFoldersOf`). A project or a workspace
  may have none of the first two. Of Crew's own files the pictures of this task's cards and every `crewmate.md`
  are no originals.
- **A copy** has the very content of a private file, or for a text half of it by git's measure. Skipped: a file
  under 64 bytes, a content main holds already, and a near copy when main holds a file at least as like it.
  Reasons and numbers are in `privateCopies.ts`. Taking one out removes a new file, and gives a replaced one the
  content main had where the branch left it.
- **Before the card goes up** the copies are noted on the record and taken out by one commit of Crew's, so the
  version the card shows is what lands. The answer to `emit` names each file and its original. A copy that is
  committed again is taken out again.
- **Refused:** a card whose branch could not be looked at, a folder or file that cannot be read included; and one
  whose branch changes nothing without the copies.
- **On a later card** a file stays among those left out while the branch has nothing new at its path.
- **Put back.** The Owner's choice comes with the press on Merge, as `putBack` of `cards.answer`, which takes only
  paths and hashes in that card's `leftOut`. It is kept in the landing's file and on the record. After the crewmate
  is ended the files get one commit on top of the card's version. The commit has its parent's date, so making it
  again gives the same one.
- **Asked once:** a version in the record's `putBack` is no longer looked for. Another content at the path is.
- **After the landing** the history's `landed` line has the files, each with whether it was put back, for the card.

Before a push `copiesInHistory` looks through every commit it would send, with the same folders and the record's
`putBack` ("Pull requests").

## Landing

A press on Merge, Discard, or Done on the answer to a task, or a merge under a standing direction, is one operation of several steps
(`src/backend/landings.ts`). It is kept in `<app state>/landings/<owner>/<key>-<id>.json` before the card takes
the press and after every step, so a stop of the backend loses nothing: at the next start it goes on from the
step the file names. Every step may be done twice, and does nothing the second time. A task has one operation at
a time, whichever of its cards is pressed.

| Kept | After it | A start then |
|---|---|---|
| `asked` | the press is about to be on the card | ends the crewmate; forgets the operation when the card does not hold the press |
| `ended` | the crewmate's session is ended and its tab closed | does the step before the merge |
| `prepared` | the versions are known | a Merge checks the branch and merges, and a merge that is there already answers with its commit; a Discard or a Done removes |
| `merged` | the work is one commit on main | removes the branch and the worktree |
| `removed` | they are gone | makes them again when the task goes on, else writes the outcome |
| `renewed` | they are there again, from main | writes the outcome |
| `settled` | the outcome is on the task | brings the crewmate back, when the task goes on |
| `refused` | it cannot be done, and nothing was | opens the card again |
| `raised` | the card asks again | brings the crewmate back with the reason |

**What the steps do** is `src/backend/taskLandings.ts`:

- **Ending the crewmate** (`endCrewmate.ts`) goes through `agentTabs.close`, which ends no agent at work, none
  that waits for the Owner or has their unsent text, and closes no tab Crew did not open.
- **Right before the merge** the branch is looked at again: it has to be at the card's version, or at the one
  commit Crew added on top of it, with everything committed.
- **A press that cannot be carried out,** such as a merge with a conflict, leaves main's commit and files as they
  were. The card is open again as its next revision, with the reason in its thread; the crewmate's session is
  resumed in the background, in Full autonomy, on the model and effort of its record, in a tab with the task's name,
  and told why, and so is the agent that started it. With Full autonomy off in its agent's profile by then, or the
  agent no longer offered by the project, the session is not resumed, and the agent that started it is told.
- **Discard** ends the task as `dropped` and tells the agent that started it. It drops no changes that are not
  committed, and waits while another agent is in the worktree.
- **Done** ends a task that delivers an answer: the button of a note its crewmate emits with `answering`
  ([cards](cards.md), "Creating a card"). The branch goes when it holds no commit that main lacks and nothing
  uncommitted, else it stays.
- **The Owner's words with a press that closes the task** ("Anything to add?") go to the agent that started the
  crewmate, its Group Leader: the crewmate is ended. The text (`closedWithWordsText`, `src/tasks/landingTexts.ts`) is
  Infinitary's news of a settled card. It says which button was pressed on which card, what became of it (the commit,
  the pull request by its number, a branch that stays) and that the reader decides whether the words need anything
  done. A Merge after which the task goes on gives them to the crewmate. The Owner's answers to the questions in the
  card's body are words too (`saidWithPress`, `src/cards/commentText.ts`), and go alone when nothing is written: all of
  them once one is answered, up to 4000 characters, the longest left out first. An answer is an option picked, the
  recommended one too, or anything changed; a question skipped or left open is none. With no words and no answer a Merge
  or a Done sends nothing.
- **Told once:** a text about a press is kept under the card's id and revision (`once` of `KeptTexts.deliver`), so a
  step that is done again after a stop sends no second one.
- **A task that closes** takes back its other open cards, wakes the crewmates whose tasks wait on it, and raises
  the cards that were put off until then. Nothing more is asked of its crewmate.

**A merge under a direction** takes the same steps with no card. An open merge card of the work is taken back once it is in.
One that cannot be carried out brings the crewmate back with the reason. The Group Leader's call waits up to 20 seconds and then says that the
merge is on its way; how it ended comes with its news.

**What it waits for** is tried again when any agent's tab changes, when Pomade is ready and every 10 seconds, and
the card says it: the crewmate's turn, the Owner's answer or text in its terminal, a tab to close, an agent at
work in the project's folder, another git operation, Pomade itself. Once the work is on main, everything that
stands in the way is waited for.

**Two steps of their own** are functions given to `crewParts` (`src/backend/crewParts.ts`):

- `BeforeMerge` runs after the press with the crewmate ended, and may add one commit on top of the card's version:
  the files the Owner put back.
- `pullRequests` does for a `direct-pr` task what `pomade-git merge` does for a `local-only` one; without it such a
  task is not started, shown or merged.

## Pull requests

`src/backend/pullRequests.ts` takes the work of a `direct-pr` task to GitHub, over the layer in
`src/backend/github/`. It uses the person's own `gh` and git, and asks for nothing. The work goes to the remote
`origin`, or to the only one. From a fork the branch is pushed to the fork and the pull request opened in the
repository it was forked from, unless `gh repo set-default` chose the fork itself.

**At the start** of work that is a change, Crew asks GitHub about the project first. With `gh` missing or signed out,
no GitHub remote, no right to push, a repository that is archived or has no branch, or squash merging off where the
account may merge, the start is refused with what to do, and nothing is made.

**Then the local main is compared with GitHub's** (`src/backend/github/mainBranch.ts`), the branch the pull request will
go into, fetched just then into no ref:

| The local main | The start |
|---|---|
| is GitHub's | goes on |
| is behind | is refused with how many commits, and the agent is told to ask the captain whether to pull. `--main pull` moves main forward and starts; `--main as-is` starts from it as it is |
| has commits GitHub's lacks | is refused, whatever `--main` says: the captain pushes main first |
| both | is refused, whatever `--main` says: the captain brings the two together first |

- **The pull** only moves main forward, never by force. Where main is checked out it is `git merge --ff-only`, with the
  files of that folder; elsewhere the branch alone moves. A file there that is changed, staged, new or ignored and that
  the pull would touch, or a rebase of main, stops it: the start is refused with the reason, and main, the index and the
  files are as they were. The project's own `post-merge` hook runs, as after any pull.
- Main that GitHub calls by another name (`master` here, `main` there) is not pulled; `--main as-is` starts from it.
- Starts in one project are looked at one after another, so two never pull at once.
- A start that stops after the pull leaves main pulled, and says so.
- `--main pull` with work that is not a change for a pull request is refused: Crew does not ask GitHub about it.

**When the merge card goes up,** after the copies of private files are out:

1. **A version** is made: one commit with the branch's files and the card's message. The first stands where the
   crewmate's branch left GitHub's main branch, fetched just then; a later one on the version before it, with a
   second parent when the branch has taken in newer commits of that main. The crewmate's branch keeps its own
   commits. A branch that stands on commits of the local main which GitHub lacks is refused until they are pushed.
2. **The guard** looks through every commit the push would send for copies of private files, and the message for the
   name of a file that was left out. Either refuses the card, and nothing is pushed.
3. **The push** goes to the branch of the same name, never forced. A branch there with commits Crew did not push is
   refused.
4. **The pull request** is opened, or the open one takes the new title and description. Its number is on the record
   before the card is written, so a Discard finds it whatever becomes of the card.
5. **The card** goes up with a line that links to the pull request.

A refusal shows no card. The crewmate is told what to do, or that it is the captain's to do.

**Merge** (`merge`) looks at the pull request and merges it as one commit, only at the version the card shows. The
branch goes from GitHub, then here with its worktree. The main branch here is not touched: it is behind
GitHub's until the Owner pulls. A file put back after the press makes a new version, pushed and waited for as any.

| | |
|---|---|
| Waits, the card says for what | checks that run or have not reported; GitHub working out whether it can merge, not showing the new version yet, not reached, out of requests, with an answer Crew cannot read or a merge it did not confirm; `gh` missing or signed out, git unable to sign in |
| Refused, the crewmate is back | a check that failed, by name; a missing review; a conflict with GitHub's main, or behind it where that is asked; a draft; closed on GitHub; other commits on the pull request; a rule of the repository |
| Landed already | GitHub merged this very version, by Crew before a stop or by hand |

A pull request that waits is asked about at most every 5 seconds, and every 5 minutes once GitHub says there were
too many requests.

**An account that may not merge there** gets a note in place of the merge card: the pull request is open, and its
maintainer decides. Where the card would have closed the task, the note's button is Done and closes it as `done`.
The pull request and its branch on GitHub stay; the branch and the worktree here go, unless the branch has work
GitHub does not.

**Discard** closes the pull request with no merge and takes Crew's branch off GitHub, after the branch and the worktree
here are gone. It is refused when GitHub has merged the version already. When GitHub does not let Crew close it, the
card says that it is still open.

**A merge that leaves the task open** makes the branch again from GitHub's main, and the next card opens a new pull
request.

**What was sent** is kept in the repository's refs `refs/pomade-crew/`, and goes once the branch lands, is dropped
or its task closes.

## Check-backs and turns with no report

- **`check_back`** counts from the end of the turn and types a wake into the crewmate's session at its time. A
  turn that begins earlier ends it. One that fell due while Crew was not running comes once, at its start.
- **A turn that ends with no report:** after 10 idle minutes the crewmate is asked for one, once; 10 minutes
  later, or 20 after the end when its tab is closed or its agent has exited, the session that started it is told,
  once. Then nothing until the crewmate has a turn of its own. Nobody is asked while the task waits on open
  work or a card of the crewmate's is open, nor after a report that said `finished`.

Crew's own ending of a crewmate is no quiet turn: nobody is asked, and nobody is told. A task that closes has
nothing kept of its turns.

What is known of the turns is in the app's machine-local state, `turns/<owner>/<key>-<id>.json`.

## Pause, Continue and a restart

Something may hold a crewmate, and then it does nothing until it is sent on (`src/backend/crewmateHolds.ts`; kept in
the machine-local `holds.json`):

| Held | Since |
|---|---|
| `pausing` | Pause, until its turn ends |
| `paused` | its turn ended after Pause, or there was none |
| `cut-off` | Pomade quit while its turn ran, or while it waited for its check-back |
| `stopped` | Stop ended its session, or its tab was closed or its agent left by hand |
| `broken` | its session ended by an error |

- **Pause is a message, not an interrupt:** the crewmate is told to finish the step it is on and end its turn. A text Pomade
  cannot deliver yet leaves it `pausing`, and `held.waits` says why. One with no turn is paused at once and is told nothing.
- **Stop** is immediate: it cuts the turn short with `agentTabs.interrupt`, then ends the session and closes the tab, and with
  it what the crewmate left running in the background (`stop` in `src/backend/endCrewmate.ts`). The task, its branch and its worktree stay. A session that cannot be ended
  stays, and the answer says why: such as unsent text in its input box. If its
  turn was cut all the same, it is held as `paused`. Landing a card and settling a task use `end`, which cuts no turn and ends
  no work in the background.
- **Continue** sends on a crewmate that is held, or whose session has ended: an ended session is opened again
  (`src/backend/bringBack.ts`) in Full autonomy, on the model and effort it started on. The first text it gets
  (`src/tasks/steerTexts.ts`) says what happened, and after a turn cut short that it checks what it already did before it
  repeats a step. When the session cannot be opened again the hold stays, and the answer says why.
- **In the project's folder itself** a session is opened again only while nobody else has the folder; the refusal says who
  has it ([groups](groups.md)).
- **Continue all** sends on those that are `cut-off`, and no other: in every project, in a top-level group's work
  wherever its projects are now, or in the projects of a sub-group. Pressed on the screen it sends on the Group Leader that was cut
  off too ([Group Leader](group-leader.md)); the command does not.
- The Owner has all four on the task card and on the bar of the [Group Leader's screen](group-leader-screen.md).
- **A restart** is a new `startId` of Pomade's: one of Crew alone holds nobody. Nobody goes on unasked after it. What was
  `pausing` is `paused`; a crewmate that was neither on a turn nor waiting for a check-back is as it was.

What reaches a held crewmate:

| | Pausing, paused, cut off | Stopped, broken |
|---|---|---|
| the question for a report, a check-back | does not come, and the check-back is over | the crewmate is not asked, since no session runs; a check-back that falls due waits for Continue |
| the word to the session that started it: a report, `needs_firstmate`, that it is quiet | the report is sorted at the end of the turn in which it goes on, unless that turn has a newer one | as for one that is not held |
| an agent's `send`, a finished task it waited on, what a landing tells it | is kept, and comes after the text that sends it on | the same |
| the Owner's `send`, or answer to its card | sends it on, with those words | a message waits for Continue, an answer for its session |
| a press that ends or lands its work | is carried out; a crewmate brought back by it goes on | the same |
| the Owner has it work in its own terminal | it goes on once it has worked for five seconds without a break, or was cut off and reports (`src/backend/lastingWork.ts`): a session that is brought back may look at work for a moment | opening its session ends the hold |

A `send` is the Owner's when no agent runs in the tab it comes from. The texts of a pause and of Continue are kept apart from
the others (the folder `steers`), so that they come first.

**`tasks.changed`**, `{ tasks: [{ path, id, projectId }] }`, tells that a task changed, its crewmate's state or hold did, or its place in the queue
for its project's folder, whoever changed it: read those again. A burst is told at once (`src/backend/taskChanges.ts`).

## The times of a task

A started task is in one state at any moment, the first that fits:

| State | |
|---|---|
| `working` | the crewmate's turn runs, also with a card up that asks for a decision |
| `paused` | something holds it as `pausing` with its turn over, or `paused` ("Pause, Continue and a restart"), also with a card up and over a gap |
| `waiting` | on the Owner: its tab is `needs-you`; or its turn is over, or its session, and a card of its that asks for a decision is open, a merge card too. A note is no wait, one whose Done closes the task neither |
| `stopped` | its session was ended, no tab holds it, or it is stopped, broken or cut off |
| `idle` | all else: a check-back, a wait on another task |

**Written.** `src/backend/crewmateStates.ts` adds a line `{ at, kind: "state", state }` to `history.jsonl` when the state is
another than the last. It hears the tabs and the cards change, and looks at the tabs every 30 seconds for what no event told.
`TaskFiles.history` leaves these lines out, so nobody who reads what happened to a task meets them; `TaskFiles.states` gives
them alone.

**One Mac writes.** Only the Mac whose Pomade has had the crewmate in a tab writes a task's states. Another that syncs the
workspace reads them. Which tasks those are, with the state written last and the last moment Crew saw its tabs, is in the
machine-local `work-states.json`: that moment is kept every 30 seconds, and never in a synced file.

**A gap** is more than a minute in which Crew did not see its tabs: Crew or Pomade did not run, or the Mac slept. It starts at
the last moment kept, and is `waiting` while a card that asks for a decision was open, `stopped` for the rest; a prompt in the
terminal goes with Pomade, so it is no wait. A gap is never `working`: a crewmate that went on while Crew alone was down did
work Crew does not count. From the end of the gap on the state is what the tab says. A shorter stop is no gap, and the state
before it goes on through it.

**Summed.** `taskTimes` (`src/tasks/times.ts`) makes the times, and nothing stores them: `turnaround`, from `startedAt` to
`closedAt` or to now, by the calendar; the five `parts`; `unrecorded`, the time no state is known for. The parts and
`unrecorded` add up to the turnaround exactly, whatever the order of the lines. `reviewing` is how long the task's cards were
in front of the Owner before it closed ([cards](cards.md), "The times of a card"); it overlaps the parts, and what two cards
share counts once. A task from before Crew kept states has `parts: null`, one with cards from before has `reviewing: null`
while none was shown since; the command says "not recorded" for both. A task nobody has started has no times.

A state this version does not know counts as `unrecorded`, so a later one may add states.

## The commands

`pomade-crew` (`src/command/crewCli.ts`), in a Pomade terminal; its answers and exit codes are in the form of
`pomade-crew-card`'s ([cards](cards.md), "The command").

| Verb | Does, and its flags |
|---|---|
| `start` | starts a crewmate in the project the caller's tab is in, or for a Group Leader in the one `--project` names. `--title`, `--goal`, `--user-words`, `--constraints`, `--delivery-note`, `--delivery local-only\|direct-pr`, `--main pull\|as-is` (the captain's answer when main is behind GitHub's), `--intelligence low\|medium\|high\|premium` and `--premium-ask` ("What a crewmate runs on"), `--rigor`, `--ticket`, `--agent`, `--result-schema`; `--input` takes the whole call as JSON |
| `list` | this project's tasks, or for a Group Leader its group's, open and active first, with what each crewmate does now; `--state open\|active\|done\|dropped`, `--all`, `--limit <n>` (30) |
| `show <task>` | one task by its key or id: what was asked, its level, its crewmate with the agent, model and effort, its worktree, its times, its history, and where the last message is |
| `send <task> <text>` | a message to its crewmate |
| `pause <task>` | has its crewmate finish the step it is on and wait |
| `continue <task>` | sends on its crewmate, paused, stopped, broken or cut off. `--all`: every one that was cut off, in every project, or with `--group <name or id>` in that group's |
| `stop <task>` | ends its crewmate's session at once, also in the middle of a turn, and closes its tab; the task, its branch and its worktree stay, or what it changed in the project's folder. One that cannot be ended is named with the reason |

| `create` | files a task and starts nothing: the flags of `start` but `--agent` and `--main`, with `--short-title`, `--blocked-by <task>` (once for each), `--start-policy when-ready\|on-request` |
| `update --task <task>` | `--start-now` with `--agent` and `--main`; `--drop` with `--reason` and `--replaced-by`; or new `--title`, `--goal`, `--blocked-by`, `--start-policy`, `--intelligence`, `--rigor`, `--delivery`, `--result-schema` |
| `link` | `--from`, `--to`, `--type blocks\|related\|discovered-from\|replaced-by`, `--remove` |
| `settle --task-id <task>` | `--mode done\|discard`, or for a Group Leader `--mode land --direction d:<id>`; `--closing-sentence`, `--why answered\|finished\|released\|carried_on\|merged`, `--evidence`, `--carried-by`, `--delivered-in <commit>`, `--captain-words`, `--confirm`; a Group Leader names with `--from` where the captain said so |
| `settings [project\|models]` | a Group Leader's: the settings, or a change the captain asked for ([Group Leader](group-leader.md), "Settings") |
| `project create\|add` | a Group Leader's: `--name`, `--folder`, `--why`, and `--no-git` or `--git`; a new project, which Crew asks the captain for ([Group Leader](group-leader.md), "A new project") |
| `status [<task>]` | the crew's tasks as the Group Leader's texts read them, or one |

With no verb it lists the project's active tasks. A key is looked for in the caller's project first, then
everywhere. `start` waits up to 60 seconds; past that it says to look at `list` before starting again.

`pomade-crew-task` (`src/command/taskCli.ts`), in a crewmate's terminal; `<verb> --help` has every flag. With no
verb it lists its verbs.

| Verb | Does, and its flags |
|---|---|
| `report` | `--text` (or the text alone, or `--text-file`), `--summary`, `--finished`, `--needs-firstmate`, `--waits-on`, `--result` and `--risk` (JSON); `--waiting-on-captain`, `--check-back` and `--stop` as JSON or a flag a field (`--check-back-minutes`) |
| `progress` | `--text`, `--plan-json` |
| `followup` | `--title`, `--short-title`, `--goal`, `--why`, `--blocks-me`, `--test-failure`, `--test-path` |
| `tasks` | `--key` with `--field` and `--offset`; or a list by `--project`, `--status`, `--text`, `--limit` (100 at most) |

It also has `create`, `update`, `link` and `settle`, the names the Group Leader's texts call them by.

A verb the ported texts name and Crew does not have (`interrupt`, `log`, `flag-missed`; `move`, `open-work`, `program`)
answers that it is not built.

## The API

Types in `src/tasks/api.ts`; the handlers in `src/backend/taskService.ts`. `tasks.list`, `tasks.read` and
`tasks.query` answer every caller, and `tasks.read` has the task's `times`; `tasks.start`, `tasks.send`, `tasks.stop`, `tasks.pause`, `tasks.continue`, `tasks.continueAll`, `tasks.report`,
`tasks.progress`, `tasks.followup`, `tasks.create`, `tasks.update`, `tasks.link` and `tasks.settle` Crew alone ([cards](cards.md), "The API"). `tasks.list` and `tasks.read` have `held`
beside `crewmate`, what holds it and since when, and `queued` for a task that waits for its project's folder: for what.

## Tests

- Unit: the record, the index, a start's rules with git and Pomade set by the test, each rule of the choice of a model
  over an Agents app the test scripts, `.crew/` with real git, the
  brief, the session a crewmate is in, each refusal of a crewmate's calls, the sorting of a report,
  a crewmate's turns on a clock the test sets, a landing stopped before and after every step and every call
  of git and GitHub, the words and answers with a press, a test a method of the API.
- Unit: a task's times over made-up histories, lines out of order and clocks set back among them; the states written on a
  clock the test sets, with Crew killed, the Mac asleep and a card open over the gap.
- Unit: every hold with the parts of the backend over the kit's fake host: what it keeps from the crewmate and from the
  session that started it, what sends it on, a restart of Pomade and one of Crew alone.
- Unit, on real git: what a copy is, taking copies out and putting them back, and the two steps around the card.
- Unit, on real git with the stand-in for `gh`: the GitHub layer and what a card, a press and a drop do with it.
- `e2e/landing.spec.ts`: a merge card in Crew's real tab, pressed over the same parts, also with the backend
  killed during a landing; the words with Merge, and the answers alone; files left out and put back.
- `e2e/pull-requests.spec.ts`: a merge card in a `direct-pr` project over a stand-in for `gh` and a repository on the
  disk as GitHub's (`e2e/support/gh.mjs`): waiting for checks, a check that failed, Discard, the maintainer's note,
  private files, and the backend killed after the merge.
- `e2e/crewmates.spec.ts`: the built command and backend, a real repository, the kit's fake host, and a
  stand-in for `pomade-git` on real git (`e2e/support/pomade-git.mjs`) whose output the kit's own check reads.
  `CREW_E2E_POMADE_GIT=<path of a built pomade-git>` runs the same specs with Pomade's.

- Unit, over real task files: each refusal of the Group Leader's calls and that it changes nothing, starts of filed tasks,
  queued starts, links and waits, both closes.
- `e2e/group-leader.spec.ts`: tasks filed, linked, started and closed from a terminal, a follow-up that held a merge card, a
  filed task's start cut short, Discard, and a verb that is not built.
- `e2e/models.spec.ts`: over the same parts and a stand-in for the Agents app (`e2e/support/agentsApp.ts`): the model and
  effort of each level, a model used up, all of them used up, no Agents app, and a crewmate that comes back.

## Known limits

- On another Mac the last state of a task still at work counts up to now, also while the Mac of its crewmate sleeps: the gap
  is written once that one is awake.
- A crewmate whose tab was closed before Crew kept states, and never opened since, has none written.
- A crewmate whose model is used up while it works stays on it: the choice is made at the start alone.
- Whether an agent has Full autonomy on is not known before its start, so one that has it off can be chosen and is then
  refused.
- **Copies of private files that are not seen:** text pasted into another file; a private text rewritten by more than
  about half; a file under 64 bytes; a picture saved again; a file that Git LFS keeps.
- A file whose original goes away after it was left out is still named with it.
- Nothing makes an agent ask the Owner before it gives `--main`: the refusal tells it to.
- A check on a pull request that never ends keeps a press waiting. Closing the pull request on GitHub ends that.
- When the card itself is refused after its version was pushed, the pull request shows the version until the next
  card.
- `list` shows a crewmate on another computer as `closed`: Pomade tells of its own tabs alone.
- Pomade gives no text of a turn, so an agent that ends one with words alone counts as one with no report; nor
  why a turn ended, nor what still runs in the background of an idle agent.
- The crewmate of a closed task, its tab being closed, is resumed by "Open agent" in its agent's normal mode, on the
  agent's own model and effort.
- A `/clear` made while Crew's backend is not running is not followed: Pomade tells the cause of a new session once.
- With `local-only`, a commit made between the last look at the branch and the merge lands with it. The crewmate is
  ended by then, so only another hand makes one.
- An open task that one at work waits on keeps it from a merge card that would close it, until it is closed or the link
  is taken away. A merge after which the work goes on is not held.
- Any agent in a Pomade terminal can change and close any project's tasks, but for crewmates and Group Leaders
  ([Group Leader](group-leader.md)).
- `settle --delivered-in` takes a commit: Crew does not read a pull request by its number.
- `settle --mode discard` cannot remove files that are not committed.
- A landing is kept on one Mac. A press made there does not go on from another.
- The answer to `progress` with no plan does not repeat the saved one; `tasks --key <key> --field plan` has it.
- The ported texts name things Crew does not have, such as `responses`.
- `tasks` lists 100 at most, with no next page.
- A message sent right before Stop, which the crewmate has not begun to answer, is lost.
- A crewmate stopped before its session id is known cannot be continued.
- A hold is kept on one Mac: another shows the crewmate as `closed`, and cannot send it on.
- A tab closed while Crew does not run leaves its crewmate with no hold: `closed`, and Continue opens it again.
- The screen of a group's leader ([Group Leader's screen](group-leader-screen.md)) shows the tasks at work and those that
  start by themselves. A task that waits for somebody to start it, and one of a project in no group, are on no screen.
