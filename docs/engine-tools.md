# The engine's tools, and who has them

The tools Infinitary's engine gives Crew's agents in sessions of their own. A crewmate calls most of its tools as
commands of its shell (`pomade-crew-task report`); the Group Leader calls them by name. What Crew leaves out, part by part
with the reason, is the list in `src/engine/leftOut.ts`; the engine takes it away where it puts an agent's tools
together (patch `H42`). Tests hold this page and every text an agent reads to that list.

## Tools

| Tool | Who has it | What it does |
|---|---|---|
| `emit_card` | everyone | puts up a card or changes it |
| `close_card` | everyone | takes its own card down |
| `tasks` | everyone but a reader | reads the group's tasks |
| `spawn_crewmate` | Group Leader | starts a crewmate |
| `steer_crewmate` | Group Leader | sends a crewmate a message |
| `interrupt_crewmate` | Group Leader | stops a crewmate's turn |
| `settle_task` | Group Leader | merges, discards or closes a task's work; a merge under one of the Owner's directions names it |
| `crew_status` | Group Leader | reads how the crew's work stands |
| `create_task` | Group Leader | files a task, which can wait for others, also of another group |
| `update_task` | Group Leader | changes a task, starts it or holds it |
| `link_tasks` | Group Leader | links tasks that wait on each other, also on one of another group |
| `open_work` | Group Leader | reads what is still open |
| `read_project_file` | Group Leader | reads a text file of its group's projects, up to 2,000 lines at a time |
| `search_project` | Group Leader | searches their file names and text, up to 100 hits; never in `.git` and `node_modules` |
| `supervision_log` | Group Leader | reads what the engine noticed about the crew |
| `flag_missed_escalation` | Group Leader | notes a task that should have gone to a stronger model |
| `flag_duplicate` | Group Leader | notes a card that asked again |
| `send_back_request` | Group Leader | sends back a request that the workspace's First Mate brought and that is another group's; there only while the First Mate takes messages |
| `correction_case` | Group Leader | handles an answer that was flagged as corrected |
| `app_state` | Group Leader | reads the group's settings, runbooks and usage, and a direction's history |
| `app_change` | Group Leader | changes a project, a direction, a runbook, a model; copies a runbook into the Owner's own |
| `read_more` | Group Leader | reads the rest of a long answer |
| `report` | crewmate | hands over its work |
| `reply` | crewmate | answers in its card's thread |
| `note_progress` | crewmate | says where it is, against its plan |
| `file_followup` | crewmate | files what it found on the side |
| `revise_required_action` | crewmate | changes a step it asked the Owner for |
| `start_program` | crewmate of a project, not a reader; specialist of one | starts a script that hands out work; not while the runbook Programs is off, nor in a project without git |
| `start_crewmate` | team lead | starts a crewmate of its own, which finds something out or changes files |
| `write_to_crewmate` | team lead | writes to one of its crew |
| `stop_crewmate` | team lead | stops one of its crew in its turn |
| `close_crewmate` | team lead | closes a task of its crew |
| `merge_crewmate` | team lead | merges the change of one of its crew into its own branch, never into main |
| `answer_card` | team lead | answers the card of one of its crew that waits for it |
| `raise_card` | team lead | puts the card of one of its crew before the Owner, with a note of its own |
| `my_crew` | team lead | reads how its crew stands |
| `tell_first_mate` | team lead | writes to the Group Leader in the middle of its work |
| `start_specialist` | Group Leader, team lead | starts one of the Owner's specialists on a task; only while there is one |
| `show_result` | specialist | puts up the card with its result, which the Owner accepts, or the team lead that started it |
| `run_outside` | specialist | runs one command outside its place, once, after the Owner's yes to exactly that |
| `show_test_card` | team lead | asks the Owner to test what it merged, on a card whose one button says that it is done |
| `finish_work` | team lead | ends its own task, after the Owner's press and the closing work |
| `prepare_change` | crewmate with a change | writes what its change is about |
| `show_merge_card` | crewmate with a change | pushes its branch where the project has a pull request, and puts up its merge card |
| `open_change` | crewmate with a pull request | pushes its branch and opens the pull request |
| `check_change` | crewmate with a pull request | reads its checks and reviews, and pushes a repair |
| `read_workflow` | crewmate with a pull request | reads a run on GitHub |
| `download_artifact` | crewmate with a pull request | takes a file from a run |
| `github_read` | crewmate | reads where its project lives |
| `github_write` | crewmate | writes there; what needs the Owner's yes waits on a card |
| `web_read` | a reader of strangers' words | reads a public page |
| `web_search` | crewmate, when a source of web search is on | searches the web |
| `generate_image` | crewmate, when a source of pictures is on | makes a picture |

A reader is a crewmate whose task reads what strangers wrote. It has no shell: its commands run through one tool,
`app_command`, which also carries a Group Leader's when its tools are commands.

## Commands of a crewmate's shell

| Command | Who has it | What it does |
|---|---|---|
| `pomade-crew-task` | crewmate | its report, progress, follow-ups and programs; the tasks |
| `pomade-crew-card` | crewmate | its cards |
| `pomade-crew-browser` | crewmate | opens and uses web pages in Pomade's browser |
| `pomade-crew-change` | crewmate with a change | its merge card and its pull request |
| `pomade-crew-forge` | crewmate | where its project lives |
| `pomade-crew-load` | crewmate, when this Mac's load is measured | takes its turn for a heavy run |
| `pomade-crew-stops` | crewmate | says how to stop what it leaves running |

### What a crewmate can do in its browser

- It opens public sites over https and what a project serves on this Mac, reads a page as an outline, clicks, fills in and
  uploads from its working copy, reads the console and the requests, and takes pictures for its cards. One browser per task,
  two pages at most.
- It needs the Owner for a sign-in, a code or a payment: a card asks, its browser waits, and the crewmate is woken once when
  the Owner gives the page back or lets it use a sign-in kept in Pomade.
- Nobody can sign in with Google there, the Owner neither.
- It can't have a server started for a page (`open --start`). It starts one itself.
- A card's button for an HTML file of the project opens the file in Pomade. The page loads only what lies in its own folder and below.
- The pages close when the task ends; the Owner's Stop stops them. After Pomade was closed, a page is gone.
