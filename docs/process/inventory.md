---
doc: docs/process/inventory.md
audience: the Owner, engineers, product
holds: what of Infinitary's process Crew holds, what waits and why, in counts
kind: reference
---

# What Crew holds of Infinitary's process

Crew's agents are told what Infinitary, the app Crew comes from, tells its own: Crew holds that text as files copied from Infinitary at one pinned commit, changed only where Crew's names differ, and a check in every test run proves it. This page counts what Crew holds, what waits for a feature and what it leaves out, and why. The page is generated from the code by `npm run process:pages`, and a unit test fails when it differs from what the code builds: never edit it by hand.

Every upstream file Crew considered is a row of the manifest, in one of three states:

- **ported**: Crew holds the file's text, unchanged but for Crew's names, and serves it once the step that uses it is built;
- **waiting**: the text needs a feature Crew does not have yet; it is ported and locked, or not ported yet;
- **not ported**: Crew leaves it out, for the reason its row gives: mostly code with no words an agent reads, or a feature no step brings.

## Files by kind

Each row is one upstream file. [The side-by-side list](side-by-side.md) names every one, with its place in Crew or the reason it has none.

| Kind | What it holds | Ported | Waiting | Not ported | Files |
|---|---|---|---|---|---|
| Prompts and briefs | the system prompts, the Group Leader's guides, the briefs a crewmate starts from, the questions to decision models, and the modules they read | 39 | 2 | 33 | 74 |
| Runbooks | the 18 built-in runbooks: guidance, skills and card parts, with their message files | 65 | 10 | 48 | 123 |
| Tools | the tools' names, descriptions and parameters, as an agent is served them | 57 | 1 | 7 | 65 |
| Messages | what the app tells an agent between its actions: wakes, notes, refusals and report intake | 106 | 2 | 52 | 160 |
| Other | the live voice call and the personal workspace's skills | 0 | 15 | 5 | 20 |
| **All** |  | 267 | 30 | 145 | 442 |

## What is not ported in this epic: what tools answer

What a tool answers or refuses when an agent calls it is written beside the code that runs the tool, and Crew ports it with the tool: each later step that builds a tool ports that tool whole. Its size at the pin: 2,155 texts marked as read by an agent or a model in 306 files of Infinitary's `src/core`, tests left out. Of those, 974 marks in 93 files sit in files Crew already ports in part, mostly the messages; the rest wait for their tools.

## Runbooks

A runbook is guidance the captain turns on or off: skills, guides and card parts for one kind of work. Infinitary has 18; Crew's catalog holds all of them.

| State | Meaning | Runbooks |
|---|---|---|
| on | ported, on from the start | 8 |
| off | ported, off until its switch is turned on | 5 |
| waiting | ported, its switch locked until the feature it needs exists | 1 |
| not-ported | not in Crew: its name and description only, its switch locked | 4 |

| Runbook | State | What it is |
|---|---|---|
| Common workflows | on | How the first mate approaches planning, building, fixing and research. |
| Delivery judgment | on | How crewmates judge checks, repairs and readiness to merge. |
| Testing rules | on | Testing guidance for planning and code changes on a project. |
| Rigor levels | on | What each rigor level asks of a change: Quick, Default and Careful. |
| Commit and PR naming | on | Conventional names for commits, pull requests and work branches. |
| Programs | on | How work a script can decide becomes a program: the first mate hands it to a crewmate, which writes and starts it. |
| Casual projects | on | How the first mate sets up small projects for fun or personal use. |
| Lessons | waiting: Waits for the lesson card parts. | Guidance and card parts for learning and practising. |
| Batched pull requests | off | Merge your approved changes together as one batch pull request, so their checks run once. Turn it on to choose it for a project. |
| Pull request comments | off | A crewmate answers comments on its pull request until it merges: clear fixes by itself, unclear ones as a choice for you. |
| Outside work items | on | When work answers an issue, ticket or request kept outside the app, a task of its own tells that item how the work ended, after your click. |
| Heartbeat | off | When work starts waiting with nothing to bring it up, or after 55 quiet minutes, your first mate looks it over, moves it on or asks you once. |
| Computer cleanup | not-ported: Not ported from Infinitary yet. To add it, it has to be ported. | A read-only look after permission, a card to choose which leftovers to stop or delete, and the watch on each Mac's file change service. |
| Moving secrets in | not-ported: Not ported from Infinitary yet. To add it, it has to be ported. | How a crewmate moves secrets from another tool, such as Automic Vault, a .env file or the macOS Keychain, into Secrets without any agent seeing a value. Read only during a move. |
| Moving from kunchenguid/firstmate | not-ported: Not ported from Infinitary yet. To add it, it has to be ported. | How a person's projects, queued work and standing preferences move from a kunchenguid/firstmate folder into Infinitary, with that folder left as it was. Read only during a move. |
| Feedback | not-ported: Not ported from Infinitary yet. To add it, it has to be ported. | Turns /feedback into an issue for Infinitary's maker that you review before it is published. |
| Advanced architecture | off | Map a project's parts, links and state machines, and see what a change moves on that map. Experimental. |
| Formal verification | off | Check by machine, across many cases, each rule a change makes that must hold in every case. Experimental. |

