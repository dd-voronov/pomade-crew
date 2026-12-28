---
doc: docs/modules/group-leader.md
audience: engineers, product
holds: the session of a group's leader — when it starts and comes back, what it reads at every turn, what wakes it, how its conversation folds, starts fresh and stays to read, the Owner's messages, who may call what, the settings it changes, the projects it prepares, the cards it puts up and the change of GROUP.md, the API, tests and known limits
kind: reference
---

# A group's leader

Each top-level group has one **Group Leader**: an agent session of the group's own, which splits what the Owner asks for,
starts and steers the crewmates and answers for them. The Owner writes to it on its [screen](group-leader-screen.md). The code
is `src/backend/mates/`, and what the screen shares with it `src/mates/`.

## Its session

- **The Owner's first message starts it.** Nothing else does. Later ones go to the same session; when that has ended, the
  next message opens it again, with its conversation. One that cannot be found any more begins anew. Start fresh opens a
  new one in its place (below).
- **It runs** in Full autonomy, in the group's own folder (`Apps/pomade-crew/groups/<group's id>/`), in no project and no tab
  strip (`agentTabs.launch` with `groupId`). Its agent, model and effort are those the settings give a crewmate of level
  Normal. `place()` in `mates.ts` is the one place that says how such a session is launched and resumed.
- **It is no crewmate:** no task, no `crewmate` mark, no times.
- **A new run of Pomade** sends it nothing before the Owner has acted in the group: written to the Group Leader or to a
  crewmate, answered or commented on a card of the Group Leader's, or pressed Pause, Stop or Continue. What waited then goes too.

What Crew keeps of it, such as the session and what waits for it, is on this Mac: `first-mates/<group's id>.json` in the app's state folder.

Its tab is titled `Group Leader · <group>`, by its session's name ([tasks](tasks.md), "The tab's title").

## What it reads

**Its instructions** are the ported prompt ([process](process.md)) with a passage of Crew's own at the end
(`src/mates/texts.ts`). They and its guides, a file each, are written to `first-mate/` in the app's state folder. The first
text of a conversation tells it to read the instructions; the instructions name the guide for each moment.

**Each turn** is one text of parts, each under a line that says whose words it has:

| Line | Holds |
|---|---|
| `[fm-op] context (not the user)` | the facts, below |
| `[fm-op] news` | what its crew reported or asked, and who stopped without a report |
| `[captain] answer` | the Owner's answer on a card of its own, or their words and comments under it |
| `[captain] message:<id>` | the Owner's words from the message box |

**The facts** (`mateFacts.ts`): the group's projects with the crew's access to each, the open tasks with what each crewmate
does, the cards that wait on the Owner, the Owner's own agents at work there, all standing directions that concern the group,
GROUP.md, and what the Owner did past it since its last turn: a merge, an answer on a crewmate's card, words to a crewmate.
A conversation has them whole at its start and after a fold, and then only what changed (`contextView.ts`). A part too long for one text is a file that the text names.

## What wakes it

| | |
|---|---|
| goes at once, also in the middle of a turn | the Owner's message; their answer on its card, or words under it |
| wakes it when it is idle | a crewmate's report or question that is the Group Leader's turn ([tasks](tasks.md), who is told of a report); a crewmate that stopped without a report; a start that did not come about |
| waits for its next turn | a merge or a close, a project that moved to another group, the Owner's words to a crewmate |

News is gathered for 3 seconds, so what comes together is one turn. It opens no session that has ended.

A text that cannot be typed yet is kept and tried again; its line on the screen says why.

## Cut off when Pomade quits

Whether it is on a turn is kept in its state, as Pomade's events last told it. One that was on a turn when Pomade quit is cut
off, and its line on the screen says so; a restart of Crew alone cuts nobody off. After the restart nothing goes to it unasked.

- **Continue all** (`mates.sendOn`) brings its session back if need be and sends it `cutOffText` (`src/mates/texts.ts`) once: it checks what
  took effect before it repeats a step. When that cannot be typed yet, the answer says why, and it goes once it can.
- **The Owner's message** sends it on as well: the same text stands before their words, and Continue all has nothing more to send it.
- **It is cut off no more** once it has got either, or works again by the Owner's words in its terminal, for five seconds
  without a break (`src/backend/lastingWork.ts`): a session that is brought back may look at work for a moment.

## Its conversation folds

A conversation lasts for months: when it is full, the agent folds it into a summary by itself. Claude Code runs three hooks
then, each the command `pomade-crew-fold`, which asks the backend (`mates.fold`):

| Hook | Runs | Does |
|---|---|---|
| `PreCompact` | `before` | gives the model Infinitary's instructions for the summary, `FIRSTMATE_SUMMARY_INSTRUCTIONS` |
| `SessionStart`, `compact` | `after` | tells it to read its instructions again, and gives it GROUP.md as it is now |
| `PostCompact` | `done` | tells Crew, whose next turn brings all facts whole |

