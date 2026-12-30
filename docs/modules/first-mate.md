---
doc: docs/modules/first-mate.md
audience: engineers, product
holds: the workspace's First Mate — what it is and when it is there, where its code lives, a request and a conversation from the first word to the end, its screen, its settings and files, tests and known limits
kind: reference
---

# The workspace's First Mate

One above all groups. It takes the Owner's words to the [Group Leader](group-leader.md) they belong to, talks an idea over with them, and shows how all groups
stand. It does no work and holds no task. How it works inside, with each rule and its reason, is in [the
architecture](../ARCHITECTURE.md#the-workspaces-first-mate); what the Owner can do with it, in [the user guide](../user-guide/first-mate.md).

**When it is there.** It is made only with [Crew's own sessions](../ARCHITECTURE.md#the-setting). Its switch, `firstMate` in `Apps/pomade-crew/settings.json`,
is off at first. Off, it runs no model, and no Group Leader has a tool or a text of it, but for one with a request that is still open; how the groups stand
and all that is kept can still be read, and a request can be called back.

**Names.** First Mate is this one alone. The leader of a group is the Group Leader on every screen, and "the first mate" in agents' own texts ([the Group
Leader's name](../ARCHITECTURE.md#the-group-leaders-name)).

## Where it lives

| Part | Where |
|---|---|
| the API's types and names, `firstMate.*`, and the event `firstMate.changed` | `src/firstMate/api.ts`; handlers in `src/backend/firstMate/methods.ts` |
| the whole, joined with the groups' engines | `mate.ts` |
| how the groups stand, and the last look | `overview.ts`, `looked.ts` |
| the record of messages, requests and conversations | `record.ts`; the lists the screen reads in `lines.ts` |
| sorting: which words are a request, and for which group | `segments.ts`, `router.ts`, `routerTexts.ts` |
| replies, drafts and changes of its documents | `talks.ts`, `answer.ts`, `answerTexts.ts`, `documents.ts` |
| the order of the work, with what waits and is tried again | `desk.ts`, `lane.ts` |
| the way to a group and what became of it there | `handing.ts`, `delivery.ts`, `following.ts` |
| calling back, sending elsewhere, switching | `undoing.ts`, `left.ts` |
| a run of the model, what it is told, what it may open | `runs.ts`, `knows.ts`, `readingLock.ts` |
| files that go along, their folder as the screen shows it, and numbers that are mentioned | `files.ts`, `folder.ts`, `mentions.ts` |
| the row under Workspace, and notices while it is hidden | `row.ts` |
| the one card about an update of Crew, and what each version brought | `updates.ts`; `src/firstMate/whatsNew.ts` over `app/whats-new.json` |
| the settings | `settings.ts` |
| the screen | `src/ui/firstMate/` (below) |

Files without a folder are in `src/backend/firstMate/`.

## A request

`R-12`. It is the Owner's words for one group, and goes there word for word; one message can make several. Its record has each stay with a group, a leg.

| On the screen | What it means |
|---|---|
| on its way | the group's engine does not have it yet; the line says why when it waits |
| in work | the Group Leader has it |
| needs you | the leader, or work under the request, has a card for the Owner |
| done | the leader's turn and all its tasks are over |
| called back | the Owner took it back |
| asks you | which group it is for is the Owner's to say, or a file of it is gone |

- A model only fills in a form, and code acts on it: no word of the model reaches a group. In doubt the Owner is asked.
- A Group Leader sends one back with `send_back_request`; after two groups the Owner is asked.
- With a file gone before its group had it, nothing goes. The Owner adds it again, or sends the request without it.
- A call back closes only what this request alone began, after one question. What stays says why.

## A conversation

`C-5`. It stays with the First Mate, and each reply is a run of its own that may read files of the workspace: none of the groups' projects, `Agents/`, Crew's
data or `.env*`. What is asked about one group is a request, not talk.

A draft is the only way from a conversation with more than one message to a request. It goes out by the Owner's press alone, as they left it. Its group's
leader gets the conversation beside it, marked as information.

## Its screen

The manifest's screen `workspace`, one frame for the workspace, opened by Crew's row "First Mate" under Workspace (`workspaceRow`). It reads `firstMate.read`
again at each `firstMate.changed`. `FirstMateScreen.tsx` puts it together.

| Part | Where |
|---|---|
| the field, with files and `@` | `Field.tsx`, `useSends.ts` |
| over the field: where the words went, and what it asks | `Receipts.tsx` |
| the middle: an opened request or conversation with its draft, and what was said earlier | `Opened.tsx`, `Middle.tsx` |
| the cards that wait, around the First Mate | `Circle.tsx`, `places.ts` |
| the panels Groups, Requests and Conversations | `Side.tsx` |
| the popups of the documents and the settings | `Popups.tsx` |
| the popup of the files the Owner sent | `Files.tsx` |
| the card about an update over the field, and its whole list in the middle | `Update.tsx` |
| the way to a group's screen | `Trip.tsx`; there `src/ui/mate/arrival.ts`, `Arrived.tsx` |
| what the screen says of what it reads | `standing.ts`, `useFirstMate.ts` |
| the question before begun work is closed | `useStopsWork.ts` |

- **No card is answered here.** A press on one opens it on the [Group Leader's screen](group-leader-screen.md).
- **The number** on the row is the groups with an open card and the First Mate's own questions, and none of these while it is off. The card about an
  update of Crew counts one, on and off.
- **An unsent draft and a document that is being changed** live as long as the frame; which panels are open is kept.

## Its files

| File | What |
|---|---|
| `Apps/pomade-crew/first-mate/WORKSPACE.md`, `CAPTAIN.md` | its two documents; Crew makes neither by itself |
| `Apps/pomade-crew/first-mate/groups.json` | the Owner's sentences about groups and projects, by which it chooses |
| `Apps/pomade-crew/first-mate/files/` | the copies of the files the Owner sent, under their own names, and whatever else is put there |
| `Apps/pomade-crew/engine/.first-mate/.pomade/requests.json` | the record, on this Mac alone; it lists the copies this Mac made |

Crew takes a copy away with the last request or conversation that names it, and only while it is byte for byte what Crew wrote. All else in the folder is the
Owner's to delete, also what another Mac's Crew put there.

## Tests

| Where | Covers |
|---|---|
| `src/backend/firstMate/*.test.ts` | the record over a stop at each step, the sorting, the way to a group and back, calling back, replies and documents, files, what a run may read, the number and the notices, when an update is told of |
| `src/ui/firstMate/*.test.ts` | the places of the cards, and what the screen says |
| `e2e/first-mate-screen.spec.ts` | the screen over a scripted backend: receipts, questions, a call back, a draft, the panels, the documents, the card about an update, switched off |
| `engine/src/crewHost/tellsOfUpdates.test.ts` | the groups' engines tell of no update, and take down the cards they wrote about one |
| `e2e/arrival.spec.ts` | the group's screen with the card one came for, or without it |
| `npm run engine:roundtrip -- passed-on` | over real engines: a request sent back and passed to the next group, one called back, one sent elsewhere, one with files |

By hand, on the Mac's own Claude login: `scripts/first-mate/measure.ts` sorts sample messages, `ask.ts` asks questions in a made-up workspace. Each costs runs
of the model.

## Known limits

- The sentences about groups and projects have no place on a screen: `groups.json` or `firstMate.setAbout` changes them. A group without one has the words of
  its `GROUP.md`.
- A copy of a group's project that git does not know of can be read in a conversation.
- Outside macOS nothing can hold a run to what it may read, so there are no replies.
- The record does not go to another Mac, but file sync may take the copies there. That Mac shows them without a request, and only the one that made them
  takes them away.
- The notes of an update can be read until its card is closed, and nowhere on a screen after that.
- A folder or a link inside the folder of the files is not shown.