## Tools

The inventory holds 61 tools of Infinitary's, each with the step of the plan that brings it. Crew serves none of them as a tool yet: an agent calls those of steps 2 and 4, and those of step 5 whose note names a verb, as verbs of Crew's commands. `app_command` waits for a session whose shell cannot carry the commands. A call of a tool Crew has not built gets one common answer: "Crew has not built <tool>. Nothing was done; do not call it again. Go on without it, and say what that leaves open." Not ported: `read_workflow`, `download_artifact`, `github_read`, `github_write`; no text names them, and an agent uses what their note says. Of the 59 tools Infinitary serves a Group Leader or a crewmate (a tool served to both counts twice), Crew holds the words (name, description, parameters) of 58. Left out: `app_change` (first mate): Its words read the app's own action catalog (`@shared/actions`), which Crew has no counterpart of, so its declaration is left out of the tool data.

| Plan step | Tools |
|---|---|
| 2, cards | 4 |
| 4, the Crew command | 5 |
| 5, Group Leaders | 17 |
| 9, strict steps | 4 |
| 10, other providers through Pi | 7 |
| none | 24 |
| **All** | 61 |

### Step 2, cards

| Tool | Served to | What it does | Note |
|---|---|---|---|
| `emit_card` | first mate, crewmate | Shows a card to the captain, or revises one by its id. |  |
| `close_card` | first mate, crewmate | Withdraws a card of the caller's own that no longer applies. |  |
| `reply` | crewmate | Writes a line in a card's thread. | Judgment: a card thread is the card view's; its command verb rides step 4. |
| `revise_required_action` | crewmate | Corrects the words of a required action on a card. | Judgment: required actions are part of the card's format; its command verb rides step 4. |

### Step 4, the Crew command

| Tool | Served to | What it does | Note |
|---|---|---|---|
| `report` | crewmate | Reports finished work, findings or blockers to the first mate. | A crewmate calls it as a verb of the Crew command, so the command delivers it. |
| `note_progress` | crewmate | Puts one line, and the plan's dots, on the task's timeline. | A crewmate calls it as a verb of the Crew command, so the command delivers it. |
| `file_followup` | crewmate | Files a defect or risk found outside the task as a task of its own. | A crewmate calls it as a verb of the Crew command, so the command delivers it. |
| `tasks` | first mate, crewmate | Queries the task record: one task by key, or a list by filters. | Judgment: a crewmate's first reach is its command verb (step 4); the first mate's comes with step 5. |
| `app_command` | first mate, crewmate | Runs a line of the app's commands where no shell reaches the app. | The first mate's (served while its tools are commands) is ported. A crewmate's, for a seat whose shell cannot carry the commands, waits: its words are completed inside the code that builds it (manifest row of src/core/axi/crewCommandTool.ts). |

### Step 5, Group Leaders

