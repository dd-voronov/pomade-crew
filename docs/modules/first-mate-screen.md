---
doc: docs/modules/first-mate-screen.md
audience: engineers, product
holds: a group's first mate's screen — what it shows and from where, a crewmate's states, the popups, the group's popup, the directions, what it shows without a first mate, tests and known limits
kind: reference
---

# The first mate's screen

One screen a group: its first mate in the middle, the crewmates around it, and at the right the cards that wait on the
Owner. The code is `src/ui/mate/`; `MatePage.tsx` puts it together, and knows nothing of the place around it. There are two:

- **Pomade's whole area:** the manifest's screen `first-mate`, one frame a group, opened by
  `screen.open({ key: <group id> })` (`MateScreen.tsx`). Behind a project the frame lives on at its
  size and is not told that it is hidden. So there a card counts as read, and the time of review runs, only while the
  frame itself has the keyboard (`src/ui/core/frameFocus.ts`).
- **A tab:** the route `mate/<group id>` (`mateRoute` in `src/ui/core/routes.ts`).

## What it shows

| Part | Where | From |
|---|---|---|
| the crew | `useCrew.ts`, `Stage.tsx` | `groups.list`, `groups.access`; `tasks.list` of the group, wherever its projects are now, and `tasks.read` for each task at work or waiting for its turn |
| "Waiting on you" | `Waiting.tsx`, `CardList` | `cards.list` of the group: the cards of tasks. A card of the Owner's own agent, and a file Crew cannot read, stay in the project's side panel |
| the task card | `TaskCard.tsx` | the task, its times and history; context, cost and model from `sessions.get` of `pomade-agents` (`useSession.ts`) |
| the Group popup | `GroupCard.tsx` | `groups.access` and `groups.document` ([groups](groups.md)) |
| the Directions button and popup | `DirectionsCard.tsx`, `directionCalls.ts` | `directions.list` ([directions](directions.md)) |
| the message box, and the bar over it for who was cut off | `MateBox.tsx` | the last exchange with the first mate |

It reads again at `cards.changed`, `tasks.changed` and `groups.changed`, the directions at `directions.changed` and `groups.changed`; an open task card each minute too, since its
times grow. The calls are in `crewCalls.ts`, typed by the API's types: those of tasks through `src/tasks/onScreen.ts`. A crew that no
ellipse holds stands in two columns beside the first mate (`ring.ts`).

A crewmate has no button on it. Resting on it with the pointer or the keyboard shows a summary; a press opens its task.

## A crewmate's state

`crewState.ts` makes one state of what holds the crewmate (`held`: [tasks](tasks.md), "Pause, Continue and a restart"), its
tab, its open card and its history. Colours are few, and
a mark tells apart those that share one.

| Colour | States |
|---|---|
| blue | working; pausing after this step |
| amber, `?` | needs the Owner's decision; needs them in its terminal |
| green, `✓` | finished, needs approval; done |
| grey | idle; paused by the Owner or by an agent `‖`; stopped by an agent `■`; dropped; dashed: cut off, waits for its turn, session closed, not started, not known |
| red | stopped by the Owner `■`; broken `!` |

What it does now is its card's title while that waits, else the last thing it said of its work; while it pauses, why the
crewmate has not been told yet, if it has not.

**A task that waits for its turn** starts by itself and is not held: it is in the queue for its project's folder
(`queued`), or has the start policy `when-ready`. Its line says for what: who has the folder, or which task has to be
done. An open task that waits for somebody to start it is not on the screen.

## The popups

The main popup holds a card, a task, the group or its directions. Beside it is a stack: one part open, the others rolled up to a line
each, a terminal first. `popups.ts` is the whole state and each change of it, with no screen in it.

- **A card** is `CardPage`, the same as in the tab: its drafts, its place and its count of the Owner's review; Esc pressed in its body reaches the page too. While the
  popup beside covers it, or another card is there, its time does not count.
- **After an answer** the next waiting card opens in its place. `‹ 1 / 4 ›` steps through them.
- **Put aside, Clear,** a press on the empty ground and Esc close popups and stop nothing. Esc goes one step: the popup
  that covers the other gives way, then the one beside closes, then the main one.
- **Each popup keeps** what was beside it, the width of the two and their sides, until its card is answered, also while
  Crew's tab shows something else.
- **The list gives way** when something opens beside, into its button; only a press on the button brings it back.
- **What fills the popup beside** is `BesideFill` (`beside.tsx`): one element for an item, a terminal or a file. The
  screen owns the head, the stack and the sizes. The sides swap by their order on the screen alone, so a frame in them is
  never loaded anew.

"Stop" asks once, then ends the session at once through `tasks.stop`, also in the middle of a turn. When the session
cannot be ended, the card says why ([tasks](tasks.md), "Pause, Continue and a restart").

**Pause** is for a crewmate at work, **Continue** for one that is held or whose session has ended. **Continue all**, in the
bar over the message box, sends on the group's crewmates that a restart of Pomade cut off, and says who was left and why.

## The Group popup

Each project has its choice, open for work or read-only; "in a worktree" or "in the folder" says where a crewmate would
work. A change is `groups.setAccess`.

GROUP.md is shown, and changed as plain text. "Write it" makes the first one. What was typed and not saved stays while
the popup is closed. A save names the version that was read; when the document is another one by then, nothing is written:
the popup says so and shows the text there is now over the Owner's own, which stays in the editor. "Save mine over it"
writes over the version shown, "Drop mine" leaves it.

## The Directions popup

The button has a pale count of the new lines, and none at zero. They never count in "Waiting on you".

The new lines stand on top, "New, already in use": the line, why, whom it reaches and who suggested it. **Keep** approves
one and it goes down to the others; **Dismiss** removes it. The approved lines stand under whom they reach: every group,
the whole group, each project, first mate only (`directions.ts`); a heading with no line is not there. **×**, shown on the
line under the pointer and at the keyboard's focus, deletes one. What was dismissed or deleted is remembered, and a notice
says the first mate will not suggest it again.

No line is added here: the foot sends the Owner to the first mate. The list follows each change, also one made by hand in
the files. A press on a line that was changed or removed meanwhile does nothing and says so, over the list as it is now.

## Without a first mate

`laterCalls.ts` is the one place that names what the screen asks of the first mate's session: `mates.read` and
`mates.send`. A build whose backend does not have them shows the first mate as not there yet, and the message box says so
and sends nothing. Nothing is made up in its place.

## Tests

| Where | Covers |
|---|---|
| `src/ui/mate/*.test.ts` | the states, the popups, the ring, GROUP.md, the directions' headings, the words |
| `src/tasks/onScreen.test.ts` | what the screen reads of a task is what the API answers, and what it asks is what the API takes |
| `e2e/directions-popup.spec.ts` | over Crew's real backend: the count, Keep, Dismiss, ×, a line that comes while the popup is open, a press on one that was changed |
| `e2e/first-mate-screen.spec.ts` | over Crew's real backend: three tasks with their states, a card answered and one left, the time it was reviewed; Pause and Continue, Continue all after a restart; a project without git opened, and a task that waits for its folder; GROUP.md made, changed, and changed by another meanwhile. Over a scripted one in the API's types (`e2e/support/mateStage.ts`): summaries, Stop, the popups' places, the first mate's exchange, a Crew without one, 1180 px, reduced motion |

## Known limits

- Pomade does not tell an app a project's icon, so a crewmate's sign has two letters of the project's name.
- The popup beside says that a terminal cannot be shown there yet, and "Open in project" goes to its tab.
- Nothing in Pomade opens the screen by itself yet: it has no row in the Projects panel.
