---
name: pomade-crew-cards
description: Show the user a card in Pomade's Crew app with `pomade-crew-card` — a question with buttons to press, a plan or a merge to approve, or a note with a result to read — and read, list and search the cards there are. Use when the user asks for a card, when work cannot go on without their choice, or when a finished result needs their eyes; not for progress. Works in a Pomade terminal.
---

# Crew cards

A card is one thing the user reads or decides in Crew, a Pomade app: a title, an HTML body and, on a
decision, two or three buttons. You make it with the command `pomade-crew-card`, in a terminal of
Pomade with Pomade open.

**Never write, edit or delete a card file by hand.** The command checks the card, writes it and says
what is wrong with it; a file written by hand skips all three.

## When to write one

- **A decision** — work cannot go on without the user's choice, consent or approval.
- **A note** — the user needs a fact or a result they would otherwise miss.
- **No card** for progress, for a wait, for what you can find out or decide yourself, or for a
  question the user already answered.

## Steps

1. Write the body, an HTML fragment, to a file in a temporary folder outside the repository.
2. Run `pomade-crew-card emit`. `Card shown: <title> (<id>)` means the card is up; keep the id.
   `code: REFUSED` means nothing was shown: do what the message says and run it again.
   `code: VALIDATION_ERROR` means the call itself is wrong; the answer lists the flags.
3. After a decision, finish what does not depend on it and end your turn. **The answer arrives in this
   session as the captain's message**, naming the card, the button and their words. There is nothing
   to wait on: do not poll, sleep or ask again.

## The command

| Command | What it does |
|---|---|
| `pomade-crew-card emit --title "<title>" --body-file <file>` | shows a note; with `--actions-json`, a decision |
| `pomade-crew-card emit --id <id> …` | with the id of your own open card: replaces it with the new version |
| `pomade-crew-card show <id>` | one card: its state, the answer, its body and its thread |
| `pomade-crew-card list` | this project's cards; `--state open`, `answered` or `withdrawn`; `--all` for every project |
| `pomade-crew-card search <words>` | the cards whose title or body has the words; the flags of `list` |

Give `--actions-json` the JSON itself or `@<file>`. Before asking something, `search` for it: the user
may have answered it already. `pomade-crew-card emit --help --full` prints every flag in full. The ones
you need most, in the rules' own words:

{{flags}}

## Example: a decision with a question

`oven.html`:

```html
<p>The steam oven fits the shop and bakes the most loaves.</p>
<fieldset>
  <legend>Which oven do we order?</legend>
  <label><input type="radio" name="oven" value="steam" required data-inf-recommended> Steam oven: 40 loaves an hour, costs 900 more</label>
  <label><input type="radio" name="oven" value="deck" required> Deck oven: 25 loaves an hour, costs less</label>
  <label><input type="radio" name="oven" value="other" required data-inf-write-in> Something else</label>
</fieldset>
<details>
  <summary>How I compared them</summary>
  <p>I read both data sheets and measured the wall.</p>
</details>
```

`actions.json`:

```json
[
  { "id": "order", "label": "Order this oven", "default": true },
  { "id": "wait", "label": "Not now", "declines": true }
]
```

```sh
pomade-crew-card emit --id oven-choice --title "Pick the oven for the bakery" --asking \
  --body-file oven.html --actions-json @actions.json
```

A note is the same call without `--asking` and `--actions-json`.

## Reading the rules below

The rules are written for a crewmate, an agent that Crew runs itself. Follow them, reading them so:

- **The captain** is the user. **The host** and **the app** are Crew.
- **The first mate, tasks, reports, runbooks, `crew-…-axi` commands and other tools** the rules name do
  not exist here; `pomade-crew-card` has only the four commands above. What a rule tells you to report
  or hand to the first mate, say to the user in this session.
- **Close and reply:** a card is not closed by a command. When yours is out of date, emit it again
  under its id with what holds now. To answer the user's words on a card, do the same with `--reply`.
- **Effects:** Crew merges and discards nothing. On Merge or Discard the choice comes to you like any
  other: carry it out yourself, exactly as pressed.
- **A new card shows at once,** not at your turn's end.
- **Pictures:** name the file, `<img src="<path>" alt="…">`, and Crew keeps a copy with the card. The path
  is absolute, or relative to the folder you run the command in. The file is a PNG, JPEG or WebP of at
  most 8 MB, and `alt` says what it shows; else the card is refused. Do not name a picture by its web
  address: it is not shown. A drawing can be inline `<svg>`. Recordings, sound clips and data files are
  refused.

## The rules: how to call `emit`

{{mechanics}}

## The rules: how to write a card

{{authoring}}

## The rules: answering words on a card

{{reply}}

## The rules: what an answer allows

{{handoff}}
