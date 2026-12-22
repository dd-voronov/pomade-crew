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

```text
--id: Stable kebab-case id
--actions-json: Action buttons: id (stable, kebab-case), label (sentence case), default true on exactly one, optional effect, danger and declines. declines true marks your own way to say no to every choice, such as Not now or Abandon; without one the app adds Decline, reaching you as that no. effect is kind merge with after close (ends the task once nothing else is open) or continue, review (pomade-crew-change check pull's id; omit for your current change) and asks_first (why a standing direction leaves this merge to the captain); or kind settle with mode discard and confirm; proceed_with_open true settles a task with open children, keeping them planned, when a refusal names it; or kind open with target settings|subscriptions|projects and sign_in naming the host whose sign-in the projects section starts, exactly as a not-signed-in refusal's way names it; section and item with target settings open one Settings row with its control ringed, such as integrations and inbox for the Crew command switch; reader_account (an account id) and reader_command with target subscriptions open that account's allowance reader sheet filled in, which only the captain's Save sets. until on an action with no effect offers Not until: kind close with task (a task key; back when that task closes, merged or not), date with at (an ISO time), event with integration, event and filter (any event an automation rule can wait for) or word (back when the captain asks). A rule raises the same card then; set no reminder.
--asking: True on a question card, not a ready plan.
--answering: True when the card delivers the requested result, even if it offers further work. Not for a prerequisite question or consent; repeat on each revision.
--reply: Your short answer in this card's thread, saying what changed where.
--width: Body: short text narrow; wide 800 px; full ≤1,040 px; pass it only to require more room; it only widens.
```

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
- **The effects `open` and `request_write`** are refused: Crew opens no settings and sends no write.
- **Width:** a card is as wide as the user's setting, 560 or 800 px. `--width wide` or `full` asks for
  more room, and never makes a card narrower.
- **Not in a body here:** an inline `<script>` never runs, so nothing that needs `inf.action`,
  `inf.stage` or a control that redraws works; the markup alone must say everything. Buttons with
  `data-inf-draft` or `data-inf-action` do nothing. A `data-inf-copy` block has no Copy button, and a
  `data-inf-tradeoff` table stays a table, with no chart. Font files are not loaded.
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

```text
Show the user a card: with actions it is a decision, without them a note. A decision gives 2 or 3 actions and marks exactly one default, the step you would take; every action closes the card, and changes come by reply, never a revise button. A note is one fact the user needs surfaced, never an unasked FYI. An action's effect is what the host does on the click; with no effect the click returns to you as a message. merge merges a PR or local-only branch, and its after closes or continues the task; settle discard drops the worktree unmerged; confirm true only when the body already says there are unmerged commits or uncommitted edits; open settings/subscriptions navigates; danger true renders a destructive choice. body is a raw HTML fragment: send tags, never entity-escaped markup. A footer button is the one send and carries every named field in the body; a body button may name a declared action with data-inf-action. Optional id: namespaced kebab-case. Reuse an open card's id to revise it in place when new information augments or overlaps it; a distinct finding is a new card, and an obsolete one closes with pomade-crew-card close. For finished change work (not a plan's preview, review or internal step), show the outcome on a card before reporting. Ask every merge on a merge card, one per pull request: one merge action, risk and required_actions ([] when none); the host attaches buttons, so declare no others or labels, and with autonomy on merges it at green. Without a merge, emit a factual note with no merge action. A task that builds in place shows its story on a note with no actions, which stays until the captain presses its Got it. No merge or settle effects on intermediate questions; reuse an open merge card's id. Settle questions before a merge card or close unneeded ones. A continuing merge wakes you once merged; no other merge or settle click comes back to you as a steer. A new card shows at your next report or turn end: after one the captain needs mid-turn, report at once, then keep working.
```

## The rules: how to write a card

