---
doc: docs/modules/group-leader-screen.md
audience: engineers, product
holds: a Group Leader's screen — the row that opens it and its number, what it shows and from where, a crew with team leads, a crewmate's states, the popups, the group's popup, the directions, the Group Leader's menu and its past conversations, the Group Leader's words, tests and known limits
kind: reference
---

# The Group Leader's screen

One screen a group: its Group Leader in the middle, the crewmates around it, and at the right the cards that wait on the
Owner. The code is `src/ui/mate/`; `MatePage.tsx` puts it together.

It stands in Pomade's whole area: the manifest's screen `first-mate`, one frame a group, the group's id its key
(`MateScreen.tsx`). Behind a project the frame lives on at its size and is not told that it is hidden. So a card counts as
read, and the time of review runs, only while the frame itself has the keyboard (`src/ui/core/frameFocus.ts`).

## The row that opens it

Pomade draws Crew's row "Group Leader" (the manifest's `groupRow`) in each top-level group of the Projects panel, and a press
opens the group's screen. Its number is the group's cards that wait on the Owner, the ones "Waiting on you" lists: both go
by `src/cards/ofCrew.ts`, and by the same group of a card. The backend sets it (`src/backend/groupRowCounts.ts`), so no
screen has to be open: when a card, a task or a group changes, and all of them anew at each connection, at a start of
Pomade and after a change of the groups, since Pomade keeps them only for its run. What a folded group shows is Pomade's.

## What it shows

| Part | Where | From |
|---|---|---|
| the crew | `useCrew.ts`, `Stage.tsx`, `StageUnits.tsx`; with team leads `mapLayout.ts`, `useMapView.ts`, `SizeControl.tsx` | `groups.list`, `groups.access`; `tasks.list` of the group, wherever its projects are now, and `tasks.read` for each task at work or waiting for its turn |
| "Waiting on you" | `Waiting.tsx`, `CardList` | `cards.list` of the group: the cards of tasks and the Group Leader's own ([Group Leader](group-leader.md), "Its cards"). A card of the Owner's own agent, and a file Crew cannot read, stay in the project's side panel |
| the task card | `TaskCard.tsx`, `KeptWork.tsx`, `LeadParts.tsx` | the task, its times and history, who started its agent and who filed it; of a discarded one of the crew's own sessions `work.kept`; context, cost and model from `sessions.get` of `pomade-agents` (`useSession.ts`) |
| the Group popup | `GroupCard.tsx`, `MergeAlone.tsx`, `BrowserTick.tsx`, `KeptWork.tsx` | `groups.access` and `groups.document` ([groups](groups.md)); with sessions of Crew's own also `engine.mergeAlone.read`, `work.projects` and `work.kept` (`workCalls.ts`) |
| the Directions button and popup | `DirectionsCard.tsx`, `directionCalls.ts` | `directions.list` ([directions](directions.md)) |
| the Past conversations popup | `PastCard.tsx` | `mates.past` ([Group Leader](group-leader.md), "Past conversations") |
| the message box | `MateBox.tsx` | `mates.read`, `mates.send` ([Group Leader](group-leader.md)) |
| the bar for who was cut off, here and in the side panel (`src/ui/panel/ProjectCutOff.tsx`) | `CutOff.tsx` | `tasks.continue`, `tasks.continueAll`; with sessions of Crew's own it also lists who waits, each with Continue ([the screens over the engine](../ARCHITECTURE.md#the-screens-over-the-engine)) |

It reads again at `cards.changed`, `tasks.changed`, `groups.changed` and `mates.changed`, the directions at `directions.changed` and `groups.changed`; an open task card each minute too, since its
times grow. The calls are in `crewCalls.ts`, typed by the API's types: those of tasks through `src/tasks/onScreen.ts`. A crew without a team lead that no
ellipse holds stands in two columns beside the Group Leader (`ring.ts`). A crewmate's sign holds its project's icon from
Pomade (`projectIcons.ts`), or two letters of the project's name when it has none or its picture does not load.

Resting on a crewmate with the pointer or the keyboard shows a summary (`StageSummary.tsx`); a press opens its task.

## A crew with team leads