| Tool | Served to | What it does | Note |
|---|---|---|---|
| `spawn_crewmate` | first mate | Commissions a crewmate for a piece of work. |  |
| `steer_crewmate` | first mate | Sends guidance to a running crewmate. |  |
| `interrupt_crewmate` | first mate | Stops a crewmate's current turn. | Not built: `pomade-crew stop` ends the turn and the session with it, and `pomade-crew pause` has the crewmate end its turn itself. |
| `settle_task` | first mate | Settles a task: merges its pull request, or closes it with its outcome. | A verb, `settle`, for discard and done. A merge is the captain's press on the merge card, and the verb refuses it with those words, unless a first mate names a standing direction the captain approved. |
| `crew_status` | first mate | Reads the crew's tasks, their state and CI. | A verb, `status`, over the tasks' files; CI is not read. |
| `create_task` | first mate | Files a task, started now, queued or on request. | A verb, `create`, which files it on request or queued; `start` starts one at once. |
| `update_task` | first mate | Changes a task: its words, policy, holds or start. | A verb, `update`. Crew has no holds and no priorities, so their fields are left out. |
| `link_tasks` | first mate | Records a link between two tasks. | A verb, `link`. |
| `open_work` | first mate | Reads what is still open: the captain's messages and open cards. | Waits: half of it is the captain's messages to the first mate's own session, which Crew does not keep. `pomade-crew-card list` has the open cards and `pomade-crew list` the open tasks. |
| `locate_project` | first mate | Finds a named project on disk or where it is hosted. |  |
| `supervision_log` | first mate | Reads the triaged routine events of the crew, newest first. | Waits: Crew keeps no log of what a first mate's supervision triaged. `pomade-crew show` has one task's history. |
| `flag_missed_escalation` | first mate | Labels an escalation the first mate missed, on the captain's word. | Judgment: a label on the first mate's own supervision. |
| `flag_duplicate` | first mate | Labels a card the captain confirmed a duplicate. |  |
| `read_more` | first mate | Reads on in a long tool answer cut into pages. | Judgment: served with the first mate's paged answers; step 8 may make it every session's. |
| `read_project_file` | first mate | Reads a file of a project, by lines. | Held only by a first mate on commands, as a verb of its project command. |
| `search_project` | first mate | Searches a project's files for text. | Held only by a first mate on commands, as a verb of its project command. |
| `app_change` | first mate | Applies one of the app's own catalog actions. | Judgment: of its actions Crew has those on standing directions, `pomade-crew direction`, and on a project's rigor, delivery and access and the models by difficulty, `pomade-crew settings`, and the one that sets up a project in its own group, `pomade-crew project`, on the captain's press. No step delivers the others. |

### Step 9, strict steps

| Tool | Served to | What it does | Note |
|---|---|---|---|
| `prepare_change` | crewmate | Prepares a change's two-tier story without showing a card. | Judgment: the saved story and its checks are Infinitary's strict delivery; the command verb rides step 4. |
| `open_change` | crewmate | Opens a pull or merge request from the saved story. | Judgment: as prepare_change. |
| `check_change` | crewmate | Reads a pull request's checks, runs and mergeability. | Judgment: as prepare_change. |
| `show_merge_card` | crewmate | Prepares, publishes and shows a change's merge card in one call. | Judgment: a merge card is a card (step 2), but what it gates is the strict delivery. |

### Step 10, other providers through Pi

| Tool | Served to | What it does | Note |
|---|---|---|---|
| `bash` | crewmate | Runs a shell command; a long one goes on as a background job that wakes the crewmate. | Infinitary's own bash, replacing Pi's in a Pi session; a session on the Claude Agent SDK (step 8) has the SDK's. |
| `read` | crewmate | Pi's own read tool, in a Pi session with a shell. | Pi's words, not Infinitary's: nothing of it is ported. |
| `edit` | crewmate | Pi's own edit tool, in a Pi session with a shell. | Pi's words, not Infinitary's: nothing of it is ported. |
| `write` | crewmate | Pi's own write tool, in a Pi session with a shell. | Pi's words, not Infinitary's: nothing of it is ported. |
| `grep` | crewmate | Pi's own grep tool, in a Pi session with a shell. | Pi's words, not Infinitary's: nothing of it is ported. |
| `find` | crewmate | Pi's own find tool, in a Pi session with a shell. | Pi's words, not Infinitary's: nothing of it is ported. |
| `ls` | crewmate | Pi's own ls tool, in a Pi session with a shell. | Pi's words, not Infinitary's: nothing of it is ported. |

### No step

