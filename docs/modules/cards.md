---
doc: docs/modules/cards.md
audience: engineers, product
holds: cards — how one is created and found, its pictures, its notice, how it is answered and how the answer reaches the agent, the backend's API, the command, how the side panel and the tab show it, where everything is kept, and the known limits
kind: reference
---

# Cards

A card is a question or a note an agent puts in front of the Owner. An agent in a Pomade terminal creates
one with `pomade-crew-card`; the card becomes a file in the workspace, and Crew's backend keeps an index of
the files to list and search. What a card is, its checks and its file format are `pomade-kit`'s (its README,
"Cards").

```
agent → pomade-crew-card → Pomade's broker → backend → card file → index → cards.changed
```

## Creating a card

`emitCard` (`src/backend/emitCard.ts`) is the one way in. It finds the card the call's `id` names, runs the
kit's `createCard` with what Crew knows, and then without a pause copies the body's pictures, writes the file,
keeps the writer's tab and session, and makes the index entry. A refused call writes nothing and gives the
kit's words.

- **The writer** is a session with no task of Crew's. Its card ids are `card-<scope>-<id>`, the scope eight
  characters made from the session's id, so a session resumed in another tab still revises its own cards.
  While Pomade knows no session, the tab stands for it, and the card's `session` is `tab:<tab id>`.
- **The owner** is the project the caller's tab is in now, as Pomade says; for a terminal that is no agent's
  tab, the project the terminal was opened in. A revision keeps its card's owner.
- **The line under the title** is the agent tab's title.
- **A merge or discard card** needs a task to act on; for such a card the writer's scope stands as the task id.
- **A message of the captain's** in the card's thread that no line answers makes the next revision answer it.

## Pictures

A body names a picture by its file: `<img src="shots/after.png" alt="The new timer">`. `pictureBody`
(`src/backend/bodyPictures.ts`) checks and reads each one when the card is created, and rewrites that tag's
`src`, `width` and `height`; every other byte of the body stays.

- **The path** starts from the folder the command runs in, or is absolute. The agent may name any file.
- **The checks:** a PNG, JPEG or WebP by its own bytes, at most 8 MB, 64 MB a card, with alt text. The first
  that fails refuses the card, in Infinitary's words (`src/process/ported/core/pi/cardImages.ts`).
- **The copy** is `<card-id>/<32 hex of its bytes>.<png|jpg|webp>` beside the card file, and the body names it
  `crew-picture:<that file name>`. The scheme makes it no path, so an agent can send back the body it read with
  `show`. Copies are never deleted: an earlier version in the thread may show them.
- **An address** (`data:`, `https:`) is left as written, as Infinitary does; a frame draws only `data:`.
- **A recording, a sound clip or a data file** named by the body (`data-inf-demo`, `data-inf-sound`, a JSON
  `<script src>`) refuses the card, since Crew keeps no copy of one.

To draw a card, a UI replaces each `src` of `cards.read`'s `pictures` by the bytes `cards.picture` gives. The
`path` of each is what `pictures.show` and `tabs.openFile` take.

## Notices

Every open card has a notice in Pomade (`src/backend/cardNotices.ts`): the card's id is its key, "<agent's tab
title>: <card title>" its title, and a click opens the route `card/<card-id>` (`src/cards/cardRoute.ts`) in the
card's project. A card that is no longer open takes its notice back; with Pomade closed the withdrawal waits in
Pomade's queue. A card whose file turned unreadable keeps its notice.

Pomade keeps notices for one run. On `pomade.ready` of a new run the open cards are posted again; on a reconnect
to the same run, or after the backend alone restarted, only what became open meanwhile.

## Answering a card

```
the Owner's answer → cards.answer → card file → the text, kept for the agent → index → cards.changed
```

`cards.answer` (`src/backend/cardService.ts`) finds the card as `cards.read` does and gives the kit's
`answerCardFile` the button, the words, the answers to the body's questions, the revision the Owner saw and the
time.

- **The button** is one of the card's own, the app's Decline on a decision with no way to say no of its own, or a
  note's `note-done` (`src/cards/answerButtons.ts` has the last two for a UI).
- **Refused,** with a reason for a person and nothing written: an answer to another revision than the card is at,
  to a card that is not open, with a button the card does not have, or to a file that cannot be read.
