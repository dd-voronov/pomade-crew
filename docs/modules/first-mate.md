---
doc: docs/modules/first-mate.md
audience: engineers, product
holds: the session of a group's first mate — when it starts and comes back, what it reads at every turn, what wakes it, the Owner's messages, who may call what, the cards it puts up and the change of GROUP.md, the API, tests and known limits
kind: reference
---

# A group's first mate

Each top-level group has one **first mate**: an agent session of the group's own, which splits what the Owner asks for,
starts and steers the crewmates and answers for them. The Owner writes to it on its [screen](first-mate-screen.md). The code
is `src/backend/mates/`, and what the screen shares with it `src/mates/`.

## Its session

- **The Owner's first message starts it.** Nothing else does. Later ones go to the same session; when that has ended, the
  next message opens it again, with its conversation. One that cannot be found any more begins anew.
- **It runs** in Full autonomy, in the group's own folder (`Apps/pomade-crew/groups/<group's id>/`), in no project and no tab
  strip (`agentTabs.launch` with `groupId`). Its agent, model and effort are those the settings give a crewmate of level
  Normal. `place()` in `mates.ts` is the one place that says how such a session is launched and resumed.
- **It is no crewmate:** no task, no `crewmate` mark, no times.
- **A new run of Pomade** sends it nothing before the Owner has acted in the group: written to the first mate or to a
  crewmate, answered a card of the first mate's, or pressed Pause, Stop or Continue. What waited then goes too.

What Crew keeps of it, such as the session and what waits for it, is on this Mac: `first-mates/<group's id>.json` in the app's state folder.

## What it reads

**Its instructions** are the ported prompt ([process](process.md)) with a passage of Crew's own at the end
(`src/mates/texts.ts`). They and its guides, a file each, are written to `first-mate/` in the app's state folder. The first
text of a conversation tells it to read the instructions; the instructions name the guide for each moment.

**Each turn** is one text of parts, each under a line that says whose words it has:

| Line | Holds |
|---|---|
| `[fm-op] context (not the user)` | the facts, below |
| `[fm-op] news` | what its crew reported or asked, and who stopped without a report |
| `[captain] answer` | the Owner's answer on a card of its own |
| `[captain] message:<id>` | the Owner's words from the message box |

**The facts** (`mateFacts.ts`): the group's projects with the crew's access to each, the open tasks with what each crewmate
does, the cards that wait on the Owner, the Owner's own agents at work there, all standing directions that concern the group,
GROUP.md, and what the Owner did past it since its last turn: a merge, an answer on a crewmate's card, words to a crewmate.
A conversation has them whole at its start and then only what changed (`contextView.ts`). A part too long for one text is a file that the text names.

## What wakes it

| | |
|---|---|
| goes at once, also in the middle of a turn | the Owner's message; their answer on its card |
| wakes it when it is idle | a crewmate's report or question that is the first mate's turn ([tasks](tasks.md), who is told of a report); a crewmate that stopped without a report; a start that did not come about |
| waits for its next turn | a merge or a close, a project that moved to another group, the Owner's words to a crewmate |

News is gathered for 3 seconds, so what comes together is one turn. It opens no session that has ended.

A text that cannot be typed yet is kept and tried again; its line on the screen says why.

## The Owner's messages

Each has an id, in `Apps/pomade-crew/groups/<group's id>/messages.jsonl`. `message:<id>` is a source for a
[standing direction](directions.md) and for the words that close a task. What is typed straight into the first mate's
terminal cannot be told from other input: it has no id and proves nothing.

**The last words** of the first mate stand beside the message box once its turn has ended. Crew asks the Agents app for them (`sessions.lastMessage`); without that app the
line stays away, and its terminal has them.

## Who may call what

`src/backend/whoCalls.ts` tells it by the session in the caller's tab, as Pomade has it, never by what the call says.

| Caller | May |
|---|---|
| a group's first mate | act on its own group's tasks, cards and directions. It names the project of new work (`--project`), and for `--captain-words` and `--confirm` where the Owner said so (`--from message:<id>` or a card they answered), which is looked up |
| a crewmate | report on its own task and file follow-ups. It starts, changes, closes and steers nothing |
| the Owner's own agents, and the Owner in a terminal | act on any task, as [tasks](tasks.md) says; change the directions of the group their project is in |

## Its cards

They belong to the group and stay the first mate's own from one session to the next. They stand on its screen beside the
crew's and count in its row's number. A merge or a discard is chosen on the crewmate's card, never on one of these.

**GROUP.md** changes by the Owner's yes alone. The first mate shows the wording in force and the proposed one in
`<figure data-inf-wording>`, with an action `change-group-document`. On that press Crew writes what the card shows
(`src/mates/groupChange.ts`) and tells the first mate. A card whose wording in force is not in the document is refused;
when the document changed after the card went up, nothing is written and the first mate is told.

## The API

Types in `src/mates/api.ts`; the handlers in `mateService.ts`. Both answer Crew alone.

| Method | Does |
|---|---|
| `mates.read` | what the first mate does, its tab, and the last exchange with every message that still waits |
| `mates.send` | the Owner's message |

The event `mates.changed` says that something of this may have changed.

## Tests

- Unit: the session, its turns, wakes and restart (`src/backend/mates/mates.test.ts`), what a conversation is told
  (`contextView.test.ts`), its cards and GROUP.md (`mateCards.test.ts`), who may call what (`src/backend/whoCalls.test.ts`),
  its instructions (`src/mates/texts.test.ts`).
- `e2e/first-mate-session.spec.ts`: one request over two projects, split, delivered and reported back as cards; a restart;
  the Owner's words to a crewmate, GROUP.md, a message that waits. A stand-in plays the agent.

## Known limits

- A command says which tab it runs in by the terminal's environment. An agent that forges it passes for another.
- After `/clear` in its terminal it has its instructions and facts again with the next text from Crew, not before. After
  `/resume` of another conversation it is no longer the first mate; the next message opens the right one.
- An agent whose profile has Full autonomy off cannot be a first mate; the screen says so.
- The session is one Mac's. On another the first message begins a new one there.