| Tool | Served to | What it does | Note |
|---|---|---|---|
| `start_program` | crewmate | Starts a program: a script that files a task's parts as tasks. |  |
| `read_workflow` | crewmate | Reads CI workflow runs and their logs. | Not ported: `gh run view`. |
| `download_artifact` | crewmate | Downloads a CI run's artifact. | Not ported: `gh run download`. |
| `github_read` | crewmate | Reads where the project lives: issues, pull requests, files, releases. | Not ported: `gh`, and `pomade-git` for the repository itself. |
| `github_write` | crewmate | Writes where the project lives, held by the captain's approval. | Not ported: `gh`; nothing holds it, so the ported texts tell the crewmate to ask with a card first. |
| `app_state` | first mate | Reads the app's actions: their schemas, current values and who may act. | No step delivers it, and step 5 needs it: a first mate reads its group's state through it. |
| `move_task` | first mate | Moves a task to another computer. | Judgment: Crew runs work on one computer. |
| `schedule_prompt` | first mate | Schedules a prompt for the first mate at a time or on a repeat. | Judgment: no step schedules a first mate's own turns. |
| `cancel_schedule` | first mate | Cancels a scheduled prompt. | As schedule_prompt. |
| `knowledge` | first mate, crewmate | Searches the captain's knowledge: concepts, findings and saved sources. | Judgment: Infinitary's own knowledge store; Pomade keeps knowledge elsewhere. |
| `record_knowledge` | first mate, crewmate | Records a concept, finding or source in the captain's knowledge. | As knowledge. |
| `integrations` | first mate, crewmate | Lists the captain's integrations and their actions. | Judgment: Infinitary's own integrations; a crewmate holds it only as an unsafe data reader. |
| `use_integration` | first mate, crewmate | Runs an integration's action. | As integrations. |
| `ask_secret` | first mate | Asks the captain to keep a key, token or password in Secrets. | Judgment: Infinitary's own secret keeping. |
| `say_on_call` | first mate | Speaks the first mate's answer on a live call. |  |
| `correction_case` | first mate | Handles a correction the captain flagged, as its review wake says. | Judgment: Infinitary's own decision record. |
| `personalize` | first mate | Changes the app itself on the captain's word, such as removing a panel. |  |
| `install_plugin` | first mate | Adds a panel or runbook from npm, a git address or a folder, on the captain's word. |  |
| `lint_panel` | crewmate | Checks a live side panel of the personal workspace. |  |
| `place_panel` | crewmate | Places a live side panel in the personal workspace. |  |
| `capture_panel` | crewmate | Captures a live side panel as a picture. |  |
| `web_read` | crewmate | Reads a public web page as text, for an unsafe data reader. | Judgment: Crew has no unsafe data reader. |
| `web_search` | crewmate | Searches the web without a browser. | Judgment: the routed search is Infinitary's own; the Codex variant, on a Pi session routed to Codex, would come with step 10. |
| `generate_image` | crewmate | Makes a picture through the captain's image subscription. |  |

### Commands

Infinitary's commands by the names Crew gives them. The ported text names no other command.

| Command | Infinitary's name | What it is | Plan step |
|---|---|---|---|
| `pomade-crew` | `infinitary-crew-axi` | The first mate's command on its crewmates: starts one, sends it a text, reads its state. | 4, the Crew command |
| `pomade-crew-task` | `infinitary-task-axi` | The command on tasks: a crewmate's report, progress, follow-ups and task query, and the first mate's verbs that file, change, link and settle a task. | 4, the Crew command |
| `pomade-crew-card` | `infinitary-card-axi` | Puts cards up and reads them. | 2, cards |
| `pomade-crew-change` | `infinitary-change-axi` | A change's story, its pull request, its checks and its merge card. | 9, strict steps |
| `pomade-crew-app` | `infinitary-app-axi` | The first mate's command on the app: its state, a project's place, schedules, integrations. | 5, Group Leaders |
| `pomade-crew-project` | `infinitary-project-axi` | The first mate's reads of a project's folder. | 5, Group Leaders |
| `pomade-crew-captain` | `infinitary-axi` | The captain's own command, run by a person from any shell. | none |
| `pomade-crew-inbox` | `infinitary-inbox-axi` | The older name of the captain's own command, for its inbox. | none |
| `pomade-crew-knowledge` | `infinitary-knowledge-axi` | Searches and records the captain's knowledge. | none |
| `pomade-crew-integrations` | `infinitary-integrations-axi` | Lists the captain's integrations and runs their actions. | none |
| `pomade-crew-secrets` | `infinitary-secrets-axi` | Asks to use a secret the captain keeps. | none |
| `pomade-crew-browser` | `infinitary-browser-axi` | Drives the task's own browser. | none |
| `pomade-crew-files` | `infinitary-files-axi` | Copies a file from another of the captain's computers. | none |
| `pomade-crew-load` | `infinitary-load-axi` | Runs heavy work in the line for the computer's processors and memory. | none |
| `pomade-crew-stops` | `infinitary-stops-axi` | Registers how to stop what a task leaves running. | none |
| `pomade-crew-panel` | `infinitary-panel-axi` | Checks, places and captures a panel of the personal workspace. | none |
| `pomade-crew-feedback` | `infinitary-feedback-axi` | Files feedback on the app itself. | none |