- **The text for the agent** is `answerText` (`src/cards/answerText.ts`): one line saying that it is the captain's
  answer, to which card and which revision, then Infinitary's words. What does not fit Pomade's limit is left
  out, and the text then names `pomade-crew-card show`, which prints the answer whole, in the same words.
- **The file is written first, then the text is handed over.** Should the backend stop between the two, the card is
  answered and its agent is not told; `show` still gives the answer. The other order could have an agent act on an
  answer the card does not hold.
- **A text that cannot be handed over** leaves the card answered; the backend's log says why, and `delivery` stays as
  it was.

## The answer's way to the agent

`deliverAnswer(place, text)` (`src/backend/answerDelivery.ts`) is the one way in. It writes the text to disk, returns,
and sends it with `agentTabs.sendText`. It throws for a text Pomade can never send: a blank one, one of more than
16384 characters, one that starts with "/" (`answerTextProblem`).

- **To which tab:** the one the card's session is in now, wherever it was resumed. While no session is known, the
  tab that wrote the card, and the call then names no session.
- **Until it is sent** it is tried again when that agent's tab changes, when Pomade is ready, and 10 seconds after
  the last try. Several texts for one card go in order.
- **`cards.read`'s `delivery`** is `{ status: "delivered", at }`, `{ status: "waiting", why, reason }`, or `null`
  when there was nothing to send. `cards.changed` tells when it changes. The `reason` is a sentence for the Owner
  (`src/cards/deliveryWords.ts`):

| `why` | |
|---|---|
| `sending` | not tried yet |
| `no-pomade`, `not-ready` | Pomade is away, or still restores its tabs |
| `no-agent` | neither this Mac nor the card's file names a writer |
| `closed` | the session, or the tab, is not open |
| `exited`, `needs-you`, `other-session`, `draft` | Pomade's refusals: no agent runs there, it waits at a prompt, the tab is on another session, the Owner's unsent text is in the input box |
| `failed` | another refusal; the backend's log has it |

## Open agent

`cards.openAgent` (`src/backend/openAgent.ts`) focuses the tab the agent is in, found as for an answer. With no such
tab it resumes the session in a new one, in the folder the agent ran in. `cards.read`'s `openAgent` says beforehand
whether that can be done: `{ possible: true }` or `{ possible: false, reason }`. It cannot when the tab is closed
and no session is known, when the card was written on another Mac and its session is in no tab, and when the agent
ran outside the workspace.

## Where things are kept

| What | Where | |
|---|---|---|
| card files and threads, kept pictures | `<workspace>/Apps/pomade-crew/cards/<owner>/` | the truth; travels with the workspace |
| the writer's tab and session | `<app state>/card-agents/<owner>/<card-id>.json`: `{ tabId, sessionId, agentId, cwd }`, the last three `null` when unknown | this Mac's own, since a tab is; the card file names the session too |
| the index | `<app state>/card-index.sqlite` | made anew from the files at every start |
| answers | `<app state>/answers/<owner>/<card-id>.json`: `{ waiting: [text, …], deliveredAt \| null }` | read at a start; what waits is sent then |
| what Pomade was told | `<app state>/notices.json`: `{ startId, posted: { <card-id>: revision } }` | for one run of Pomade |

`<app state>` is Pomade's folder for the app (`POMADE_APP_STATE`).

**One writer.** Nothing locks a card file, so only the backend writes them: `src/backend/cardFiles.ts` is the
one module that imports `pomade-kit/cards/node`, and lint refuses the import elsewhere, and any import of the
backend's modules from the command, the UI or `src/cards/`.

**The index** (`src/backend/cardIndex.ts`) has two tables. `cards` holds a row a file, by its `path`: `status`
(`ok`, `newer`, `broken`) with the `reason`, a `digest` of the text, `card_id`, `owner_kind`, `owner_id`, and
the kit's `cardIndexEntry` attributes as columns. `card_text` is full-text (FTS5) over `title` and the words of
`body`. A file in a newer format, a broken one and one with a name no card has are rows; `*.tmp` files are not.
`watchCards.ts` follows the folder, so a file changed by a sync or an editor is indexed within a moment.

## The API

Types in `src/cards/api.ts`; the handlers in `src/backend/cardService.ts`.