Claude Code takes 10,000 characters of a hook. A GROUP.md that does not fit is named as a file to read. The texts are in
`src/mates/foldTexts.ts`.

**The hooks stand in the group's own folder,** in `.claude/settings.json` (`foldSettings.ts`), since `agentTabs.launch` and
`resume` take no settings of the caller's and the Owner's global settings are not Crew's to change. Crew puts them there at each
launch and resume. What else the file holds stays, and a file that is no JSON is left alone. The file also turns off
summaries written ahead of a fold (`precomputeCompactionEnabled`), which are not known to take the instructions. It names no path of one
Mac, because the folder travels with the workspace. Outside a terminal of Pomade's the hooks do nothing, and the backend answers
only in the tab of the group's leader, so another session in the folder gets nothing.

## Start fresh

The Owner's press in the menu beside the Group Leader's name (`mates.fresh`). It needs a conversation, and is refused in the middle of a turn.
The conversation ends there and then and goes on [the shelf](crew-switch.md#the-shelf), and the next message begins another. That one
has its instructions and the facts, and nothing of the old conversation. The crew goes on; its reports wait for that message.

**What was over is not told.** Of the time before, the new one gets the open tasks, the open cards and the Owner's messages nobody
answered, each with what happened on it: the Owner's answers, clicks and words count only on a task that is still open. A
closed task, a card that was read or answered, and news that only says what was done are left out. The standing directions stay: what the Owner had the
old one remember for good is there. In [own sessions](crew-switch.md#what-the-next-group-leader-is-told) the engine keeps the same rule.

## Past conversations

`conversations.ts` writes each conversation that ended, by Start fresh, by `/clear` or by [the switch](crew-switch.md), as Markdown to
`Apps/pomade-crew/groups/<group's id>/conversations/`: what the Owner, the Group Leader and Crew said, with the times, and at the end
its summary once that is made. The facts of each turn and the Group Leader's own work are left out. It is a file of the workspace because
an agent deletes its transcripts after a while and has them on one Mac. The Agents app tells where a terminal's transcript is
(`sessions.get`); without that app the conversation is written down once it answers. Both ways of working write there, and both list all.

## An agent that is not Claude Code

It does not know the hooks. It folds in its own way, without the summary's instructions, and reads neither its own instructions nor GROUP.md
again. Its past conversations have no summary; they are read from Codex's transcripts too.

## The Owner's messages

Each has an id, in `Apps/pomade-crew/groups/<group's id>/messages.jsonl`. `message:<id>` is a source for a
[standing direction](directions.md) and for the words that close a task. What is typed straight into the Group Leader's
terminal cannot be told from other input: it has no id and proves nothing.

**The last words** of the Group Leader stand beside the message box once its turn has ended. Crew asks the Agents app for them (`sessions.lastMessage`); without that app the
line stays away, and its terminal has them.

## Who may call what

`src/backend/whoCalls.ts` tells it by the session in the caller's tab, as Pomade has it, never by what the call says.

| Caller | May |
|---|---|
| a group's leader | act on its own group's tasks, cards and directions. It names the project of new work (`--project`), and for `--captain-words` and `--confirm` where the Owner said so (`--from message:<id>` or a card they answered), which is looked up. It alone merges under a [standing direction](directions.md), changes settings by command and prepares new projects |
| a crewmate | report on its own task and file follow-ups. It starts, changes, closes and steers nothing |
| the Owner's own agents, and the Owner in a terminal | act on any task, as [tasks](tasks.md) says; change the directions of the group their project is in |

## Settings

`pomade-crew settings` shows the group's projects with their access, rigor and delivery, and the model of each level.
`settings project` and `settings models` change them, for a Group Leader alone, in its own group and only with `--from`: the
message or card where the Owner asked for it, looked up as for `--captain-words` (`src/backend/mateSettings.ts`). An idea of its own goes on a card first.

| Setting | Kept in |
|---|---|
| a project's access, also of a folder without git | [groups](groups.md), "What the crew may do in a project" |
| a git project's rigor and delivery, for work that names none | its `.crew/settings.json` ([tasks](tasks.md)) |
| the model and effort of a level | Crew's settings, which hold for every group |

A model has to be one that Crew's Settings offer.

## A new project

`pomade-crew project create` (a new folder) and `project add` (one that is there) prepare a project of the Group Leader's own group, with
`--name`, `--folder` from the workspace and `--why`. A new folder gets a git repository unless `--no-git` says otherwise, an existing one
only with `--git`. The command creates nothing: it checks all it can at once, refuses in words that say what to do, and else Crew
puts up a card of its own words in the Group Leader's name. The reason on it is marked as the Group Leader's. **Create project** (or
**Add project**) creates exactly what the card shows, with `project.create` of Pomade; **Not now** creates nothing. The
Owner's word in chat is not enough. One folder is asked for on one card at a time.

**What the press creates** is in the app's machine-local state, `new-projects/<card>.json`, by the card's id and version with a mark of all it showed
(`src/backend/newProjects.ts`), never read from the card. So a card that was changed in its file, or one Crew did not put
up, creates nothing and says so. No agent's card may have the button `crew-creates-project`, and no agent revises Crew's
card; the Group Leader can take it back with `pomade-crew-card close`.

| Step | On a stop there |
|---|---|
| `offered`: the card asks | nothing is lost |
| `pressed`: the press is noted, before the card takes it | the card asks on when it did not take it |
| `calling`: Pomade is asked | Crew looks in the group for a project of that name and folder; it asks Pomade only when there is none |
| `made`: the project is there | the Group Leader is told |
| `refused`: Pomade said no | the card asks again |

After an answer that did not come, Crew writes under the card that it does not know yet, and looks again every 10 seconds and when
Pomade is back. **When Pomade refuses,** its reason stands under the card, which can be answered again, and the Group Leader is told.
**When the project is there,** Crew writes so under the card, with what is wrong with its git repository if it could not be made, and
tells the Group Leader its id and whether the crew may work there: open with git, read-only without
([groups](groups.md), "What the crew may do in a project").

## Its cards

They belong to the group and stay the Group Leader's own from one session to the next. They stand on its screen beside the
crew's and count in its row's number. A merge or a discard is chosen on the crewmate's card, never on one of these.

**Merged without asking:** its next note has a list of what it merged under a standing direction since the last
([directions](directions.md), "Merging under a direction"). Crew writes it.

**GROUP.md** changes by the Owner's yes alone. The Group Leader shows the wording in force and the proposed one in
`<figure data-inf-wording>`, with an action `change-group-document`. On that press Crew writes what the card shows
(`src/mates/groupChange.ts`) and tells the Group Leader. A card whose wording in force is not in the document is refused;
when the document changed after the card went up, nothing is written and the Group Leader is told.

## The API

Types in `src/mates/api.ts`; the handlers in `mateService.ts`. They answer Crew alone, as do `settings.read` and
`settings.change` (`src/settings/api.ts`), the command `settings`, and `projects.prepare` (`src/projects/api.ts`), the command `project`.

| Method | Does |
|---|---|
| `mates.read` | what the Group Leader does, its tab, and the last exchange with every message that still waits |
| `mates.send` | the Owner's message |
| `mates.fresh` | ends the conversation, or says why not |
| `mates.past` | the past conversations: the file of each, when it began and ended, and the Owner's first message in it |
| `mates.fold` | what a conversation that folds is given to read, for `pomade-crew-fold`; blank in a tab that is no Group Leader's |

The event `mates.changed` says that something of this may have changed.

## Tests

- Unit: the session, its turns, wakes and restart (`src/backend/mates/mates.test.ts`), what a conversation is told
  (`contextView.test.ts`), its cards and GROUP.md (`mateCards.test.ts`), who may call what (`src/backend/whoCalls.test.ts`),
  its instructions (`src/mates/texts.test.ts`); a quit in the middle of its turn (`cutOff.test.ts`); Start fresh and a fold (`startFresh.test.ts`), the hooks (`foldSettings.test.ts`),
  the past conversations (`conversations.test.ts`), the command (`src/command/foldCli.test.ts`),
  the settings it changes (`src/backend/mateSettings.test.ts`), the projects it prepares with every stop on the way (`src/backend/newProjects.test.ts`).
- `e2e/new-projects.spec.ts`: a new project and a folder that was there, from the command over the card to a crewmate; Not now, a name that
  was taken meanwhile, a changed and an imitated card, two presses with a stop.
- `e2e/merge-by-direction.spec.ts`: a folder without git opened because the Owner asked for it in chat.
- `e2e/group-leader-session.spec.ts`: one request over two projects, split, delivered and reported back as cards; a restart;
  the Owner's words to a crewmate, GROUP.md, a message that waits; Start fresh, with the old conversation read and nothing of it in the new one. A stand-in plays the agent.

## Known limits

- Whether Pomade created a project whose answer was lost is told by its name and folder. One the Owner created by hand with both the
  same, in the same group and in that moment, passes for it.
- A command says which tab it runs in by the terminal's environment. An agent that forges it passes for another.
- The hooks run only once the group's folder is trusted, which Claude Code asks at the first start.
- When the backend cannot be reached at a fold, the instructions for the summary are given all the same, in any session of a Pomade
  terminal in that folder; GROUP.md is not read again, and the next turn brings only what changed.
- After `/clear` in its terminal it has its instructions and facts again with the next text from Crew, not before. After
  `/resume` of another conversation it is no longer the Group Leader; the next message opens the right one.
- An agent whose profile has Full autonomy off cannot be a Group Leader; the screen says so.
- The session is one Mac's. On another the first message begins a new one there.
