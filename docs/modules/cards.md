---
doc: docs/modules/cards.md
audience: engineers, product
holds: cards — what one is and where it lives, how it is created, found, shown and answered, how the answer reaches the agent, notices, pictures, how long the Owner reviewed it, the backend's API, what is kept on this Mac, tests and known limits
kind: reference
---

# Cards

A card is a question or a note an agent puts in front of the Owner: a title, an HTML body and, unless it is a
note, buttons. Its kind follows from the buttons: none is a **note**, one that merges makes a **merge** card,
any other a **decision**. An agent in a Pomade terminal creates one with `pomade-crew-card`; the Owner reads
and answers it in Crew; Crew types the answer into the agent's session, or carries the press out itself on a
crewmate's card ("Answering a card"). The card, its checks and its file format are `pomade-kit`'s (its README, "Cards").

```
agent → pomade-crew-card → Pomade's broker → backend → card file → index → cards.changed
the Owner's answer → cards.answer → card file → the text, kept for the agent → the agent's session
Merge, Discard, Done on a crewmate's card → cards.answer → card file → the task's landing
```

## Where a card lives

A card is a file in `<workspace>/Apps/pomade-crew/cards/<owner>/`, with its thread and its kept pictures beside
it. `<owner>` is `project-<id>` or `__workspace__`. The files are the truth and travel with the workspace.

**One writer.** Nothing locks a card file, so only the backend writes them: `src/backend/cardFiles.ts` is the
one module that imports `pomade-kit/cards/node`. Lint refuses that import elsewhere, and any import of the
backend's modules from the command, the UI or `src/cards/`.

The cards of a crew that works in Crew's own sessions are apart, in `Apps/pomade-crew/own-sessions/cards/`, written from
its engine's database ([its files](../ARCHITECTURE.md#cards-and-tasks-as-files)).

Beside it are also the Owner's reviews, `<card-id>.reviews.<mac>.jsonl`, a file a Mac ("The times of a card"). The index
and the watch pass them by.

## Creating a card

`emitCard` (`src/backend/emitCard.ts`) is the one way in. It refuses a button Crew has nothing behind, finds the card the call's `id` names, checks and
reads the body's pictures, runs the kit's `createCard`, and then without a pause copies the pictures, writes
the file, keeps the writer's tab and session, and makes the index entry. A refused call shows nothing and gives
its reason, in the kit's words where the kit has the check. Before a crewmate's merge card gets there,
`cards.emit` fixes the version it shows, and may refuse it ([tasks](tasks.md), "The merge card").