| Method | Parameters | Answer |
|---|---|---|
| `cards.emit` | `{ caller: { tabId, projectId }, params, bodyFile?, cwd? }` — `params` as `emit_card` takes them, `bodyFile` the text of `body_file`, `cwd` the folder a picture's path starts from | `{ status: "shown", cardId, title, revision }`, `{ status: "refused", refusal }` or `{ status: "invalid", message }` |
| `cards.list` | `{ projectId? \| caller?, state?, limit? }` — neither project nor caller: every project | `{ count, cards: CardRow[] }`, open ones first, then the newest |
| `cards.search` | the same with `words` | the same, best match first; every word must match, a word's beginning counts |
| `cards.read` | `{ cardId, projectId? \| caller? }` | `{ status: "ok", saved, thread, agent, pictures, delivery, openAgent }`, `newer` or `broken` with its `reason`, or `missing`. `pictures` is `{ src, path, alt, width, height }[]` in the body's order, `path` relative to the workspace |
| `cards.answer` | `{ cardId, revision, button, words?, answers?, projectId? \| caller? }` — `revision` the one the Owner saw, `answers` as the card file holds them | `{ status: "answered", saved }`, `{ status: "refused", reason }` or `{ status: "missing" }` |
| `cards.picture` | `{ cardId, src, projectId? \| caller? }` — `src` as in `pictures` | `{ status: "ok", type, base64 }` or `{ status: "missing" }` |
| `cards.openAgent` | `{ cardId, projectId? \| caller? }` | `{ status: "opened", tabId }` or `{ status: "unavailable", reason }` |

A `CardRow` of a file that cannot be read has `status` `newer` or `broken` and a `reason` instead of the
card's attributes, and is in the list whatever `state` is asked for.

**Event** `cards.changed`: `{ cards: [{ cardId, owner }] }`, when a card or its thread changed, whoever changed
it, or its answer's delivery did. A frame subscribes to `pomade-crew:cards.changed` and reads its list again when an `owner` is its project.
Changes made while Pomade is closed are not told: a frame reads when it connects.

## The command

`pomade-crew-card` runs in a Pomade terminal, which gives it `POMADE_TAB_ID` and `POMADE_PROJECT_ID`.

| Verb | Flags |
|---|---|
| `emit` | made from the parameters of `emit_card`: `--title`, `--body` or `--body-file`, `--id`, `--actions-json <json>` (or `@file`), `--risk <json>`, `--required-actions-json <json>`, …; `--input` takes the whole call as JSON. `emit --help` lists them |
| `show <card-id>` | — ; an answered card has `answer: { text, revision, at }`, the text in the words its agent is sent |
| `list` | `--state open\|answered\|withdrawn`, `--all` (every project), `--limit <n>` (30) |
| `search <words>` | the same |

With no verb it lists the project's open cards. Answers are in TOON, as Infinitary's commands answer:

| Answer | Exit |
|---|---|
| `result: "Card shown: <title> (<id>)"` | 0 |
| `error: …`, `code: REFUSED` — the card was refused | 1 |
| `error: …`, `code: NOT_FOUND` — `show` of a card there is not | 1 |
| `error: …`, `code: NO_CHANNEL` — not a Pomade terminal, Pomade closed, or the backend not answering | 1 |
| `error: …`, `code: VALIDATION_ERROR`, `help[n]: …` with the flags — a malformed call | 2 |

`emit`'s flags, help and refusals are Infinitary's code, ported (`src/process/ported/core/axi/`). The command
reads `--body-file` and `@file` itself, with the agent's own rights. The kit's words call the command
`crew-card-axi emit`; `namingTheCommand` (`src/cards/cardCall.ts`) gives them the name that runs.

## On the screen

The strip icon (`action: "both"`) has a side panel, loaded with Pomade (`startOnLaunch`), and a tab.

| Part | Where | |
|---|---|---|
| the panel "Waiting on you" | `src/ui/panel/Panel.tsx` | the active project's cards: open ones, files that cannot be read, a folded "Answered". It sets the icon's badge to its count |
| a card in the tab | `src/ui/tab/CardPage.tsx` | reads the card its route `card/<id>` names; every card of a project opens in one tab |
| the settings | `src/ui/settings/SettingsPage.tsx` | the route `settings`: the card's width |
| the list and the card | `src/ui/cards/CardList.tsx`, `CardView.tsx` | take data and callbacks as props, and know no panel, tab or route |