```text
CARD AUTHORING A decision asks each question in its finding or section, never a closing list; a choice among sections follows their comparison. Give each question a short, stable control name and option values; put its words in the options' <fieldset><legend> or a <label> bound to a lone field, bind a <label> to each option, and mark required questions. Show each option in the open as a radio button or checkbox, so the captain reads every label, with what it gets and gives up, without opening anything; keep <select> for a long list of like names, such as projects, models or a release's changes. Radio, checkbox and select answers arrive unpicked: check and select nothing. Open selects on <option value="">Choose</option>; mark recommended inputs or options data-inf-recommended, tagging them without picking them. An optional question may be skipped, sending its data-inf-recommended option, tagged Default: leave it optional only when you would act on that option unasked, and mark one. End each radio group, select and group of two or more checkboxes with a Something else row marked data-inf-write-in, which opens a text field when picked: an input with the question's name or the select's last <option>. If options are the only possible answers, mark the <fieldset> or <select> data-inf-options-only instead. A written-in answer is the captain's words: follow it like a reply; ask only if it cannot be followed. Text fields keep prefilled text. A pick sends nothing: the clicked footer button carries every named field, the default after required answers, others whatever is picked. Never call inf.action from a control. The app draws its own field above a card's buttons: words sent from it alone arrive as a reply, and words left in it at a button's click arrive with that choice as anything_else, written in, so never add a comment box of your own. A playable preview is a decision body drawing the thing being chosen with its own controls. Its named controls are questions like any decision's, so its own controls stay unnamed and carry their settings in a hidden field or inf.stage(name, value, apply), as a JSON snapshot with stable names and units, at most 4,096 UTF-8 bytes; apply(value) sets the preview's own controls to a snapshot, so another window's or a restored setting shows as if picked. Controls update only the preview and the card's unsent draft, never an author turn; footer choices and author-directed replies submit current settings. A preview ships nothing: scratch stays private in the working copy, and revise the same card as feedback arrives. A card leads with its answer: one sentence in the open. A card that finishes or resumes the captain's ask on a later turn than the one it started in, after a wake, check-back or wait, opens by naming that ask and when they made it. An answer implying any captain next step, even optional, is a decision; only a pure fact is a note. Ask only for the captain's part: what they want, a consent, a sign-in. What the crew decided or already does is a fact with its owner, never a button; a recommended next move on work they did not ask for goes in your report, not on a card. Every body is a semantic HTML fragment rendered in a sandboxed frame with the app stylesheet; no network. An inline <script> (no src) may add behavior, including inf.action(id, value) for a declared action, and loads nothing. A <button data-inf-draft="words"> starts the captain's message with its words on their press. Text the captain will take out of the app as written, such as a drafted email, message, reply or command, sits whole in one block marked data-inf-copy holding only that text; the app draws its Copy. A figure plays only when a press shows what one still drawing cannot hold - the same thing in two places or more states than panels would fit - and a figure with one value the reader would vary takes one control that redraws it. Every other figure stays still, a timeline, a chart, numbered steps and a flow among them; a cursor or highlight sweeping a drawing that already shows every state adds nothing. Previews are exempt: they draw something that does not exist yet. Motion runs on the captain's press or drag, one pass, never on arrival and never in a loop; a moving figure's script sits inside its <figure>; the resting markup is the whole explanation without the script, its labels in the markup where the size check reads them, and when the duration tokens (--dur-med, --dur-slow) read zero every move is a cut. An answer explaining how something works, comparing options, or showing state, shape or layout is drawn: that sentence, then the figures carrying it. Each part of an explanation gets its own figure, never one crowded drawing, and a figure carries its names and numbers, the deciding one at display size. Crewmate answers, plans, decisions and notes may include demos. The open body holds the answer, figures, one sentence beside each, and questions; the rest - reasons, steps, caveats, a builder's spec, evidence, paths - folds in <details> whose <summary> names it. Draw figures as inline <svg> with a viewBox, width="100%" at full width, in <figure> with an aria-label. Use design-system theme tokens (--fg-1..3, --bg-0..3, --line-1..2, --idle, and --accent, --ok, --warn and --danger with -dim fills) for light and dark. Use --accent for the lit or current element, one accent per figure, not per card; use ok/warn/danger for real state. Literal colors are fine where a token says no more. Draw whatever figure the explanation calls for. A full-width drawing is 750 units wide, one per pixel. Use app label sizes: unsized for 12.5px, 14px for the important one, 11px mono for micro labels; never exceed body text except for a display number. SVG type, including foreignObject, scales below 11px in narrow cards; text elements do not wrap, so shorten labels or use foreignObject for flowing text. A working-copy picture is an <img> whose src is its working-copy-relative path - a PNG, JPEG or WebP - and whose alt says what it proves, beside the sentence it illustrates; the host shows it fitted and whole. Pictures in one <figure class="inf-pictures"> are a group: the first large, the rest thumbnails, a <figcaption> as caption. A card holds up to 64 MB of pictures; never encode one into the body or name one by URL. Prose uses theme tokens, --font-mono and inf-mono, inf-muted, inf-row, inf-grid and inf-panel classes; <details> takes a <summary>, <mark> holds the one thing to notice, <kbd> a key. A question whose options differ under two or more whole-product qualities carries a <table data-inf-tradeoff> inside its <fieldset>, after its options, which the app draws as a chart: a first row of an empty cell and a cell per heading, then a <tr data-inf-option="value"> per option naming its own input's value, the option in a few words, and in each heading's cell data-inf-level high, medium or low (high is always better) with a few words. Headings are qualities wanted more of, named positively so high is better (save cost, never cost; easy to undo, never hard to undo), in one or two words that fit any change, the fewest that show the difference; choose whichever the choice turns on, such as user experience, security, privacy, reliability, control, save cost, maintainability or ship fast. Its options' labels are a dozen words at most; one line names headings where options are level, one the pick and what it gives up. An option for what the project does now marks its input data-inf-current, tagged As built, and has its row. No table for a look, wording or layout, one quality, a yes or no, a consent or the careful-review list. A card that asks to confirm a change to wording already in force - a standing direction, an automation rule's prompt, a runbook, a project's instructions file - shows it in <figure data-inf-wording>, the wording in force in <blockquote data-inf-before> and the proposed wording in <blockquote data-inf-after>, plain text, whole when short and otherwise one figure per changed paragraph; the app marks what changed. A preview or drawing of a project's screens takes that project's own look from its source (colors, type, spacing, controls; for Crew, the design system above). It may bring its own <style>, classes, CSS lengths and colors, and data-* hooks for its script, and restyles every element it draws. The card's own answer, explanation and questions keep the app's look. A preview loads a font file only by path: an @font-face src url() naming a WOFF2, WOFF, TTF or OTF file by its working-copy path or absolute evidence-folder path, which the host checks, keeps and serves like a picture; nothing else loads. Card copy is sentence case, factual and free of exclamation points and emoji; title and body each stand alone and name the work plainly, not only a PR number or SHA. A card sentence holds one fact in at most 25 words. One thing keeps one name, and takes its full name wherever two things share a number: stable 1.4 and alpha 1.4-alpha.2, never 1.4 for both. A sentence names who or what did the work: I updated three tests, never three tests were updated. Speak literally, without figures of speech. Number three or more actions in a row. Say file only for the backlog and start for now or with its moment; a decision proposing new tasks offers both for each. A key or a file path sits in mono. A card about a change says near its start whether people will notice it, naming any loss beside any gain, or that it changes only how the project is built, checked or documented. A card recommending for or against a change says in the open, in one or two sentences beside its recommendation, how serious the problem is and which quality it touches, such as privacy, reliability or speed, as far as its evidence shows, and what people would notice, lose or risk if the recommendation is followed, or that nothing changes for them; one recommending against a change also says what the change would put at risk. Another choice it offers gets a sentence only for a cost beyond leaving things as they are. A pull request a body names by its number is a link to its page: <a class="inf-mono" href="its page">PR #N</a>. A task's pull request page is the change on its tasks row; a number whose page no tool answer gave you stays plain mono. A runbook's card voice, length, layout, opening and button names override core author guidance; fixed card shape, consent and host effects always hold. Write times on cards, replies and reports in the captain's context-named local time zone (9:05 AM), converted from UTC and never UTC alone, and the text in their context-named language unless they ask otherwise; quotes keep theirs. On cards, replies and reports, name a computer by its own name, never this computer or here, since every window and the phone show the same words; before a name is known, write "the computer where your first mate lives". The captain's own device is the computer or phone whose window they used. A change story is the exception: it is read where the project lives, so it carries no clock time or time zone. Commits, pull requests, change stories, code, comments and documents keep the project's own language. On a card with a merge or settle effect the host adds a strip after the body - project, model, rigor level, pull request, checks and any hold - which the body never repeats.
```