[Team leads](../ARCHITECTURE.md#the-crews-own-agent) are there with sessions of Crew's own alone. A crew with one is a map (`mapLayout.ts`):

- **A lead** is one box with its crew's size on a button of its own. That button, or a press with Cmd or Ctrl on the box, folds the crew out and in; the Group Leader's menu does it for all.
- **All folded and with room,** everybody stands on the ellipse. Else lines lead from the Group Leader to the leads and single crewmates, and from an unfolded lead to its crew.
- **Three sizes,** full, small and icons. The size follows the room, full or small, until the Owner chooses one by the menu, a pinch or the control under the map; "Fit" gives it back to the room. The
  control is there when full does not fit or a size was chosen.
- **What is unfolded and the size** live as long as the screen and are saved nowhere (`useMapView.ts`).
- **A specialist** stands as a crewmate, with its role from its folder's name. What only helps another's work, a review or a part of a program, is nobody on the screen; a program shows as marks on whoever started it.

A lead's popup has beside a crewmate's (`LeadParts.tsx`) its plan, team and cost in figures, and its crew. One of the crew opens in the same popup, and Back or Esc returns to the lead.
Pause, Stop and Continue on a lead cover its crew and say so.

## A crewmate's state

`crewState.ts` makes one state of what holds the crewmate (`held`: [tasks](tasks.md), "Pause, Continue and a restart"), its
tab, its open card and its history. Colours are few, and
a mark tells apart those that share one.

| Colour | States |
|---|---|
| blue | working; pausing after this step; its program works; a lead that waits for its crew |
| amber, `?` | needs the Owner's decision; needs them in its terminal; at its cost limit `$` |
| green, `✓` | finished, needs approval; done; a lead whose work is merged and waits for the Owner's test |
| grey | idle; waits for its team lead; paused with its team lead, or stopped at that one's cost limit `‖`; paused by the Owner or by an agent `‖`; stopped by an agent `■`; dropped; dashed: cut off, waits for its turn, session closed, not started, not known |
| red | stopped by the Owner `■`; broken `!` |

What it does now is its card's title while that waits, else the last thing it said of its work, behind "Paused", "Cut off" or
"Closed" when it is not at work any more ("Cut off · Reading the project"); while it pauses, why the
crewmate has not been told yet, if it has not.

**A task that waits for its turn** starts by itself and is not held: it is in the queue for its project's folder
(`queued`), or has the start policy `when-ready`. Its line says for what: who has the folder, or which task has to be
done. An open task that waits for somebody to start it is not on the screen.

## The popups

The main popup holds a card, a task, the group, its directions or its past conversations. Beside it is a stack: one part open, the others rolled up to a line
each, a terminal first. **Pomade holds them** (`popups.*`): which are open, their widths and sides, and what was beside each
main popup until it is forgotten. It draws the terminals, which are the very tabs, the files, the lines and the divider over
the frame. Crew draws its own main popup where Pomade says (`usePopups.ts`, `PopupPlace.tsx`), and gives the area the
popups lie in. `popups.ts` names Crew's popups for Pomade: a card by its id, a task by project and id, `group`, `directions`, `conversations`.

- **Alone,** a popup of Crew's has the width that fits it: a card the Owner's setting, the group 820 px.
- **A terminal** is opened by its tab's id, any session's (`openTerminal` in `MatePage.tsx`): beside the popup that is open,
  else by itself. The wheel in the middle opens the Group Leader's, when `mates.read` names its tab. A session that is in no
  tab is said to be so.
- **A file** named on a card opens beside it, with Cmd in its project. What Pomade cannot show it says itself.
- **"Open in project"** on a terminal or a file is Pomade's button; the task card has its own for the crewmate's tab. After a
  restart it brings that tab back, with its agent.
- **A card** is `CardPage`, the same as in the tab: its drafts, its place and its count of the Owner's review; Esc pressed
  in its body reaches the page too. While the popup beside covers it, or another card is there, its time does not count.
- **After an answer** the next waiting card opens in its place, and takes no press until the Owner can have seen it
  ([cards](cards.md), "A press that is not meant"). `‹ 1 / 4 ›` steps through them.
- **A card of a finished task** has the task's key in its head.
- **"Open terminal"** is on, alike on a card and in the task popup, whenever the agent has a tab, also one whose agent
  does not run; else it is off and says why (`noTerminal` in `words.ts`). After a restart Pomade brings a tab that waits
  back when a popup shows it, with its agent. That sends nothing: a crewmate that was cut off stays so until Continue.
- **What a press did** ("Answer sent") is told for a moment over the last words with the Group Leader, under the popups and
  their row.
- **Put aside, Clear,** a press on the empty ground and Esc close popups and stop nothing. The press has to begin and end
  on the ground: selecting text out of a card closes nothing. Esc goes one step: the popup
  that covers the other gives way, then the open one beside closes, then the main one. With the keyboard in a terminal Esc is
  the agent's; in a file it closes the file.
- **Each popup keeps** what was beside it, the width of the two and their sides, until its card is answered
  (`popups.forget`) or Pomade quits.
- **The list gives way** when something opens beside, or when a conversation would leave the card under 680 px, into its button; only a press on the button brings it back.
- **The sides swap** by a drag of a head, past a quarter of the width: Pomade's heads are Pomade's, the card's is Crew's.
  Crew's popup is one element wherever it stands, so the frame of a card's body is never loaded anew. The task's
  name is a part of the head that also takes a press. A card stays under the pointer while it is held. Should the drag's
  end not be told to this frame, the card goes back with the next move without a press, when the keyboard goes elsewhere,
  or after 10 seconds without a move.

"Stop" asks once, then ends the session at once through `tasks.stop`, also in the middle of a turn. When the session
cannot be ended, the card says why ([tasks](tasks.md), "Pause, Continue and a restart").

**Pause** is for a crewmate at work, **Continue** for one that is held or whose session has ended. A session of Crew's own
that a restart of Crew closed goes on by itself: until then its crewmate has Pause and Stop, and one that Pomade's end cut
off has Stop beside Continue. **Continue all**, in the
bar over the message box, sends on the group's crewmates and the Group Leader that a restart of Pomade cut off, and says who was left and why.

## The Group popup

Each project has its choice, open for work or read-only; "in a worktree" or "in the folder" says where a crewmate would
work. A change is `groups.setAccess`.

With sessions of Crew's own it has three parts more:

- **"What merges without you",** one choice for the group: "Nothing", "Low-risk only" or "Everything" (`engine.mergeAlone.write`). When there is none on this Mac that holds, it stands at "Nothing" and says why
  ([merges](../ARCHITECTURE.md#merges-and-the-standing-directions)).
- **"Its checks start a browser or an app",** a tick under each project that is open for work, while the group has a read-only one. It
  takes the guard on the read-only projects off for work in that project; one note under the list says what stands in for it.
- **"Discarded work that is kept"** ([the engine](../ARCHITECTURE.md#discarded-work)), what still waits, the newest first, each with "Bring it back" and "Delete"; "Delete all" from two on. What is
  brought back leaves the list, and a line above it names the branch, with "Copy its name", until the popup closes. Either way to delete asks for a second press,
  one question at a time, and says beside it what could not be deleted and why. With nothing to list or to say the part is not there.

GROUP.md is shown with its headings, lists and code in backticks, and changed as plain text. "Write it" makes the first one. What was typed and not saved stays while
the popup is closed. A save names the version that was read; when the document is another one by then, nothing is written:
the popup says so and shows the text there is now over the Owner's own, which stays in the editor. "Save mine over it"
writes over the version shown, "Drop mine" leaves it.

## The Directions popup

The button has a pale count of the new lines, and none at zero. They never count in "Waiting on you".

The new lines stand on top, "New, already in use": the line, why, whom it reaches and who suggested it. **Keep** approves
one and it goes down to the others; **Dismiss** removes it. The approved lines stand under whom they reach: every group,
the whole group, each project, Group Leader only (`directions.ts`); a heading with no line is not there, but for the first two, which lines are moved between. The
buttons at a line's right show on the line under the pointer and at the keyboard's focus. **×** deletes one. What was dismissed or deleted is remembered, and a notice
says the Group Leader will not suggest it again.

**A line is changed where it stands** (`DirectionLine.tsx`), by a double-click or its pencil. The field lies over the words,
which keep its size, so nothing moves. Enter saves, and so does a press elsewhere in Crew; Esc or an empty text leaves the line as it
was. When the window itself loses the keyboard the field stays open and nothing is saved. While it is open the line stays in its place, whatever another hand does. When another hand
changed it, nothing is saved: a notice has the words there are now and those the Owner wrote. Words that cannot be a line stay in
the field, with the reason.

**A line is dragged** (`useLineDrag.ts`) between "Every group" and the whole group: the part that takes it has a dashed edge,
and is tinted under the pointer. The arrow at its right does the same. Esc, or a release elsewhere, moves nothing. A new line may
be dropped on its own part too, which approves it. A line for a project or the Group Leader only stays where it is and has no arrow.

No line is added here: the foot sends the Owner to the Group Leader. The list follows each change, also one made by hand in
the files. A press on a line that was changed or removed meanwhile does nothing and says so, over the list as it is now.

## The Group Leader's menu

**⋯** beside the Group Leader's name opens a menu. With team leads it has the size of the crew and the folding of all leads on top; always there are:

- **Past conversations** opens the popup below.
- **Start fresh** acts at once, with no question ([Group Leader](group-leader.md), "Start fresh"). When it cannot, a notice says why.

**The Past conversations popup** lists the ended conversations of the group's leader, the last one first: the Owner's first
message and the days it began and ended. A press opens the conversation beside the list, a file in Pomade's viewer.

## Arriving from the First Mate

The [First Mate's](first-mate.md) screen opens this one with a route (`arrival.ts`): with a card, which opens, or to the group alone. A card that waits no more leaves the screen as it is, and a line says so.
The screen tells the backend that the Owner has it in front (`useTellLooked.ts`), so what finished until then is no news to the First Mate.

## The Group Leader's words

Over the message box stand the Owner's last message and the Group Leader's last words, in the order they came. A message is
there at once, the answer when its turn ends. Each message that has not been delivered stands there with the reason, and
goes by itself when it can. In Crew's own sessions a message the Group Leader has not heard is marked `queued`, with **Cancel**
beside it (`sessions.cancel`); of several the last two stand there, and a line says how many more wait. In own sessions an answer on a
card that begins a turn of the Group Leader's stands there as a message does, by its button's words, once that turn has ended with the Group
Leader's words. Until then, and when the answer begins no turn, as one to a crewmate's card, the lines stay. A reply to a later message takes
their place (`mateMethods.ts`, patch `H99-what-came-of-an-answer`). Start fresh clears the old conversation's words at once, in every window that shows the Group Leader; in
own sessions Crew keeps when it was pressed (`ownMates.ts`) and shows nothing from before. A message the First Mate brought stands there as "you, via First Mate".

Under its name stands what the Group Leader does (`src/mates/words.ts`): "idle", "working" and the like, and when news of the
crew waits for the Owner's next message. After Start fresh it is "starts with your first message".

## Tests

| Where | Covers |
|---|---|
| `src/ui/mate/*.test.ts` | the states, the popups, the map, the arrival, GROUP.md, the directions' headings, the words |
| `src/tasks/onScreen.test.ts` | what the screen reads of a task is what the API answers, and what it asks is what the API takes |
| `e2e/directions-popup.spec.ts` | over Crew's real backend: the count, Keep, Dismiss, ×, a line changed in its place, dragged and moved by the keyboard, at 1280 and 374 px, a line that comes while the popup is open, a press and an edit on one that was changed |
| `e2e/group-leader-screen.spec.ts` | over Crew's real backend: three tasks with their states, a card answered and one left, the time it was reviewed; Pause and Continue, Continue all after a restart; a project without git opened, and a task that waits for its folder; GROUP.md made, changed, and changed by another meanwhile. Over a scripted one in the API's types (`e2e/support/mateStage.ts`): summaries, Stop, the popups' places, the Group Leader's exchange, a message that waits, 1180 px, reduced motion |
| `e2e/crew-map.spec.ts` | a crew with team leads: folding, the three sizes, the summaries, the keyboard |
| `e2e/lead-popups.spec.ts` | a lead's popup with its crew, its test card, its cost limit, Pause and Stop; a specialist's popup; the choice of what merges without the Owner |
| `e2e/arrival.spec.ts` | the ways here from the First Mate |
| `e2e/presses.spec.ts` | at the pace of a hand: a double-click, fast clicks, a held key and a tapped one on an answer; what a double-click selects; a new version of a card in the tab; a double-click on Continue all, Stop, a crewmate and the list |
| `e2e/group-leader-place.spec.ts` | a card with its terminal and two files, as it was after a visit to a project; what goes with an answer; the Group Leader's terminal; over the real backend, the number on the row and Stop |
| `e2e/group-leader-session.spec.ts` | over the real backend: the messages and the answer, the Group Leader's own card, which cards count; the menu, Start fresh and a past conversation opened ([Group Leader](group-leader.md)) |
| `src/backend/groups.test.ts` | the number on the row: which cards, when it is set anew, a Pomade without the call |

The kit's fake host holds the popups and draws none. `e2e/support/popupLayer.ts` draws them as Pomade does, with the kit's
layout and moves; the terminal's text is made up, and a file is its plain text.

## Known limits

- While the Owner types in a terminal beside a card, the frame has no keyboard: the card's time of review stands.
- A card dragged by its head to the other side goes under the popup Pomade draws there.
- The divider is moved by the pointer alone.
- A card in the open list raises Pomade's notice too: a frame in the full-screen place cannot tell whether it is in front.
- A Pomade without screens and popups (0.4.0) shows no row, and the screen cannot be opened.
