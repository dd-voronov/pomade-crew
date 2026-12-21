---
doc: docs/modules/cards.md
audience: engineers, product
holds: cards — how one is created and found, the backend's API, the command, where everything is kept, and the known limits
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
kit's `createCard` with what Crew knows, and then without a pause writes the file, keeps the writer's tab and
session, and makes the index entry. A refused call writes nothing and gives the kit's words.

- **The writer** is a session with no task of Crew's. Its card ids are `card-<scope>-<id>`, the scope eight
  characters made from the session's id, so a session resumed in another tab still revises its own cards.
  While Pomade knows no session, the tab stands for it, and the card's `session` is `tab:<tab id>`.
- **The owner** is the project the caller's tab is in now, as Pomade says; for a terminal that is no agent's
  tab, the project the terminal was opened in. A revision keeps its card's owner.
- **The line under the title** is the agent tab's title.
- **A merge or discard card** needs a task to act on; for such a card the writer's scope stands as the task id.
- **A message of the captain's** in the card's thread that no line answers makes the next revision answer it.

## Where things are kept

| What | Where | |
|---|---|---|
| card files and threads | `<workspace>/Apps/pomade-crew/cards/<owner>/` | the truth; travels with the workspace |
| the writer's tab and session | `<app state>/card-agents/<owner>/<card-id>.json`: `{ tabId, sessionId \| null }` | this Mac's own, since a tab is; the card file names the session too |
| the index | `<app state>/card-index.sqlite` | made anew from the files at every start |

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
| `cards.emit` | `{ caller: { tabId, projectId }, params, bodyFile? }` — `params` as `emit_card` takes them, `bodyFile` the text of `body_file` | `{ status: "shown", cardId, title, revision }`, `{ status: "refused", refusal }` or `{ status: "invalid", message }` |
| `cards.list` | `{ projectId? \| caller?, state?, limit? }` — neither project nor caller: every project | `{ count, cards: CardRow[] }`, open ones first, then the newest |
| `cards.search` | the same with `words` | the same, best match first; every word must match, a word's beginning counts |
| `cards.read` | `{ cardId, projectId? \| caller? }` | `{ status: "ok", saved, thread, agent }`, `newer` or `broken` with its `reason`, or `missing` |

A `CardRow` of a file that cannot be read has `status` `newer` or `broken` and a `reason` instead of the
card's attributes, and is in the list whatever `state` is asked for.

**Event** `cards.changed`: `{ cards: [{ cardId, owner }] }`, when a card or its thread changed, whoever changed
it. A frame subscribes to `pomade-crew:cards.changed` and reads its list again when an `owner` is its project.
Changes made while Pomade is closed are not told: a frame reads when it connects.

## The command

`pomade-crew-card` runs in a Pomade terminal, which gives it `POMADE_TAB_ID` and `POMADE_PROJECT_ID`.

| Verb | Flags |
|---|---|
| `emit` | made from the parameters of `emit_card`: `--title`, `--body` or `--body-file`, `--id`, `--actions-json <json>` (or `@file`), `--risk <json>`, `--required-actions-json <json>`, …; `--input` takes the whole call as JSON. `emit --help` lists them |
| `show <card-id>` | — |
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

## Known limits

- **Parameters not offered**, since Crew would take them and do nothing: `files`, `reads`, `sql`,
  `presentation`, `since_seen`, `parts`, `validation_request`, `allows`, `standing`, `contribution_reason`,
  `operation_id` (`NOT_OFFERED` in `src/cards/cardCall.ts`).
- **Pictures:** Crew keeps no copies, so a body whose `<img>` names a file or an address is refused; a `data:`
  picture or svg in the body works.
- A card emitted before Pomade knows the session is under the tab's scope; once the session is known, its
  agent cannot revise that card.
- Help and some refusals name tools and commands Crew does not have yet.

Tickets: E-002.
