---
doc: docs/modules/directions.md
audience: engineers, product
holds: standing directions — the two lists and the form of a line, who may change them and on whose word, the Owner's review, what a crewmate is given and when, the API, tests and known limits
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
- `new` is one nobody has approved. It works at once, as guidance and never as a permission.

Crew changes the lines of one item and leaves every other character as it is. It reads the file and writes it in one
step, so what was saved by hand before is in it. A line's id, `d-` and eight characters, is made of its list, reach and
words: one that was changed by hand is another line, and an act on the old one finds it gone.

**Crew's own record** is in `Apps/pomade-crew/directions/`, a JSON line a change (`src/backend/directionLists.ts`): where
the Owner's words for a line were heard, and the lines they dismissed, deleted or had removed.

## The first mate's command

`pomade-crew direction add | replace | remove | list`. `add` names the scope: `everywhere`, `group`, `captain` (first mate
only) or a project of the group.

- **`--from`** names where the Owner said or chose it. Code checks it (`src/backend/directionSources.ts`): a card of this
  group that they answered or wrote under. A press on Merge, or on a note's button with no words, says nothing about a
  direction. The line is then approved. A source that fails is refused and nothing is saved.
- **With no `--from`** the line is new, and `--why` is needed. `--suggested-by` names the task whose crewmate had the idea.
- **An approved line** is replaced or removed only with a source. So is a line that is to reach every group from now on.
- **A line the Owner turned down** is refused when its words come again, whatever their case and marks, unless a source
  shows that they ask for it now. `list` has these lines at its end.

Whether the Owner's words say what the line says is the first mate's to judge.

`src/backend/directionCallers.ts` is the one place that says who may call: an agent in a project of the group that is no
crewmate. A crewmate hands its idea back in its report, and `pomade-crew-task` has no such verb. The Owner's messages to a
first mate are asked of `OwnersMessages`; Crew has none yet, so `message:<id>` is refused.

## What a crewmate is given

Every line for all groups, its group and its project, whole, in Infinitary's words (`renderDirections`), and never another
project's or a first mate only line. The list is in its brief, when there are any lines, and it gets the whole list again

- at its next turn after a change, however many changes there were, and
- when its session was opened again.

**A change sends nothing.** A text typed into an agent begins a turn, so the list goes with the next text there is for the
crewmate: a message, the Owner's answer on a card, a Continue, a wake-up of Crew's (`src/backend/directionDelivery.ts`,
`carry` in `keptTexts.ts`). An idle crewmate is not woken, and a paused one has it when it goes on. The text that pauses it
has no list. A turn the Owner begins by typing in the crewmate's terminal has no text of Crew's: the answer to its next
`pomade-crew-task` call carries the list then. A list too long for the text is written to `directions.md` in the task's
folder, and the text names it.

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
| `directions.change` | the first mate's add, replace and remove |
| `directions.read` | the first mate's `list` |

The Owner reviews the lines in the Directions popup ([first-mate-screen](first-mate-screen.md)).

The event `directions.changed` says that a list may have changed, by Crew or by hand.

## Tests

- Unit: the form of a line and a list a person wrote (`src/directions/document.test.ts`); sources, the review, a renamed
  project, and what a crewmate is given and when (`src/backend/directions.test.ts`).
- `e2e/directions-popup.spec.ts`: the Owner's review on the [first mate's screen](first-mate-screen.md).
- `e2e/directions.spec.ts`: from the first mate's command to the brief, a dismissal, and the next text.

## Known limits

- A line taken out by hand in the file is not remembered, so the first mate may suggest it again.
- On a turn the Owner typed, a crewmate that makes no call on its task has the list only with the next text.
- The list is not given again after an agent folds its own conversation up or clears it.
- Two Macs that change one list before a sync leave what the sync makes of the file.