### The texts that name each tool

Every text an agent reads that names a tool with no built counterpart, by tool: the prompts and briefs on the other pages, the tools' own descriptions, the messages of the message index (rendered with made-up facts) and the runbook files. A name with an underscore counts wherever it stands; a one-word name (`report`, `read`) counts only where it reads as a tool (quoted, "`x` tool", or as its command), since as a plain word it is English.

- `emit_card` (step 2, cards): 11 texts. prompts: the Group Leader's prompt, the crewmate's prompt; tool descriptions: close_card (first mate), close_card (crewmate), show_merge_card (crewmate); wakes: thread-reply, answer-missing, computer-move-unfinished; other messages: PORTED_WORDS.validationDecisionNeedsCard; runbook files: runbooks/care/skills/careful-change/SKILL.md, runbooks/delivery/crew.md
- `close_card` (step 2, cards): 6 texts. prompts: the Group Leader's prompt; tool descriptions: emit_card (first mate), flag_duplicate (first mate), emit_card (crewmate); wakes: thread-reply; runbook files: runbooks/outside-work-items/reader.md
- `reply` (step 2, cards): 3 texts. prompts: the crewmate's prompt; wakes: response-request, thread-reply
- `revise_required_action` (step 2, cards): no text names it
- `report` (step 4, the crew command): 10 texts. prompts: the crewmate's prompt, the review brief, the plan brief; wakes: response-request, base-closed-unmerged; other messages: PORTED_WORDS.responseMessageNotNamed; runbook files: runbooks/care/radar.md, runbooks/care/skills/careful-change/SKILL.md, runbooks/delivery/crew.md, runbooks/lessons/skills/lessons/SKILL.md
- `note_progress` (step 4, the crew command): 4 texts. prompts: the crewmate's prompt; tool descriptions: report (crewmate); wakes: review-handoff; other messages: PORTED_WORDS.progressReaderPlanRefused
- `file_followup` (step 4, the crew command): 4 texts. prompts: the crewmate's prompt; runbook files: runbooks/batches/skills/batch-repair/SKILL.md, runbooks/delivery/crew.md, runbooks/outside-work-items/reader.md
- `tasks` (step 4, the crew command): 10 texts. prompts: the outside-actions guide, the crewmate's prompt; tool descriptions: file_followup (crewmate), revise_required_action (crewmate); wakes: answer-closed, resource-pressure, conversation-restart; other messages: tagSuggestionNote, PORTED_WORDS.unknownTask; runbook files: runbooks/programs/skills/programs/SKILL.md
- `app_command` (step 4, the crew command): no text names it
- `spawn_crewmate` (step 5, group leaders): 6 texts. prompts: the Group Leader's prompt, the escalation guide, the delivery guide, the task-settings guide; wakes: taken-back; runbook files: runbooks/care/guide.md
- `steer_crewmate` (step 5, group leaders): 10 texts. prompts: the Group Leader's prompt, the follow-ups guide; wakes: idle-stall, resource-pressure, disk-filling, disk-writer-confirmed, provider-stuck, crash-held, handover-failed; other messages: PORTED_WORDS.ownOpen
- `interrupt_crewmate` (step 5, group leaders): no text names it
- `settle_task` (step 5, group leaders): 12 texts. prompts: the Group Leader's prompt, the follow-ups guide; tool descriptions: update_task (first mate); wakes: finished-open, firstmate-task-handed; other messages: waitingWords, PORTED_WORDS.closeWaits, PORTED_WORDS.dropCarriedWay, PORTED_WORDS.dropDiscardWay, PORTED_WORDS.dropHeldWaits, PORTED_WORDS.dropHeld; runbook files: runbooks/heartbeat/guide.md
- `crew_status` (step 5, group leaders): 4 texts. prompts: the Group Leader's prompt, the escalation guide; tool descriptions: settle_task (first mate); other messages: PORTED_WORDS.unknownTask
- `create_task` (step 5, group leaders): 8 texts. prompts: the Group Leader's prompt, the plans guide, the delivery guide, the outside-actions guide; wakes: correction-review; other messages: PORTED_WORDS.startNotOpen, PORTED_WORDS.waitsUndeclared; runbook files: runbooks/outside-work-items/guide.md
- `update_task` (step 5, group leaders): 35 texts. prompts: the Group Leader's prompt, the start-plan guide, the plans guide, the escalation guide, the follow-ups guide, the delivery guide, the task-settings guide, the outside-actions guide, the sequences; tool descriptions: schedule_prompt (first mate); wakes: backlog-news, next-move, idle-owed, provider-stuck, crash-held, program-bound, captain-hold-ended, captain-start, ready-start, firstmate-task-handed, event-watch-gone, steps-moment-unsaid, moments-unsaid, nothing-merged, tag-projects, plan-unfiled, plan-parts-wait, system-wait, named-model-wait; other messages: heldMergeWords, PORTED_WORDS.keptMergeRefusal, PORTED_WORDS.mergeRefusal; runbook files: runbooks/care/guide.md, runbooks/heartbeat/guide.md, runbooks/sequences/guide.md
- `link_tasks` (step 5, group leaders): 12 texts. prompts: the Group Leader's prompt, the plans guide, the follow-ups guide, the delivery guide; tool descriptions: create_task (first mate); wakes: backlog-news, nothing-merged, tag-projects; other messages: PORTED_WORDS.closeWaits, PORTED_WORDS.startWaitsOpen, PORTED_WORDS.startWaitsDropped; runbook files: runbooks/outside-work-items/guide.md
- `open_work` (step 5, group leaders): no text names it
- `locate_project` (step 5, group leaders): no text names it
- `supervision_log` (step 5, group leaders): 2 texts. prompts: the Group Leader's prompt; tool descriptions: flag_missed_escalation (first mate)
- `flag_missed_escalation` (step 5, group leaders): no text names it
- `flag_duplicate` (step 5, group leaders): no text names it
- `read_more` (step 5, group leaders): no text names it
- `read_project_file` (step 5, group leaders): no text names it
- `search_project` (step 5, group leaders): no text names it
- `app_change` (step 5, group leaders): 12 texts. prompts: the Group Leader's prompt, the sequences; tool descriptions: locate_project (first mate), record_knowledge (first mate), integrations (first mate), record_knowledge (crewmate); wakes: correction-review, batch-stalled, batch-no-checks, batch-unmerged, spent-start; runbook files: runbooks/casual-projects/guide.md
- `prepare_change` (step 9, strict steps): 1 text. tool descriptions: show_merge_card (crewmate)
- `open_change` (step 9, strict steps): 12 texts. prompts: the crewmate's prompt, a build's brief, the review brief, the plan brief; tool descriptions: show_merge_card (crewmate); wakes: batch-trial-failed; other messages: openLimitWords, refusedOpenWords; runbook files: runbooks/batches/careful.md, runbooks/batches/skills/batch-repair/SKILL.md, runbooks/care/skills/careful-change/SKILL.md, runbooks/delivery/crew.md
- `check_change` (step 9, strict steps): 16 texts. prompts: the crewmate's prompt; wakes: kept-merge-guidance, kept-merge-stopped, base-moved, batch-sent-back, approval-left-line, batch-repair-refused, batch-rebuild, run-watch, batch-no-checks, request-limit; other messages: GUIDANCE_MARK_WORDS; runbook files: runbooks/batches/skills/batch-repair/SKILL.md, runbooks/care/skills/careful-change/SKILL.md, runbooks/delivery/crew.md, runbooks/pull-comments/guide.md
- `show_merge_card` (step 9, strict steps): 9 texts. prompts: the crewmate's prompt, a build's brief, the review brief, the plan brief; wakes: merge-card-behind, approval-left-line, batch-clash-merged; runbook files: runbooks/care/skills/careful-change/SKILL.md, runbooks/delivery/crew.md
- `bash` (step 10, other providers through pi): no text names it
- `read` (step 10, other providers through pi): 1 text. wakes: answer-closed
- `edit` (step 10, other providers through pi): no text names it
- `write` (step 10, other providers through pi): no text names it
- `grep` (step 10, other providers through pi): no text names it
- `find` (step 10, other providers through pi): no text names it
- `ls` (step 10, other providers through pi): no text names it
- `start_program` (no step): 4 texts. prompts: the sequences; wakes: program-bound; runbook files: runbooks/programs/guide.md, runbooks/programs/skills/programs/SKILL.md
- `read_workflow` (no step): no text names it
- `download_artifact` (no step): no text names it
- `github_read` (no step): no text names it
- `github_write` (no step): no text names it
- `app_state` (no step): 3 texts. prompts: the Group Leader's prompt, the task-settings guide; wakes: named-model-wait
- `move_task` (no step): 3 texts. prompts: the task-settings guide; wakes: line-wait, computer-move-unfinished
- `schedule_prompt` (no step): 3 texts. prompts: the Group Leader's prompt; tool descriptions: record_knowledge (first mate), record_knowledge (crewmate)
- `cancel_schedule` (no step): no text names it
- `knowledge` (no step): no text names it
- `record_knowledge` (no step): no text names it
- `integrations` (no step): no text names it
- `use_integration` (no step): no text names it
- `ask_secret` (no step): no text names it
- `say_on_call` (no step): 2 texts. wakes: captain-turn; other messages: spokenOnACallNote
- `correction_case` (no step): 1 text. wakes: correction-review
- `personalize` (no step): no text names it
- `install_plugin` (no step): 1 text. prompts: the Group Leader's prompt
- `lint_panel` (no step): no text names it
- `place_panel` (no step): 1 text. tool descriptions: capture_panel (crewmate)
- `capture_panel` (no step): 1 text. tool descriptions: place_panel (crewmate)
- `web_read` (no step): no text names it
- `web_search` (no step): no text names it
- `generate_image` (no step): no text names it