- **Fresh data.** Panel and tab read again at `cards.changed`. While the backend is not up they ask each
  second, and say so after five.
- **One tab.** Crew's frames tell each other over a `BroadcastChannel` which card is open (`core/openTabs.ts`):
  its row is lit, and the icon's own empty tab brings the card's tab forward and closes itself.
- **State in Pomade:** `cardWidth` (560 or 800, for every project) and `seen.<project id>` (the revision
  of each card last on the screen; a later revision is unread again).
- **Answering.** `CardView` reads the body's answers at the press and gives `onAnswer` the button, the words and
  the answers; `CardPage` sends them with the revision on the screen. While the call runs no button takes a press.
  A refusal gives its `reason` as a line under the head, and the card is read again.
- **Drafts.** What was picked and written and not sent is kept in the tab's memory, by project and card.
- **Open agent** follows `cards.read`'s `openAgent`: off, with the reason as its hint, when it is not possible.
- **Pictures.** `CardPage` reads each picture with `cards.picture`. A click gives `host.pictures.show` the paths of
  all the card's pictures; the menu of a right-click gives `host.tabs.openFile` the one.
- **What has no callback is off:** `onViewFile` has none, since a card file holds no path of an attached file, and
  neither has `onOpenLink`.

### The body's frame

A body is an agent's markup, shown in a sandboxed frame of no origin (`src/ui/cards/body/`, after
Infinitary's, whose notice is beside it). Its policy loads nothing but `data:` pictures and runs one script,
Crew's bridge, by its hash; the bridge reports the body's height, clicks on links and pictures, and the answers.
The page around it allows no framed address, so a body cannot send its frame to one. An author's own scripts
do not run, and a line under the body says so. `pictures` gives the body pictures by file name, as `data:`
addresses. After a change to the bridge's text, `bridge.test.ts` gives the new `BRIDGE_HASH`.

### The body's questions

The bridge (`bridge.ts`, with `questions.ts`) reads plain radios, checkboxes, selects and text fields, by
Infinitary's rules:

- **Sent at a press only.** `CardBody`'s handle asks the frame with `read`; the reply is `answers` and the number of
  required questions `unanswered`.
- **Required** (`required`): holds the card's `default: true` button and no other. A press on the held button sends
  `showUnanswered`, which marks the questions and brings the first into view.
- **`data-inf-recommended`** picks nothing. On a required question it is tagged "Recommended". On another it is tagged
  "Default" and, left alone, is sent with `skipped: true`; the first tick in such a set of checkboxes ticks its
  defaults too.
- **`data-inf-current`** is tagged "As built". **`data-inf-write-in`** opens a field of 500 characters, sent as
  `written`.
- **Filling in.** `fill` puts a draft, or a card's saved answers, back into the controls; an answered card's are locked.

## Known limits

- **A link in a body does nothing,** and an attached file cannot be viewed.
- **A draft is lost** when the tab closes or reloads.
- **Not in the body, of what Infinitary has:** keys that move between questions, charts of tradeoffs, `inf.stage` and
  `data-inf-check-all`.
- The list reads each card for its writer's name, which a `CardRow` does not carry.

- **Parameters not offered**, since Crew would take them and do nothing: `files`, `reads`, `sql`,
  `presentation`, `since_seen`, `parts`, `validation_request`, `allows`, `standing`, `contribution_reason`,
  `operation_id` (`NOT_OFFERED` in `src/cards/cardCall.ts`).
- **Pictures by address:** an `<img>` that names `https:` or `file:` is taken and shows nothing. So does a font file
  a style sheet names: the text falls back to another typeface.
- **An answer can arrive twice** when the connection to Pomade ends while it is being sent: Crew cannot know whether
  it was typed, and sends it again.
- **An answer whose agent is not told:** when the backend stops between writing the card file and keeping the text,
  or the text cannot be kept, nothing sends it later. An answer written into the file by anything but `cards.answer`
  is not sent either.
- The same card id in two projects' folders has one notice.
- A card emitted before Pomade knows the session is under the tab's scope; once the session is known, its
  agent cannot revise that card.
- Help and some refusals name tools and commands Crew does not have yet.

Tickets: E-002.
