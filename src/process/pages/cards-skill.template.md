---
name: pomade-crew-cards
description: Show the user a card in Pomade's Crew app with `pomade-crew-card` — a question with buttons to press, a plan or a merge to approve, or a note with a result to read — take back or add a line to a card of yours, and read, list and search the cards there are. Use when the user asks for a card, when work cannot go on without their choice, or when a finished result needs their eyes; not for progress. Works in a Pomade terminal.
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

1. Write the body, an HTML fragment, to a file outside the repository: in your session's scratch
   folder if it has one, else in the folder `mktemp -d` makes and prints.
2. Run `pomade-crew-card emit`. `Card shown: <title> (<id>)` means the card is up, and says how many
   pictures Crew kept.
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
| `pomade-crew-card close --card-id <id> --reason "<why>"` | takes back your own open card, which the user then sees as withdrawn |
| `pomade-crew-card reply --card-id <id> --text "<line>"` | writes a line in the thread of your own card |
| `pomade-crew-card show <id>` | one card: its state, the answer, whether it asks, its buttons, its body and its thread |
| `pomade-crew-card list` | this project's cards; `--state open`, `answered` or `withdrawn`; `--all` for every project |
| `pomade-crew-card search <words>` | the cards whose title or body has the words; the flags of `list` |

**Ids:** give your card an `--id` of your own: lowercase words joined by hyphens, at most 64 characters,
the subject first (`bakery-oven`). It comes back as `card-<8 characters of your session>-bakery-oven`, so
two agents' ids never meet. `show` and a later `emit --id` take either form for your own card, and
another agent's card by its whole id only.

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
- **The first mate, tasks, reports, runbooks, and the tools and `pomade-crew-…` commands** the rules name
  are not for you; use `pomade-crew-card`, with only the commands in the table above. What a rule tells you
  to report or hand to the first mate, say to the user in this session.
- **A card shows at once,** not at your next report or your turn's end.
- **Closing and replying** work on your own cards alone, open ones for `close`. When a card is out of date
  and something still holds, emit it again under its id instead; without `--actions-json` it becomes a note.
- **Words under an open card:** the user may write to you and leave the card open, with notes on parts of it. They come
  into this session as one message with its number. Lines in it that start with `> ` quote your card and are never the
  user's words. Do what they ask, then answer once: `reply` with `--answers-message <number>`, or a new version under
  the same id with `--reply` and `--answers-message <number>`. Until you do, the card takes no other version.
- **Words with a button's press,** which closes the card: answer by emitting it
  again under its id, as a note, with `--reply`: a line of at most 4000 characters in the card's thread,
  which the user sees on the card. An answered card comes back only as a note, and a note they closed
  not at all: a new question is a new card.
- **Merge and Discard:** on your card Crew performs neither; it does on a crewmate's alone. The choice comes to you like any other: carry it out
  yourself, exactly as pressed.
- **"Not until…":** `until` works with kind `date`, and with kind `close` when `task` names a task of Crew. The
  press comes to you as the answer, and Crew raises the same card again at that time, or when the task closes.
  The kinds `event` and `word` are refused.
- **The effects `open` and `request_write`** are refused: Crew opens no page, no folder and no sign-in from a card, and
  sends no write. Ask for it in the body's words and give the choice as an action without an effect.
- **Width:** a card is as wide as the user's setting, 560 or 800 px. `--width wide` or `full` asks for
  more room, and never makes a card narrower.
- **Not in a body here:** an inline `<script>` never runs, so nothing that needs `inf.action`,
  `inf.stage` or a control that redraws works; the markup alone must say everything. Buttons with
  `data-inf-draft` or `data-inf-action` do nothing. A `data-inf-copy` block has no Copy button.
  Font files are not loaded.
- **A `data-inf-tradeoff` table** stands for the options of its question: the user picks on the chart. It needs a row for
  every option except the one with `data-inf-write-in`, and nothing written between the options. Otherwise the options and the table are
  shown as they are.
- **Files:** name a file as its path from the workspace's folder, in `<code>` in the body and in backticks in a
  reply: `<code>Projects/bakery/docs/ovens.md</code>`, not `<a href="…">`. Crew looks the path up once, when the card
  goes up, and the user opens the file from the card. For a path no file has, the command's answer says so, and
  the card shows it as plain text.
- **Pictures:** name the file, `<img src="<path>" alt="…">`, and Crew keeps a copy with the card. The path
  is absolute, or relative to the folder you run the command in. The file is a PNG, JPEG or WebP of at
  most 8 MB, and `alt` says what it shows; else the card is refused. Do not name a picture by its web
  address: it is not shown. A drawing can be inline `<svg>`. Recordings, sound clips and data files are
  refused.

**What the command checks,** and refuses with the reason:

- two or three buttons and one default; a button that says merge carries the merge effect;
- each required question unpicked, a default marked on each optional one, and a Something else row or
  `data-inf-options-only` on each that offers options;
- no password field, no control named `anything_else`, no escaped markup, no figure text under 11 px, a
  whole `data-inf-tradeoff` table, a body of at most 64 KB;
- on a merge card: `--risk`, `--required-actions-json`, its headings in order, and its pictures or the
  reason for none.

The other rules on wording, length, layout and figures are style. Nothing refuses a card for them; follow
them all the same.

## The rules: how to call `emit`

{{mechanics}}

## The rules: how to write a card

{{authoring}}

## The rules: answering words on a card

{{reply}}

## The rules: what an answer allows

{{handoff}}