## Messages

What the app tells an agent between its actions: a wake that starts a turn, a note, a refusal, the intake of a report. Crew holds 428 of them (161 wake kinds and 267 other messages), each with the step of the plan that will send it.

| Plan step | Messages |
|---|---|
| 2, cards | 15 |
| 4, the Crew command | 80 |
| 5, Group Leaders | 76 |
| 8, own agent sessions | 86 |
| 9, strict steps | 71 |
| none | 100 |
| **All** | 428 |

| Who reads it | Messages |
|---|---|
| crewmate | 196 |
| first mate | 212 |
| first mate or crewmate | 18 |
| decision model | 2 |
| **All** | 428 |

## Texts that wait for a feature

Ported text no feature of Crew reads yet, each with the feature it waits for.

| Text | Waits for | Files | What it is |
|---|---|---|---|
| live voice call | live voice | 1 | What the first mate's voice is told on a phone call with the captain, and the words it hears back from its tools and the card in front. |
| voice moves | live voice | 1 | The moves and acts the voice may press on the card stack, and the refusals it hears when one does not happen. |
| skill: personal-panel | the personal workspace | 1 | How a personal panel is built, looks and reads, and the checks to run before reporting; the one copy every other panel skill reads with. |
| lesson panel template | the personal workspace | 5 | The tested subject-panel template, files an agent copies into the workspace after a finished lessons round. |
| skill: clock-timer-scratchpad | the personal workspace | 1 | Three small panels that carry no app data (a clock, a countdown timer, a scratchpad) and what they teach about local state and calm motion. |
| skill: github-prs | the personal workspace | 1 | The captain's open pull and merge requests in a panel: the forge changes read, the checks as one status dot, and the empty and signed-out states. |
| skill: quota | the personal workspace | 1 | Subscription quota in a panel, with the honesty rules a number must keep (unknown is never zero, stale says its age). |
| skill: runbooks | the personal workspace | 1 | How to create or customize lasting guidance, or a skill, for the first mate or every crewmate as a personal runbook. |
| skill: tasks-and-feed | the personal workspace | 1 | Work and activity in a panel: row tones, the feed line, what the app's own panels already do, and the state of the app-data path. |
| skill: usage | the personal workspace | 1 | The crew's tokens in a live panel, the honesty rules a number must keep, and the general guide to the `sql` read and its views. |

The Group Leader's per-turn context block is built by Crew (`src/backend/mates/mateFacts.ts`) from the words of `src/core/orchestrator/firstmateContext.ts`, for what Crew has.

## Exceptions

Crew holds text differently from Infinitary in 75 places, beyond the names its word map changes. [The exceptions page](exceptions.md) lists each, with its reason.