- **The writer** is a crewmate's task, or a session with no task of Crew's. A crewmate's card ids are
  `card-<task id>-<id>`, whichever session it is in, and the card names the task ([tasks](tasks.md), "The merge
  card"). An ordinary agent's card ids are `card-<scope>-<id>`, the scope eight
  characters made from the session's id, so a session resumed in another tab still revises its own cards, and
  no other writer's. Another agent's card is refused: in Crew a card is its author's alone. While Pomade knows no session, the tab stands for it, and the card's `session` is
  `tab:<tab id>`.
- **The owner** of a new card is the project the caller's tab is in, as Pomade says; for a terminal that is no
  agent's tab, the project the terminal was opened in. A crewmate's new card is its task's project's. A revision
  keeps its card's owner.
- **Who wrote it,** as the list and the card name it, is the agent tab's title, or the task's key and title.
- **The same `id` again** revises an open card, and the replaced version goes into its thread. An answered
  decision or merge card comes back only as a note; a note the Owner pressed "Got it" on stays closed.
- **Buttons refused** (`src/cards/buttonRefusal.ts`): one with the effect `open` or `request_write`, and one
  whose `until` waits for an event or the captain's word. The refusal says what to write
  instead. An `until` with a date or a task's close is taken ("Putting a card off").
- **The buttons' order** in the file is the writer's. On a card with buttons of the app's own (a merge card)
  it is the kit's, the default last.
- **A merge or discard button** needs a task to act on; for an agent with none its scope stands as the task id.
- **`answering`** on a note of a crewmate whose task delivers an answer makes its button "Done", which closes the
  task (`noteDone.closesTask`). So does the note that stands for a merge card which would close the task, where
  the account may not merge. A revision that is still a note keeps it.
- **`squash`** is Crew's own field, `{ subject, body? }`: the message a crewmate's merge lands with, and its pull
  request's title and description. Any card but a crewmate's merge card is refused with it.
- **A line that names the pull request** (`src/cards/pullRequestLine.ts`) ends the body of a merge card whose work lands
  through one. Where the account may not merge, the card is a note with the line on top.
- **A message of the captain's** in the thread that no line answers makes the next revision answer it, with
  `reply` and its number in `answers_message`. The Owner's words under an open card are one, and so are the notes
  sent with an answer ("Comments and the conversation").
- **`reply`** is a line on the card's thread, at most 4000 characters, whatever state the card was in: the
  words of an answer close the card, so the note that replies to them revises an answered one.

## The index

`src/backend/cardIndex.ts` keeps a SQLite database that answers lists and searches. It is made anew from the
files at every start and follows them after. `cards` holds a row a file, by its `path`: `status` (`ok`,
`newer`, `broken`) with the `reason`, a `digest` of the text, `card_id`, `owner_kind`, `owner_id`, and the kit's
`cardIndexEntry` attributes, and `comes_back_at` or `comes_back_after` for a card put off to a time or until a
task closes. `card_text` is full-text (FTS5) over the `title` and the words of the `body`. A file in a newer
format, a broken one and one with a name no card has are rows; `*.tmp` files are not.
`watchCards.ts` follows the folder, so a file changed by a sync or an editor is indexed within a moment.

## A press that is not meant

What a press brings up often stands where the pressed button was, so `src/ui/core/presses.ts` holds back, in every frame of
Crew's and before the page hears of it:

- **A press that goes on from the one before:** a click within half a second at the same place, or one the system counts to a
  double-click, which then selects no text of what came up either; Enter or Space on a button while it is held, or within half a second of the last. So a double-click on Discard
  shows its warning and does not confirm it. The two steps `‹ ›` through a Group Leader's cards are meant to be pressed in a row.
- **A press on a card that came by itself,** for 0.7 seconds after it is drawn, and until the presses before it have been over
  for half a second. By itself came the card that opens after an answer, and a new version of the card on the screen.

The card looks as always meanwhile. A press inside its body is not heard by the page, so the body takes none for that time; nor
does the body of any card for half a second after the press that opened it.

## The times of a card

`cards.read` answers `times`, made by `cardTimes` (`src/cards/times.ts`): `raisedAt`, `firstShownAt`, `answeredAt`, and
`reviewing`, how long the card was in front of the Owner, open or closed.

**In front** means that the card is on the screen, Pomade's window is in front, and the Owner did something in the last five
minutes: moved the pointer over the card, scrolled, pressed, typed, opened it or came back to it. The card's frame counts it
(`src/ui/cards/reviewClock.ts`, `useReview.ts`), and its body's frame tells of what the Owner does there. Pomade does not
tell a frame whether its window is in front, so it is taken from the keyboard: in a frame of Crew's it says yes
(`src/ui/core/frameFocus.ts`; the side panel tells the card), and once it leaves, no, until the Owner does something on the
card.

**Kept.** The frame tells the backend of a span every 5 seconds while it lasts and at its end (`cards.review`).
`src/backend/cardReviews.ts` holds it in the machine-local `reviewing.json`, and adds a line `{ kind: "review", from, to }`
beside the card once it is over, or once the frame is silent for 30 seconds. Each Mac writes a file of its own, named by a code in
its state (`mac-id`), so two Macs never write one file; a card's times are read from all of them, and time they share counts
once. The first line of a new card, `{ kind: "raised", at }`, says that its reviews are kept from its beginning. A card
without it is from before: its first showing is "not recorded", and so is `reviewing` while it was not shown since.

## The command

`pomade-crew-card` (`src/command/`) is a thin client of the backend. It runs in a Pomade terminal, which gives
it `POMADE_TAB_ID` and `POMADE_PROJECT_ID`.

| Verb | Does, and its flags |
|---|---|
| `emit` | puts a card up. Flags are made from the parameters of `emit_card`: `--title`, `--body` or `--body-file`, `--id`, `--actions-json <json>` (or `@file`), `--risk <json>`, `--required-actions-json <json>`, on a crewmate's merge card `--squash-subject` and `--squash-body`, and others; `--input` takes the whole call as JSON. `emit --help` lists them, `--full` in every word |
| `close` | takes back an open card of the agent's own: `--card-id`, `--reason` |
| `reply` | a line in the thread of a card of its own: `--card-id`, `--text`, `--interim`, `--answers-message <n>` |
| `revise-action` | corrects a required action's words; Crew files none as a task, so it answers that there is none |
| `show <card-id>` | one card: state, `times`, `asking`, the buttons as `{ id, label, default }` in the writer's order, body, thread, and for an answered card `answer: { text, revision, at }`, the whole answer in the words its agent is sent, with `comes_back` when it is put off to a time; for a withdrawn one `withdrawn: { reason, at }` |
| `list` | this project's cards, open first; `--state open\|answered\|withdrawn`, `--all` (every project), `--limit <n>` (30) |
| `search <words>` | cards whose title or body has every word; the flags of `list` |

With no verb it lists the project's open cards. Answers are in TOON, as Infinitary's commands answer:

| Answer | Exit |
|---|---|
| `result: "Card shown: <title> (<id>)"`, and with pictures `. Crew keeps a copy of 1 picture with it.` or `copies of <n> pictures` | 0 |
| the same, then `Pull request #<n> shows this version: <url>` and that Merge waits for its checks, or that the maintainer decides ([tasks](tasks.md), "Pull requests") | 0 |
| the same, then `Left out:` with each copy of a private file Crew took out of a crewmate's branch, and its original ([tasks](tasks.md), "Private files") | 0 |
| `error: …`, `code: REFUSED` — the card, or a `close`, `reply` or `revise-action`, was refused | 1 |
| `error: …`, `code: NOT_FOUND` — `show` of a card there is not | 1 |
| `error: …`, `code: NO_CHANNEL` — not a Pomade terminal, Pomade closed, or the backend not answering | 1 |
| `error: …`, `code: VALIDATION_ERROR`, `help[n]: …` with the flags — a malformed call | 2 |

- `emit`'s flags, help and refusals are Infinitary's code, ported (`src/process/ported/core/axi/`). The kit's
  words call Crew's commands `crew-<x>-axi`; `kitWords` (`src/cards/cardCall.ts`) gives them the names that run.
- `emit` waits up to 60 seconds, since a merge card is compared with every private file and may be pushed; past
  that it says to look at `list` before showing the card again.
- **A card's id:** `show`, `close`, `reply` and `emit --id` take the whole id, or the short one the agent gave its
  own card.
- The command reads `--body-file` and `@file` itself, with the agent's own rights.
- **Parameters not offered,** since Crew would take them and do nothing: `files`, `reads`, `sql`,
  `presentation`, `since_seen`, `parts`, `validation_request`, `allows`, `standing`, `contribution_reason`,
  `operation_id` (`NOT_OFFERED` in `src/cards/cardCall.ts`). Of `reply`: `signs_off`, `settles`, `response`,
  `operation_id`.
- **One declaration a call:** `CARD_CALLS` has the name, description and parameters of `emit`, `close`, `reply`
  and `revise-action`, for the command and a tool server alike.

Agents learn the command from the skill `pomade-crew-cards` ([process](process.md), "The skill for ordinary
agents").

## On the screen

The strip icon (`action: "panel"`) opens a side panel, loaded with Pomade (`startOnLaunch`). A tab opens for what is picked there.

| Part | Where | |
|---|---|---|
| the panel "Waiting on you" | `src/ui/panel/Panel.tsx` | the active project's cards: open ones, files that cannot be read, a folded "Answered" (answered and withdrawn). The count of the first two is the icon's badge |
| a card in the tab | `src/ui/tab/CardPage.tsx` | reads the card its route `card/<id>` names; a card opens in the project's Crew tab, or in a new one when there is none. A file Crew cannot read shows its path, the reason and "Show in files" |
| the settings | `src/ui/settings/SettingsPage.tsx` | the route `settings`, in a tab of its own (`SETTINGS_TAB`), so that it never takes a card's place: "Models by difficulty" and "Agents for crewmates" (below), the card's width, and "Skill for agents": the skill's name, its folder and how to give it to an agent |
| the skill's notice | `src/ui/SkillNotice.tsx` | on the tab with no card: the words of the settings' "Skill for agents" (`src/ui/SkillWords.tsx`), until dismissed |
| the list and the card | `src/ui/cards/CardList.tsx`, `CardView.tsx` | take data and callbacks as props, and know no panel, tab or route. The [Group Leader's screen](group-leader-screen.md) shows the same two, the card in a popup |

- **Fresh data.** Panel and tab read again at `cards.changed`, and a card also when an agent's tab opens, closes
  or takes another session (`agentTab.changed`), so "Open agent" follows the tabs. While the backend is not up they ask each
  second, and say so after five failed asks.
- **The open card.** Crew's frames tell each other over a `BroadcastChannel` which card is open (`core/openTabs.ts`):
  its row is lit.
- **Width** (`cards/cardLayout.ts`). The Owner's setting is the least a card gets. The card file's `width`, which
  the kit decides from the body and the call's `width`, makes it wider and never narrower: `wide` is 800 px,
  `full` 1040 px. No card is wider than the tab.
- **Left out** (`cards/LeftOut.tsx`), on a crewmate's merge card, is one line with how many private files do not
  land; "Show" opens their names. When a choice holds depends on the crew. A card with no Merge now, and an answered one, has no
  such buttons.
  - In Pomade's terminals "Put back" and "Leave out" change a choice kept with the card's draft, which goes with Merge alone.
  - In Crew's own sessions each press is kept at once (`work.putBack`, `work.leaveOut`), and the crewmate is asked for the card's
    next version, which follows it. Until that one is shown the line says what it will have, and Merge is off
    ([what leaves a branch](../ARCHITECTURE.md#what-leaves-a-branch)). When the crewmate could not be asked, the card says so
    and the choice stays.
- **What a press did** to a crewmate's task (`cards.read`'s `landing`) is a line under "You chose": what Crew is
  doing, what it waits for, or what became of it.
- **A plan of an engine's** has the core's own markup in its body: the chart of its parts, the ticks of a careful review, the
  steps only the Owner can do, and the line on its critique. `body/engineParts.ts` dresses them. `body/planWords.ts` words the
  ticks and the chart's note, each by the fact in its `data-inf-said`, and puts the critique's line before the chart. The button that asks for a
  critique has the core's mark `critique`. `cards.answer` then says `critique`: the card stays with
  what was picked, the words are gone from the field, and the body scrolls to the line.
- **The conversation** (`cards/Conversation.tsx`) is there once a line was said or a comment waits: "Comments and the
  conversation" below.
- **The foot** (`cards/CardFoot.tsx`) of an open card is the field "Anything to add?" on its own line, growing with the
  text, then the count of the body's questions, then the card's buttons, the quiet ones first, and "Chat" last. Where one line has no room
  for them (`cards/footLines.ts`), the author's stand together, then Decline or Discard with what sends; there are as few
  lines as can be, and no button is alone in one that need not be. A closed card has what became of it instead
  (`cards/Outcome.tsx`).
- **Where the work came from** (`cards/Asked.tsx`) is a line under the title, from the card's `asked`, and the head names the model that wrote it,
  from `model` and `modelEffort`. The engine sends them (`src/backend/engine/cardShapes.ts`), also of a closed card; a card's file in Pomade's
  terminals has none of them, so there is no line and no name.
- **The count** (`cards/QuestionCount.tsx`) says how many of the body's questions are picked, how many go with their default, and how many the
  default button still waits for. The body's bridge counts them (`counts` in its `answers`) and goes to another at `step`, which marks its
  legend for a moment; "the one the user is at" is the last that was gone to or had the keyboard. The ticks of a careful review are not counted.
- **The keys** (`cards/useCardKeys.ts`): Cmd with a number presses a button of the card, counted from the last, which is ⌘1; the number stands on the
  button (`shortcut` of `core/Button.tsx`) and stays with it when the foot has two lines. The page hears them on its window, and the body's bridge passes on those pressed
  in the body, with whether the key is held. They are claimed, so Pomade never gets one of the card's. Only the frame with the keyboard hears a key, and in it a card that is
  covered or out of sight takes none. `takesKeyPress` of `core/presses.ts` holds back a repeated one, and one on a card that has just come.
- **In a popup** the caller says why there is no terminal to open (`popup.terminalOff`): the button is off and says it. The
  head is dragged by its task's name too.
- **Left and opened again,** a card has the answer half given, and in the same tab the place it was scrolled to, until
  it is answered.
- **Unread.** An open card's row is unread until its revision has been on the screen.
- **State in Pomade:** `cardWidth` (560 or 800, for every project), `modelsByLevel` and `crewmateAgents` (the two
  settings on crewmates, read with `modelTableOf` and `crewmateAgentsOf` of `src/tasks/models.ts`), `seen.<project id>` (the revision of each
  open card last on the screen), `draft:<project id>/<card id>` (what was given to a card and not sent) and
  `skillNoticeDismissed`.
- **What has no callback is off:** `onViewFile` has none, since Crew keeps no copy of an attached file.

### The settings on crewmates

Which model, reasoning effort and agents a crewmate may start with, for every project. A change is saved at once.

| Part | Where | |
|---|---|---|
| "Models by difficulty" | `src/ui/settings/ModelLevels.tsx` | a model and a reasoning effort for each level of `src/tasks/models.ts`, and "A start right now" |
| "Agents for crewmates" | `src/ui/settings/CrewmateAgents.tsx` | a checkbox for each Claude agent, with its account's name, else its plan |
| the project roster | `src/ui/settings/useProjectRoster.ts` | the Agents app's `roster.options`, asked with no project: at the start, at its three events, each minute in sight. An older answer never replaces a newer one |
| what can be chosen | `src/ui/settings/choices.ts` | the models of the ticked agents, or of every Claude agent while no ticked one is there; the nearest effort when a new model does not take the saved one |
| "A start right now" | `src/ui/settings/startNow.ts` | what a start of the level would get, from the answer the page has |

- **A start right now** goes through `candidatesOf` a level: the ticked agent with the most left, and the next
  model only when one is used up or missing. Any other block ends it with its reason. It is a forecast: the start
  itself asks again.
- **Missing.** A saved model, effort or agent the project roster does not have stays saved, is shown as missing and
  counts as used up with no reset.
- **Without an answer.** Until the first one the selects are off and no start is told, and what stands below the
  table waits. When the Agents app is absent, silent or answers something else, the saved table is shown dimmed.
- **More models a level.** The page changes a level's first model and keeps the rest of its list.

### The body's frame

A body is an agent's markup, shown in a sandboxed frame of no origin, in the page's theme (`src/ui/cards/body/`, after
Infinitary's, whose notice is beside it). The theme's colours stand in the document as data, and Crew's bridge puts them
on the root one by one; a change of the theme is told to the frame, never loads it again, so what the user typed stays. Its policy loads nothing but `data:` pictures and runs two scripts, each by
its hash. Crew's bridge reports the body's height, clicks on links and pictures, the answers, and shortcuts pressed in
the body. In an open card the kit's page script (`body/pageScript.ts`, `pomade-kit/page-comments`) runs before it and
reports what is selected and picked; an answered card has the bridge alone. The page around it allows no framed address (`frame-src` in
`src/ui/index.html`), so a body cannot send its frame to one. An author's own scripts do not run, and a line
under the body says so. After a change to the bridge, or of the kit, `bridge.test.ts` gives the new `BRIDGE_HASH` or
`PAGE_SCRIPT_HASH`. The click that ends the selecting of text presses nothing in the body.

The strip that says what follows a merge (`body/afterMerge.ts`) is at the end of a merge card's body, and at
the start of any other's.

## Answering a card

`cards.answer` (`src/backend/cardService.ts`) finds the card as `cards.read` does and gives the kit's
`answerCardFile` the button, the words, the answers to the body's questions, the revision the Owner saw and the
time.

- **The button** is one of the card's own, the app's Decline on a decision with no way to say no of its own, or
  a note's `note-done` (`src/cards/answerButtons.ts` has the last two for a UI).
- **Refused,** with a reason for a person and nothing written: an answer to another revision than the card is at,
  to a card that is not open, with a button the card does not have, or to a file that cannot be read.
- **A press that acts on the task** (`taskLandings.ts`) is also refused, with nothing written: while another
  press or a new card of the task is under way, on a closed task, and a Merge whose task waits on open work, whose
  branch is not what the card shows, or whose left out files are not those it showed.
- **The file is written first, then the text is handed over.** Should the backend stop between the two, the card
  is answered and its agent is not told; `show` still gives the answer. The other order could have an agent act
  on an answer the card does not hold. A press Crew carries out is noted before the card takes it
  ([tasks](tasks.md), "Landing").
- **On the screen,** `CardView` reads the body's answers at the press and gives `onAnswer` the button, the
  words and the answers; `CardPage` sends them with the revision on the screen. While the call runs no button
  takes a press. A refusal gives its `reason` as a line under the head, and the card is read again.
- **On a crewmate's card** Merge, Discard and a task's Done are Crew's to carry out ([tasks](tasks.md),
  "Landing"): the press is not sent to the crewmate, and the card's lines say what became of it. The words and
  the answers that came with it are on the card and in the task's history. They also go to the agent that started the crewmate, or,
  with a merge that leaves the task open, to the crewmate.
- **A button with a discard effect,** on any card, asks once more, in the line of a refusal; for a task with a
  pull request the line names it.
- **A task that closes** withdraws its other open cards, with the reason "Its task is closed."
- **"Anything to add?"** (up to 4000 characters) is on every open card. On a note its words go with "Got it".
- **Drafts** (`cards/notes/useDraft.ts`). What was picked and written and not sent is kept in Crew's state in Pomade, by
  project and card, whatever the card's revision. It outlives the tab and goes with the answer. Another frame that
  shows the card follows it.

## Comments and the conversation

The Owner can write to the card's agent without a choice; the card stays open. The code is `src/ui/cards/notes/`,
`src/cards/notes.ts` and `src/cards/commentText.ts`, where a comment on a part is a "note".

- **Comment mode.** The card is a document until "Comment" in its head is pressed: selecting text opens nothing. In the
  mode the kit's page script covers the body, and a click or a drag over words opens the box and reaches nothing else. The
  mode stays on until "Done", "Comment" or Esc.
- **Selecting in the mode** is Crew's (`body/selectWords.ts`), before the kit's script in the same element: the kit's cover
  takes a drag for an area. The kit's script is changed for a card by whole strings (`IN_A_CARD` in `body/pageScript.ts`):
  the accent colour, 2 px between a part's words and its outline, no name on a part, the scroll of the card and not of the frame. A kit without one of them fails the
  build of the script, so a unit test meets it first.
- **The box** lies in the card, under the part, and moves with the card. Enter adds, Shift+Enter breaks the line,
  Cmd+Enter sends all.
- **Esc** is done with the box, then a comment being changed, then the mode; only the next one is the popup's. While
  another popup covers the card, Esc is that popup's.
- **Not sent.** A comment is a box in the conversation as soon as it is added, at most 20, and part of the draft. One
  begun in the box counts as one. Its part stays lit; a press on its quote scrolls to the part. A comment whose part the
  kit no longer finds says so and keeps its quote.
- **The conversation** is a column of the card, 288 to 360 px, from 680 px of card up; under the text below that, as
  beside a terminal. The whole foot goes to its end: one element wherever it stands, so the field keeps the keyboard.
  Hidden, it is one line above the foot, and a new comment shows it again. It follows new lines while the reader is at its
  end.
- **"working"** stands after the Owner's last words while they are delivered and the agent's tab is in a turn
  (`agentWorks` of `cards.read`).
- **"Chat"** gives the field's words and the comments to `cards.comment`: one line in the thread, then one text for the
  agent, kept and sent as an answer's is ("The answer's way to the agent"). The same again within a minute, with no
  line between, is one send. With nothing written it puts the caret in the field. While comments wait it reads "Send 2
  comments" and is the one primary button.
- **On a Group Leader's own card** the text goes to its session as an answer does, and counts as the Owner acting
  ([Group Leader](group-leader.md)).
- **A button** takes the comments along: they are a line in the thread at the answer's own time, and follow the answer's
  text. For a press Crew carries out they go where its words go.
- **Whose words.** What the frame reports of a part is untrusted. It is bounded, loses unseen characters
  (`cleanPart`), and is written on lines that start with `> ` alone; a line of the Owner's never starts so. The text
  says it to the agent, and the conversation draws those lines as a quote.
- **Too long** for one text: the quotes are cut first, then the end, and the text names `pomade-crew-card show`.

### Files and picks sent with a message

Only a card of Crew's own sessions offers a file, while it is open and an agent or the Group Leader reads its replies (`own.replies` and
`own.lane`). An answer to an agent in a terminal is typed text, and its thread is a file that travels with the workspace, so there is no
place for a file there.

- **Chosen files** (`cards/CardFoot.tsx`, `session/chosenFiles.ts`) come from the clip, a paste into the field or a drop anywhere on the card;
  the body's bridge turns away a file dropped on its frame, which would open it. They stay with the card in the frame's memory, not in the
  draft. They go with "Chat" and with every button, and stay when the send is refused.
- **Limits.** 25 MB a message together, any kind. A file that is empty, a folder, too large or one too many for the rest is refused in a
  sentence under the field. The engine takes a PNG, JPEG, GIF or WebP of up to 5 MB as a picture and everything else as a file.
- **The way there** is the session view's: parts of 3 MB (`sessions.file`), then their ids with `cards.answer` or `cards.comment`
  (`src/backend/engine/sessionFiles.ts`). The engine keeps its copies in its data folder, which no git of a project sees, and hands a crewmate
  its own in the crewmate's `temp`, outside the worktree. So no file gets into a branch. The Group Leader opens no file: it gets a picture, and
  the words of up to four text files.
- **Under the message** (`cards/SentFiles.tsx`) are its files by the names they had. A press asks `cards.sent` for the copies' paths (patch
  `H120-card-files`), then Pomade shows the picture or opens the file; a copy that is gone is said in a sentence. A card's file under git
  gets the names alone.
- **Picks.** Once the user picked something in the body, "Chat" sends how all questions stand, defaults too. They are under the message as
  "settings · 3 values", folded (`cards/picksWords.ts`). What a card brought along unseen is not among them.

### Search in a card

⌘F opens a field in the card's head (`cards/FindInCard.tsx`). It counts the matches in the title, "You asked", the body and the conversation, in
that order, and starts at the first.

- **Whose ⌘F.** `cards/useFindKey.ts` takes the key while the keyboard is in the card or its body, or on nothing that takes text. A field, a
  terminal or a session elsewhere in Crew's tab keeps it.
- **One search, two documents.** `body/findWords.js` is imported by the page and is part of the body's script, so both find the same. A match
  goes across bold words, code and line breaks. The page tells the body the words and the place (`find`, `stand`), and it answers with its count (`found`).
  Matches are painted with the CSS Custom Highlight API; no markup changes.
- **What is folded** opens for a match and folds again after: "You asked", the picks, a hidden conversation. A fold of the body opens when
  the search comes to a match in it, and stays open.
- **Esc** closes the search alone and gives the keyboard back. A new version of the card, or a new line, keeps the search and its place.

### The body's questions

The bridge (`bridge.ts`, with `questions.ts`) reads plain radios, checkboxes, selects and text fields, by
Infinitary's rules:

- **Sent at a press only.** `CardBody`'s handle asks the frame with `read`; the reply is `answers` and the number
  of required questions `unanswered`. Answers over 64 KB are not sent.
- **Required** (`required`): holds the card's `default: true` button and no other. A press on the held button
  sends `showUnanswered`, which marks the first question without an answer and brings it into view.
- **`data-inf-recommended`** picks nothing. On a required question it is tagged "Recommended". On another it is
  tagged "Default" and, left alone, is sent with `skipped: true`; the first tick in such a set of checkboxes
  ticks its defaults too.
- **`data-inf-current`** is tagged "As built". **`data-inf-write-in`** opens a field of 500 characters, sent as
  `written`.
- **The chart of options** (`optionsChart.ts`) stands in the place of a question's options where the author weighed them in a
  `<table data-inf-tradeoff>`. The options themselves, label and control, move into its tiles, so all that is said here
  holds in it, and the keyboard goes through them in the author's order. The table is folded under it, "Why, as a table". The
  chart has three forms, chosen again when the width changes:
  - *plane*, for two headings: the first up, the second across, three levels each;
  - *figures*, for three to eight: a figure with a corner a heading on every tile, in rows of two or more;
  - *lines*, where those have no room (a card under about 400 px, a word wider than its tile, more than six lines of words): each
    option over the whole width, its levels as bars under its words.

  A screen reader gets each option's levels and the author's words on them as its description. A table that does not stand for
  every option of exactly one question, one by one, draws nothing: the options and the table stay as written. So it does with
  words between two options, a level left out, or fewer than two headings.
- **Filling in.** `fill` puts a draft, or a card's saved answers, back into the controls; an answered card's are
  locked.

## Putting a card off

A button whose `until` has the kind `date` ("Not until Monday") answers the card like any other: it closes, and
the agent gets the answer. At that time `putOffs` (`src/backend/putOffs.ts`) raises the same card again, as
Infinitary does: open, under its own id, with its body and buttons, and with its notice. It is the card's next
revision, so the answer that put it off stays in the thread.

- **When** is read from the card's file (`comesBackAt`, `src/cards/putOff.ts`) through the index, so nothing else
  is kept. A time that passed while the backend was not running comes at its start.
- **The clock** is looked at each minute while a card waits, and at its time.
- **A card revised meanwhile** is not raised: its agent has replaced it with a note.
- **At emit** the kit refuses a time that has passed or is no time, and an `until` beside an effect.

**Until a task closes:** `until` with the kind `close` names a task by its key or id; one that is unknown or
closed refuses the card. The card is raised when that task has closed, or at the next start if Crew was not
running then.

## The answer's way to the agent

**The text** is `answerText` (`src/cards/answerText.ts`): one line saying that it is the captain's answer, to
which card and which revision, then Infinitary's words. What does not fit Pomade's limit is left out, the
longest answers to questions first and then the end of the words, and the text then names
`pomade-crew-card show`.

`deliverAnswer(place, text)` (`src/backend/answerDelivery.ts`) is the one way in. It writes the text to disk,
returns, and sends it with `agentTabs.sendText`. It throws for a text Pomade can never send: a blank one, one of
more than 16384 characters, one that starts with "/" (`answerTextProblem`). A text that cannot be kept leaves
the card answered; the backend's log says why.

- **To which tab:** for a card of a task that has a crewmate, the crewmate's tab, whichever session it is on by now, one
  after `/clear` too (`writerOfCard` in `src/backend/cardService.ts`); for a Group Leader's card, its group's leader. For any
  other, the one the card's session is in, wherever it was resumed; its `/clear` begins another agent. While no session is known, the
  tab that wrote the card, and the call then names no session.
- **Until it is sent** it is tried again when that agent's tab changes, when the backend connects, when Pomade
  is ready, and 10 seconds after the last try. Several texts for one card go in order.
- **`cards.read`'s `delivery`** is `{ status: "delivered", at }`, `{ status: "waiting", why, reason }`, or `null`
  when there was nothing to send. `cards.changed` tells when it changes. An answered card shows it, and an open one
  while a comment waits. The `reason`
  is a sentence for the Owner (`src/cards/deliveryWords.ts`):

| `why` | |
|---|---|
| `sending` | not tried yet |
| `no-pomade`, `not-ready` | Pomade is away, or still restores its tabs |
| `no-agent` | neither this Mac nor the card's file names a writer |
| `closed` | the session, or the tab, is not open |
| `exited`, `needs-you`, `other-session`, `draft` | Pomade's refusals: no agent runs there, it waits at a prompt, the tab is on another session, the Owner's unsent text is in the input box |
| `failed` | another refusal; the backend's log has it |

## Notices

Every open card has a notice in Pomade (`src/backend/cardNotices.ts`): the card's id is its key, "<writer>:
<card title>" its title, the writer as the card names it, and a click opens the route `card/<card-id>`
(`src/cards/cardRoute.ts`) in the card's project. A new revision is posted again under the same key. A card that is no longer open takes its
notice back; with Pomade closed the withdrawal waits in Pomade's queue. A card whose file turned unreadable
keeps its notice.

Pomade keeps notices for one run. On `pomade.ready` of a new run the open cards are posted again; on a
reconnect to the same run, or after the backend alone restarted, only what became open or was revised
meanwhile.

## Open agent

`cards.openAgent` (`src/backend/openAgent.ts`) focuses the tab the agent is in, found as for an answer. With no
such tab a crewmate at work on its task is brought back as Continue does it, on its model, effort and mode
(`src/backend/bringBack.ts`), once however many ask; any other agent's session is resumed in a new tab, in the folder it ran in, in
its agent's normal mode. `cards.read`'s `openAgent` says
beforehand whether that can be done, `{ possible: true }` or `{ possible: false, reason }`, and the card's
"Open agent" is off with the reason as its hint. It cannot be done when the tab is closed and no session is
known, when this Mac does not know which agent to resume (the card was written on another Mac and its session
is in no tab), and when the agent ran outside the workspace.

## Pictures

A body names a picture by its file: `<img src="shots/after.png" alt="The new timer">`. `pictureBody`
(`src/backend/bodyPictures.ts`) checks and reads each one when the card is created, and rewrites that tag's
`src`, `width` and `height`; every other byte of the body stays.

- **The path** starts from the folder the command runs in, or is absolute. The agent may name any file.
- **The checks:** a PNG, JPEG or WebP by its own bytes, at most 8 MB, 64 MB a card, with alt text. The first
  that fails refuses the card, in Infinitary's words (`src/process/ported/core/pi/cardImages.ts`).
- **The copy** is `<card-id>/<32 hex of its bytes>/<name>.<png|jpg|webp>` beside the card file, and the body names it
  `crew-picture:<32 hex>/<name>.<ending>`. The name is the agent's file's own, with a dash for what is no letter, digit, dot
  or dash: Pomade's window shows a picture by its file's name. A body may also name a copy with no folder,
  `crew-picture:<32 hex>.<ending>`, which has no better name to show. The scheme makes it no path, so an agent can send back the body it read with
  `show`. Copies are never deleted: an earlier version in the thread may show them.
- **An address** (`data:`, `https:`) is left as written, as Infinitary does; a frame draws only `data:`.
- **A recording, a sound clip or a data file** named by the body (`data-inf-demo`, `data-inf-sound`, a JSON
  `<script src>`) refuses the card, since Crew keeps no copy of one.
- **On the screen** `CardPage` reads each picture with `cards.picture` and gives the body a `data:` address. A
  click, or Enter or Space on a focused picture, gives `host.pictures.show` the paths of all the card's
  pictures; the menu of a right-click gives `host.tabs.openFile` the one. A picture inside a link, a button, a
  `<summary>` or a label takes no press of its own.
- **A link** in a body goes to `host.tabs.openLink`, which opens an `http:` or `https:` address where the user's
  "Web links open in" setting says and refuses any other.

## Code in a title

Code between backticks in a card's title and thread shows as code, as it does in the body. A place with one short line, such as
a list, a notice or a tab's title, shows it without the marks. The titles of tasks go by the same rule, and the last words above the
Group Leader's message box show code (`src/cards/codeMarks.ts`, `src/ui/core/CodeText.tsx`).

## Files named on a card

A file's name in a card's title, body, steps or thread is a link. Which words may name a file is read by
`src/cards/fileNames.ts`, for the backend that looks them up and for the screen that draws them. What no file
matches stays plain text.

- **Looked for once,** when the card or a reply is sent (`src/backend/fileLinks.ts`): first in the crewmate's
  worktree through git, then by one `files.findByName` of Pomade, whose nearest level with a match counts:
  the project, the group, the workspace. On a Group Leader's own card all projects of its group are the first level, then
  the workspace. The name must be the file's whole name. The search has 3 seconds;
  after that, and in a Pomade without the call, the card goes up without links.
- **One name, several files:** up to ten are offered in a menu, each with its folder; more than ten make no link.
- **Kept** in `<card>.links.json` beside the card, as project id and path in it, so a link outlives a moved
  project and a removed worktree. A revision keeps the old link of a name the new search does not find.
- **Opened** by `cards.file`, which takes the link's number and the file's number in it, never a path, and looks on
  the disk: the worktree's copy while it is there, then the project's file, else "File not found". In a tab the
  file opens in the project that owns it; on the Group Leader's screen beside the card, and with Cmd in its project.
- **The agent is told** in the command's answer which paths it wrote lead to no file. The card is not refused.

## The API

Types in `src/cards/api.ts`; the handlers in `src/backend/cardService.ts`. The command and the UI call it
through Pomade's broker (`host.apps.call("pomade-crew", …)`).

**Who may call.** Pomade lets any app whose manifest lists `pomade-crew` in `calls` call the API, and reads it
itself as `pomade`; it names the caller to the handler. The reads, `cards.list`, `cards.search`, `cards.read`
and `cards.picture`, answer every caller. Every other method answers `pomade-crew` alone, which is what Crew's
command and frames call as, so no other app answers a card as the Owner: it gets `capability-denied`, "Crew
alone may call <method>.", and nothing changes. `closedToOthers` (`src/backend/closedToOthers.ts`) holds the
rule for a service's handlers, given the names of its reads, so a method not named as one is closed. It goes by
the app id Pomade gives the caller: a process that reads Crew's key in Pomade's data calls as Crew.

| Method | Parameters | Answer |
|---|---|---|
| `cards.emit` | `{ caller: { tabId, projectId }, params, bodyFile?, cwd? }` — `params` as `emit_card` takes them, `bodyFile` the text of `body_file`, `cwd` the folder a picture's path starts from | `{ status: "shown", cardId, title, revision, pictures }` (`pictures`: how many copies Crew keeps), with `leftOut?: { head, files: { path, original }[] }` and `pullRequest?: { number, url, maintainer? }` on a merge card; `{ status: "refused", refusal }` or `{ status: "invalid", message }` |
| `cards.list` | `{ projectId? \| caller?, state?, limit? }` — neither project nor caller: every project | `{ count, cards: CardRow[] }`, open ones first, then the newest |
| `cards.search` | the same with `words` | the same, best match first; every word must match, a word's beginning counts |
| `cards.read` | `{ cardId, projectId? \| caller? }` | `{ status: "ok", saved, thread, agent, pictures, links, delivery, landing, leftOut, pullRequest, openAgent, agentWorks, times }`, `newer` or `broken` with its `reason`, or `missing`. `agent` is `{ tabId, sessionId, agentId, cwd }` or `null`; `pictures` is `{ src, path, alt, width, height }[]` in the body's order, `path` relative to the workspace; `landing` is what the press did to the card's task (`CardLanding`), or `null`; `leftOut` is the copies of private files kept out of what a merge card lands, `{ path, hash, original, same, back }[]`; `pullRequest` is the number of the one its Discard closes, or `null`; `times` is in "The times of a card" |
| `cards.answer` | `{ cardId, revision, button, words?, answers?, putBack?, notes?, projectId? \| caller? }` — `revision` the one the Owner saw, `answers` as the card file holds them, `putBack` the `{ path, hash }[]` of `leftOut` that are to land, with the button that merges alone | `{ status: "answered", saved }`, `{ status: "refused", reason }` or `{ status: "missing" }` |
| `cards.comment` | `{ cardId, revision, words?, notes?, projectId? \| caller? }` — words up to 4000 characters, or notes, or both; a note is `{ kind, label, heading, path, quote, comment }` | `{ status: "sent", number }`, the message's in the thread, `{ status: "refused", reason }` for a card that is not open, or `{ status: "missing" }` |
| `cards.close`, `cards.reply`, `cards.reviseAction` | `{ caller, params }` — `params` as the verb's call takes them | `{ status: "answered" \| "refused" \| "invalid", text }` |
| `cards.picture` | `{ cardId, src, projectId? \| caller? }` — `src` as in `pictures` | `{ status: "ok", type, base64 }` or `{ status: "missing" }` |
| `cards.file` | `{ cardId, link, at, projectId? \| caller? }`: the number in `links`, and of a path in it | `{ status: "ok", path, projectId }` or `{ status: "missing" }` |
| `cards.sent` | `{ cardId, line }`, of a card of Crew's own sessions: the message's `number`, or 0 for the files that went with the answer | `{ status: "ok", paths }`, relative to the workspace, `null` for a copy that is gone; or `{ status: "missing" }` |
| `cards.openPage` | `{ cardId }`, of a card of Crew's own sessions | `{ status: "file", path, projectId }`, `path` relative to the workspace; `{ status: "page" }` when it is open as the task's page; `{ status: "refused", reason }` or `{ status: "missing" }` |
| `cards.openAgent` | `{ cardId, projectId? \| caller? }` | `{ status: "opened", tabId }` or `{ status: "unavailable", reason }` |
| `cards.review` | `{ cardId, view, from, to, over, projectId? }` — one span in front of the Owner, whole each time; `view` names it, `over` ends it | `{ status: "kept" }` or `{ status: "missing" }`; no event tells of it |

With a `caller`, a `cardId` may be the short id that agent gave its own card.

Of an id that is in two projects' folders, a call means the card of the project it asks about. A `CardRow` of a
file that cannot be read has `status` `newer` or `broken` and a `reason` instead of the card's attributes, and
is in the list whatever `state` is asked for. Malformed parameters are refused with `invalid-params`.

**Event** `cards.changed`: `{ cards: [{ cardId, owner }] }`, when a card or its thread changed, whoever changed
it, or its answer's delivery did. A frame subscribes to `pomade-crew:cards.changed`. Changes made while Pomade
is closed are not told: a frame reads when it connects.

## What this Mac keeps

`<app state>` is Pomade's folder for the app (`POMADE_APP_STATE`). Nothing in it travels with the workspace.

| What | Where | |
|---|---|---|
| the writer's tab and session | `<app state>/card-agents/<owner>/<card-id>.json`: `{ tabId, sessionId, agentId, cwd }`, the last three `null` when unknown | a tab is one Mac's own; the card file names the session too |
| the index | `<app state>/card-index.sqlite` | made anew from the files at every start |
| answers and comments | `<app state>/answers/<owner>/<card-id>.json`: `{ waiting: [text, …], deliveredAt \| null }` | read at a start; what waits is sent then |
| the time a card is in front of the Owner now | `<app state>/reviewing.json`: `{ place, span }[]` | ended at a start |
| the code of this Mac | `<app state>/mac-id` | in the name of the review files it writes |
| what Pomade was told | `<app state>/notices.json`: `{ startId, posted: { <card-id>: revision } }` | for one run of Pomade |

## Tests

| Where | Covers |
|---|---|
| `src/backend/*.test.ts` | creating, the API and who may call it, the index, the watch, notices, delivery, put-off cards, the reviews kept of a card, the body's tags |
| `src/cards/*.test.ts` | the app's buttons, the answer's text, notes and their text, the check of a call's shape |
| `src/ui/**/*.test.ts` | the body's document and the hashes of its scripts, what is kept of a draft, the card's width, the footer's buttons, routes, times, what counts as the Owner's review, the models to choose from and what a start would get |
| `engine/src/crewHost/planCard.test.ts` | the plan the tests stand on (`src/cards/planCard.fixture.ts`) is what the core makes |
| `src/command/toon.test.ts` | the command's answer format |
| `e2e/cards.spec.ts` | the built command and backend as processes against the fake host |
| `e2e/card-view.spec.ts` | the panel, the card and the settings as real frames in the kit's window, a card's review counted in front and not behind another tab, the settings on crewmates with a scripted Agents app |
| `e2e/card-foot.spec.ts` | the lines the foot's buttons stand in, in the column and beside a terminal, for one to four buttons; the outline of a part, by its pixels |
| `e2e/card-parts.spec.ts` | an engine's plan with its ticks and every state of its critique; the count of a card's questions and its arrows; what the user asked, and the model; the keys of the buttons; wide and narrow, light and dark |
| `e2e/options-chart.spec.ts` | the chart in its three forms, its options answered by hand and by keyboard, after a new version and a reload, a comment on one, and the tables that draw nothing; wide and narrow, light and dark |
| `e2e/card-conversation.spec.ts` | files chosen, dropped, pasted, taken away, refused, sent and opened, and what the engine gets; the picks under a message; ⌘F, whose it is, its order and its place over a new version |
| `e2e/card-notes.spec.ts` | comments on selected words and picked parts, sent alone and with a choice; what a click and Esc do in the mode and out of it; Chat; the column and its cue; a draft after a reload and a revision; the wait for an agent; the same in the Group Leader's popup and beside a terminal |
| `e2e/group-leader-screen.spec.ts` | a card answered and reviewed in a popup ([Group Leader's screen](group-leader-screen.md), "Tests") |
| `e2e/ui.spec.ts` | the tab's connection, the skill's notice, the skill in the build |
| `e2e/landing.spec.ts`, `e2e/pull-requests.spec.ts` | a crewmate's merge card pressed in the tab ([tasks](tasks.md), "Tests") |
| `e2e/own-work.spec.ts` | the crew's own sessions: files left out and put back with the card's next version, a project's choices, discarded work brought back and deleted |

## Known limits

- A card opened with the keyboard elsewhere in Pomade, and never pressed, counts for up to five minutes after the Owner
  leaves Pomade's window: nothing tells the frame.
- When a card's tab is closed, up to 5 seconds of its last look are lost.

**What a card asks for and Crew does not do**

- **Merge and Discard on an ordinary agent's card perform nothing:** the press reaches the agent as an answer, and the agent carries it out.
- **A put-off button pressed after its time** closes the card and raises it again at once, as in Infinitary.
- **Two Macs with Crew running on one synced workspace** each raise a put-off card.
- **`asking` and `design_only`** are taken and draw nothing on the card, as in Infinitary; `answering` changes
  only the button of a crewmate's answer note.
- **An attached file cannot be viewed.**
- **Not in the body, of what Infinitary has:** an author's scripts, `data-inf-action` and `data-inf-draft`
  buttons, the Copy button of a `data-inf-copy` block, keys that move between questions,
  `inf.stage`, `data-inf-check-all`.
- **Pictures by address:** an `<img>` that names `https:` or `file:` is taken and shows nothing. So does a font
  file a style sheet names: the text falls back to another typeface.
- Help and some refusals name tools and commands Crew does not have.

**The screen**

- **The last moment of typing can be lost** when the tab closes: a draft is written five times a second at most.
- **A draft stays kept** in Crew's state when its card is answered or withdrawn elsewhere and never opened here again.
- The list reads each card for its writer's name, which a `CardRow` does not carry.

- **Chosen files that were not sent** are gone when Crew's tab closes or loads again; the words stay.
- **A sent file opens under the engine's name for it,** such as `file-1-3f9a2c10.csv`.

**Delivery and identity**

- **An answer can arrive twice** when the connection to Pomade ends while it is being sent: Crew cannot know
  whether it was typed, and sends it again.
- **An answer whose agent is not told:** when the backend stops between writing the card file and keeping the
  text, or the text cannot be kept, nothing sends it later. An answer written into the file by anything but
  `cards.answer` is not sent either.
- The same card id in two projects' folders has one notice.
- An ordinary agent's card emitted before Pomade knows the session is under the tab's scope; once the session is
  known, the agent cannot revise that card.

Tickets: E-002.
