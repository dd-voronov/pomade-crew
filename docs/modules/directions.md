---
doc: docs/modules/directions.md
audience: engineers, product
holds: standing directions — the two lists and the form of a line, who may change them and on whose word, the Owner's review, merging under a line, what a crewmate is given and when, the API, tests and known limits
kind: reference
---

# Standing directions

A **standing direction** is a lasting instruction on how the crew works for the Owner: when to ask, which model, how
much care. Agents are told it and normally follow it; it is no guarantee. A fact about the group goes into its
[GROUP.md](groups.md), and how a project's code is written into that project's docs.

## The lists

| File in the workspace | Holds for |
|---|---|
| `Apps/pomade-crew/DIRECTIONS.md` | every group |
| `Apps/pomade-crew/groups/<group's id>/DIRECTIONS.md` | one group, beside its GROUP.md |

A list is Markdown that a person reads and edits in any editor. Each top-level item of a list in it, outside code and
comments, is a direction (`src/directions/document.ts`). The last brackets of an item say what it is, as far as Crew
knows every part of them; other brackets are the text's own.

```
- Ask before you add a dependency.
- Keep every question short. [project: QuizLab (quizlab)]
- Start docs work on the small model. [first mate only]
- Check each price twice. [new; suggested by the crewmate of QUIZ-3: one was wrong]
```

- With nothing after it a line is approved, and for every crewmate its list is for.
- `project:` names a project and its id. The id counts, so a rename changes nothing. A person may write the name alone;
  one that no project has reaches no crewmate.
- `first mate` in the brackets is the Group Leader. The file keeps the process's word, since agents read it too.
- `new` is one nobody has approved. It works at once, as guidance and never as a permission.

Crew changes the lines of one item and leaves every other character as it is. It reads the file and writes it in one
step, so what was saved by hand before is in it. A line's id, `d-` and eight characters, is made of its list, reach and
words: one that was changed by hand is another line, and an act on the old one finds it gone.

**Crew's own record** is in `Apps/pomade-crew/directions/`, a JSON line a change (`src/backend/directionLists.ts`): how
the Owner approved a line (Keep, an edit or a move in the popup, a message, a card), and the lines they dismissed, deleted or had removed.

**Approved on the record** is more than approved. A line written by hand with no `new` is approved as guidance, but any
agent can write the file, so Crew counts it as the Owner's word only when its record says so of these very words. A line
whose words changed is another line, with no approval; a dismissal, a deletion or a removal ends the approval there was. The `list` of the
Group Leader shows a line without a record as `approved in the file alone`.

## The Group Leader's command

`pomade-crew direction add | replace | remove | list`. `add` names the scope: `everywhere`, `group`, `captain` (Group Leader
only) or a project of the group.

- **`--from`** names where the Owner said or chose it. Code checks it (`src/backend/directionSources.ts`): a card of this
  group that they answered or wrote under, or `message:<id>`, a message of theirs to the Group Leader. A press on Merge, or on a note's button with no words, says nothing about a
  direction. The line is then approved. A source that fails is refused and nothing is saved.
- **With no `--from`** the line is new, and `--why` is needed. `--suggested-by` names the task whose crewmate had the idea.
- **An approved line** is replaced or removed only with a source. So is a line that is to reach every group from now on.
- **A line the Owner turned down** is refused when its words come again, whatever their case and marks, unless a source
  shows that they ask for it now. `list` has these lines at its end.

Whether the Owner's words say what the line says is the Group Leader's to judge.

## Merging under a direction