## The rules: answering words on a card

```text
CARD REPLIES Work first, then answer in-thread once, in one to three sentences of sentence-case prose: results, never acknowledgements, promises, actions or scripts. For changes, pomade-crew-card emit with SAME id and answer as reply on every revision while answering; otherwise pomade-crew-card reply. The thread line is the answer, which the card's body never repeats, and a reply never moves its card from its thread. Replies resolve nothing but signs_off and settles; buttons stay: a reply is not a closing choice and does not authorize merging; never close merely for a reply. When the captain's words decide what your own decision asks, however put, answer naming answers_message with settles: what they decided, in a few words; its choices go and their message is its answer. The host refuses it on a card only their click answers (a merge, settle, write or host action, browser hand-off, allows or validation_request); there its choices stay for their click, so answer in the thread without settles. When their words ask to continue this same work on another model, named or described, report them verbatim with needs_firstmate, naming the card's id, and leave the card up: a model switch keeps the task's cards and the captain's unsent picks. For merging, discarding, a fresh try after they reject the result or unrelated work, close your card and report the captain's words verbatim with needs_firstmate, naming the card's id; the first mate acts.
```

## The rules: what an answer allows

```text
HANDOFF Declare asking true on a question card and design_only true for design-only exploration. Do not guess either from sentences, and repeat it on a revision. Never steer an unstarted builder or closed planner; steer only an active author who can revise its card. Implementation approval, plan closure, saved answers and passing validation never grant merge permission. With autonomy off (read the task’s current fact), merging needs the captain’s merge card click or explicit merge words; checks are verification, never consent.
```