This is how it goes in Pomade's terminals. In Crew's own sessions the engine does it, and a group has a choice of its own beside the directions
([merges](../ARCHITECTURE.md#merges-and-the-standing-directions)).

`pomade-crew settle --task-id <task> --mode land --direction d:<id>` merges a crewmate's finished work with no card and no
press, when an approved line says that such work merges without asking (`src/backend/directionMerges.ts`; `--mode merge-pr`
is the same). Only the leader of the group may, and only work whose crewmate it started. The merge is the one a press on the card sets
going ([tasks](tasks.md), "Landing"), with all its refusals. Every doubt refuses, and nothing is merged when

- the line is not in the list, is new, is not approved on the record, or is not for the task's project;
- it names a rating that the crewmate did not give, or that is above what the line allows, or names ratings in words Crew
  does not read;
- another line that reaches the project, a new one too, says to ask at these ratings;
- the crewmate is at work, held, has a text on its way, has not reported `finished`, or worked, was told or was answered
  something since; its branch is not at the commit it reported; or a card of its waits for the Owner's choice or names a
  step only they can take;
- a merge card of this version would be refused or could not be merged.

Right before the merge Crew looks again: a line deleted by then stops it, and so do words of the Owner's on one of the
crewmate's cards.

**Ratings** are the crewmate's, from its report (`--risk`) and its open merge card; of one rated twice the higher counts.
`src/directions/ratings.ts` reads a line's words for them, in a few English forms: "low on everything", "low on evidence
and undo", "at most medium on blast radius", "nothing high", "ask when high on novelty". What it cannot read refuses. The rest of a
line, such as whether a change is docs only, is the Group Leader's to judge.

**What is kept of it.** The task's `landed` line has the direction's id and words (`under`), and `show` says them. The
Group Leader's next note, a card that asks nothing, lists each merge under "Merged without asking"
(`src/cards/mergedWithoutAsking.ts`); those not yet listed are in the app's machine-local state, `direction-merges.json`, kept for the group, so they outlast
Start fresh and a fold.

`src/backend/directionCallers.ts` is the one place that says who may call: the group's [Group Leader](group-leader.md), and an agent
in a project of the group that is no crewmate. A crewmate hands its idea back in its report, and `pomade-crew-task` has no such verb.

## What a crewmate is given

Every line for all groups, its group and its project, whole, in Infinitary's words (`renderDirections`), and never another
project's or a Group Leader only line. The list is in its brief, when there are any lines, and it gets the whole list again

- at its next turn after a change, however many changes there were, and
- when its session was opened again.

**A change sends nothing.** A text typed into an agent begins a turn, so the list goes with the next text there is for the
crewmate: a message, the Owner's answer on a card, a Continue, a wake-up of Crew's (`src/backend/directionDelivery.ts`,
`carry` in `keptTexts.ts`). An idle crewmate is not woken, and a paused one has it when it goes on. The text that pauses it
has no list. A turn the Owner begins by typing in the crewmate's terminal has no text of Crew's: the answer to its next
`pomade-crew-task` call carries the list then. A list too long for the text is written to `directions.md` in the task's
folder, and the text names it.

**A direction that ended is named once.** A conversation that goes on still has the older lists in it. So when a line it was
told is taken away, reworded or meant for another place, the list that follows has above it, once, the line's old words and
what became of them (`src/directions/ended.ts`, and patch `H93` for the sessions of Crew's own, in the same words). A Group Leader
is told the same way; a conversation that begins is told of none.

What each crewmate was given last is in the app's machine-local state, `directions-told.json`, and counts once Pomade has
typed the text. A list that cannot be read holds up no text and no start.

## The API

Types in `src/directions/api.ts`; the handlers in `src/backend/directionService.ts`. All answer Crew alone.

| Method | Does |
|---|---|
| `directions.list` | both lists as one, new lines first, with each line's reach, who suggested it and why, and the count of new ones |
| `directions.keep` | the Owner approves a new line |
| `directions.dismiss` | the Owner turns a new line down |
| `directions.delete` | the Owner deletes any line |
| `directions.edit` | the Owner's words for a line, in its place in the file and for whom it was |
| `directions.move` | the Owner puts a line for the whole group into the list for every group, or one from there into the group's |
| `directions.change` | the Group Leader's add, replace and remove |
| `directions.read` | the Group Leader's `list` |

**An edit and a move** (`src/backend/directionEdits.ts`) approve the line on the record, as Keep does; a merge under it is judged
by the new words. The agents hear of them as of any change. A line for one project or the Group Leader only does not move: in the other
list it would lose that limit. The line is named by its id, so one that was changed meanwhile is not found, and nothing is
written. The answer then has the line as it is now: what the record says it was replaced with, or, after a change by hand,
the one line the Owner had not seen (`seen`) when no other of theirs is gone.

The Owner reviews the lines in the Directions popup ([Group Leader's screen](group-leader-screen.md)).

The event `directions.changed` says that a list may have changed, by Crew or by hand.

## Tests

- Unit: the form of a line and a list a person wrote (`src/directions/document.test.ts`); sources, the review, a renamed
  project, an edit and a move, and what a crewmate is given and when (`src/backend/directions.test.ts`); the ratings a line names
  (`src/directions/ratings.test.ts`); every refusal of a merge under a line (`src/backend/directionMerges.test.ts`).
- `e2e/directions-popup.spec.ts`: the Owner's review, edits and moves on the [Group Leader's screen](group-leader-screen.md).
- `e2e/merge-by-direction.spec.ts`: a docs change merged under an approved line and on the result card, refused under a
  new one and under one approved in the file alone; a rating left out.
- `e2e/directions.spec.ts`: from the Group Leader's command to the brief, a dismissal, and the next text.

## Known limits

- The record is a file in the workspace too. It keeps a line written into a list from counting as the Owner's word, not an
  agent that forges the record itself.
- A line taken out by hand and later written again in the same words has the approval it had.
- The popup has no Keep on a line written by hand with no `new`. The Owner approves it by an edit or a move there, or by
  saying it to the Group Leader, which saves it with `--from`.
- A line that names ratings in a language other than English is refused when it is Russian, and in others may be taken to name none.
- Nothing in code checks that a crewmate's ratings are true, and red checks of the project's own stop a merge only through
  GitHub.
- A line taken out by hand in the file is not remembered, so the Group Leader may suggest it again.
- On a turn the Owner typed, a crewmate that makes no call on its task has the list only with the next text.
- The list is not given again after an agent folds its own conversation up or clears it.
- Two Macs that change one list before a sync leave what the sync makes of the file.
