---
doc: docs/ARCHITECTURE.md
audience: engineers, agents
holds: the map of Crew — what it is, its stack, the repo layout, how it meets the platform
kind: reference
---

# pomade-crew — architecture

Crew is a Pomade app: an app folder (`dist/`) that Pomade serves and shows in a side panel, a tab and a screen of its own, with a background
process and three commands for agents. Each talks to Pomade only through the Host API
(`../Pomade/docs/HOST-API.md`), with `pomade-kit`'s SDK.

| Part | Runs | Does |
|---|---|---|
| the UI (`src/ui/`) | in Pomade's frames | lists the project's cards in the side panel; shows one card, with its answer buttons, or the settings in the tab; shows a Group Leader's screen in the whole area beside the Projects panel (the manifest's `screens`, `first-mate`), opened by Crew's row in each top-level group (`groupRow`), and the First Mate's (`workspace`), one for the workspace, opened by its row under Workspace (`workspaceRow`) |
| the backend (`src/backend/`) | with Pomade, one process | the one writer of the cards folder and the tasks folder, and of what the crew may do in each project; makes a group's document and writes it for the screen; keeps their indexes; serves Crew's API; raises the open cards' notices; takes answers to the agents; raises a put-off card again at its time; keeps a session for each group's leader, gives it its context and the Owner's messages and wakes it for its crew, starts it fresh from a summary and keeps its past conversations; starts crewmates and takes messages to them; takes their reports to the agents that started them, and wakes them; tells the Agents app which sessions are the crew's; writes down what each crewmate's time goes to, and how long the Owner has a card in front of them; carries out Merge, Discard and Done on a crewmate's card, here or through a pull request on GitHub |
| the command `pomade-crew-card` (`src/command/`) | in an agent's terminal | puts cards up, takes them back, writes under them and reads them, by asking the backend |
| the command `pomade-crew` (`src/command/`) | in an agent's terminal | starts and stops crewmates, files, changes, links and closes tasks, reads them and sends messages, keeps the standing directions, by asking the backend |
| the command `pomade-crew-task` (`src/command/`) | in a crewmate's terminal | reports on its task, notes progress, files follow-ups and reads tasks, by asking the backend; also has the Group Leader's verbs on tasks, by the names its texts use |
| the command `pomade-crew-fold` (`src/command/`) | as a hook of a Group Leader's Claude Code, set in `.claude/settings.json` of the group's own folder | gives the model the instructions for the summary when the conversation folds, then its instructions' place and GROUP.md again, and tells the backend that it folded; prints nothing in any other session |

The commands and the UI call the backend through Pomade's broker (`host.apps.call("pomade-crew", …)`). The
methods, their parameters and the event are typed in `src/cards/api.ts`, `src/tasks/api.ts`, `src/groups/api.ts`, `src/mates/api.ts`, `src/directions/api.ts`, `src/settings/api.ts`, `src/projects/api.ts` and `src/firstMate/api.ts`; what they do is
in [modules/cards](modules/cards.md), [modules/tasks](modules/tasks.md), [modules/groups](modules/groups.md), [modules/group-leader](modules/group-leader.md) and [modules/directions](modules/directions.md); what Crew reports to the Agents app is in [modules/agents-reports](modules/agents-reports.md). The backend also writes the
workspace's cards and tasks folders, a project's `.crew/` and the app's state folder directly, and with Pomade
closed leaves a notice's withdrawal in Pomade's queue (`pomade-kit/node`). In a project's repository it has
`pomade-git` make, merge and remove a crewmate's worktree and branch (`src/backend/git.ts`); with `git` itself it
reads, commits on a crewmate's branch to take private copies out or put them back, and drops a discarded branch;
and for work delivered as a pull request it pushes with `git`, moves the local main forward to GitHub's when the Owner
says so, and works GitHub through `gh`.
Other apps may call an API of Crew's for its reads alone; a method that is not one answers Crew's commands and
frames only (`src/backend/closedToOthers.ts`).

What Crew asks of Pomade. A capability is one the manifest declares. An event the backend hears, or one of Crew's own
that a frame hears, is one the manifest's `events` lists.

| From | Call or event | For | Capability |
|---|---|---|---|
| UI | `apps.call` of Crew's own API | cards, answers, comments on a card, pictures, "Open agent" | none |
| UI | `apps.call` of `cards.review`, every 5 seconds while a card is in front | how long the Owner has the card in front of them ([modules/cards](modules/cards.md), "The times of a card") | none |
| UI | `pomade-crew:cards.changed` | read the cards again | none |
| UI | `pomade-crew:session.changed` | read the session again ("The session view") | none |
| UI | `pomade-crew:directions.changed` | read a group's directions again | none |
| UI | `pomade-crew:mates.changed` | read the Group Leader's exchange again | none |
| UI, a screen frame | `pomade-crew:firstMate.changed` | read again what the First Mate's screen shows | none |
| UI, a screen frame | `screen.open` | from the First Mate's screen to a Group Leader's | none; the First Mate's screen stays and says so |
| UI, a screen frame | `project.list`, `project.updated` | the projects' icons on the Group Leader's screen; read there alone, and in none of Crew's files or events | `project.read`; without an icon the project's letters |
| UI | `agentTabs.focus` | "Open in project": a crewmate's tab comes to the front | `tabs.open` |
| UI, a screen frame | `popups.get`, `open`, `close`, `arrange`, `forget`, `popups.changed` | a card, its terminal, sessions and files on the Group Leader's screen | `tabs.open` |
| UI | `pomade-crew:clock.changed` | read again how the Mac shows a time ("Times of day") | none |
| UI | `apps.call` of `pomade-agents`: `sessions.get` | the context and the cost of a crewmate's session on its task card | none; the card says it is not told |
| UI | `project.changed` | the panel follows the active project | `project.read` |
| UI | `strip.setBadge` | the count on the icon | none |
| UI | `tabs.openApp`, `tabs.close` | a card, a session or the settings in tabs | none |
| UI | `tabs.update` | the name and the state of a session's tab | none |
| UI | `pictures.show`, `tabs.openFile` | a card's picture large, or in a tab | `tabs.open` |
| UI | `tabs.openFile` | a file named on a card, in the project that owns it; a runbook's text | `tabs.open` |
| UI | `tabs.openLink` | a link in a card's body; Claude's page of the crew's sign-in | `tabs.open` |
| UI | `files.reveal` | "Show in files" for a card file Crew cannot read; the folder of the Owner's own runbooks | `files.read` |
| UI | `state.get`, `state.set`, `state.changed` | the settings, what was seen, the dismissed notice | none |
| UI | `host.info` | the skill's folder, in the settings and the first notice | none |
| UI | `apps.call` of `pomade-agents`: `roster.options`, and `limits.list` for the agents on the crew's own account; `events.subscribe` to its `roster.changed`, `limits.changed` and `models.changed` | the models and agents the settings offer, and what a start would get now ([modules/cards](modules/cards.md), "The settings on crewmates") | none; the settings show what is saved |
| UI | `app.backend` | Crew's background part started again: each open page asks it anew ([modules/crew-switch](modules/crew-switch.md)) | none |
| backend | `api.serve`, `events.publish` of `cards.changed`, `tasks.changed`, `groups.changed`, `mates.changed`, `directions.changed`, `account.changed`, `runbooks.changed`, `instructions.changed`, `awake.changed`, `limits.changed`, `clock.changed`, `work.changed` and `firstMate.changed` | Crew's API and its events | none |
| backend | `agentTabs.list` | who writes a card, which tab its agent is in, which task's crewmate calls, whether an agent is at work in the folder of a project without git, and what a crewmate does now, also every 30 seconds for its times | `agentTabs.read` |
| backend | `project.list` | the project a crewmate is started in; the groups and their projects | `project.read` |
| backend | `project.created`, `project.updated`, `project.renamed`, `project.removed` | the groups are read again ([modules/groups](modules/groups.md)) | none |
| backend | `project.create` | the project a Group Leader prepared, on the Owner's press on Crew's card; asked with nothing in it, whether this Pomade has the call ([modules/group-leader](modules/group-leader.md), "A new project") | `project.create` |
| backend | `files.findByName`, `project.list` | the files a card or a reply names, looked for once when it is sent; in a Pomade without the call, and when it does not answer in 3 seconds, the names stay plain text | `files.read`, `project.read` |
| backend | `state.get` | the model of each level and the agents that may be crewmates, as the settings keep them | none |
| backend | `apps.call` of `pomade-agents`: `roster.options`, `models.choose` | what the project's agents can run, and the one with room for a crewmate's model ([modules/tasks](modules/tasks.md), "What a crewmate runs on") | none; the manifest's `calls` |
| backend, `sessions` is `own` | `apps.call` of `pomade-agents`: `limits.list`, `models.choose` | which account is the crew's, by its e-mail, and which models of the table have room on it ("The crew's own agent") | none; the manifest's `calls` |
| backend | `agentTabs.sendText` | an answer or a message, typed into the agent's session; a crewmate's report, typed into the session that started it | `agentTabs.write` |
| backend | `agentTabs.launch` | a crewmate's tab, in the background, on its model and effort, marked `crewmate` | `tabs.open` |
| backend | `agentTabs.launch`, `agentTabs.resume` with `groupId` | the session of a group's leader ([modules/group-leader](modules/group-leader.md)) | `tabs.open` |
| backend | `agentTab.promptDropped` | a Group Leader's first text was not handed over: it is sent again | none |
| backend | `apps.call` of `pomade-agents`: `sessions.lastMessage` | the last words of a Group Leader, for its screen | none; without the app they are not shown |
| backend | `apps.call` of `pomade-agents`: `sessions.get` | the transcript of a Group Leader's conversation that ended, to write it down, and whether it is Claude Code's, which can sum it up | none; without the app the conversation is written down once it answers |
| backend | `apps.call` of `pomade-agents`: `sessions.get` | with the crew in terminals, what a crewmate's session has cost, once at the end of each of its turns and never between (`crewmateCosts.ts`): a task that has spent its limit (`taskCostLimit`, $50 without it) has its crewmate stopped, and a card of Crew's own asks the Owner | none; without the app, or for a model it has no price for, nothing is stopped |
| backend | `agentTabs.close` | the tab of a Group Leader whose conversation ended | `agentTabs.write` |
| backend | `apps.call` of `pomade-agents`: `provider.reportAgent`, `provider.reportSessions` | Crew's agent, and which sessions are its Group Leaders' and crewmates' ([modules/agents-reports](modules/agents-reports.md)) | none; without the app they are reported once it is there |
| backend | `pomade-agents:provider.ready` | the Agents app takes reports from now on: all of them go again | none |
| backend | `agentTabs.setTitle` | a crewmate's or a Group Leader's title on its tab | `agentTabs.write` |
| backend | `apps.call` of `pomade-agents`: `sessions.rename` | the same as the session's name, from which that app titles the tab ([modules/tasks](modules/tasks.md), "The tab's title") | none; without the app the tab has its title alone |
| backend | `agentTabs.focus`, `agentTabs.resume` | "Open agent"; a crewmate comes back, in the background, marked `crewmate` | `tabs.open` |
| backend | `agentTabs.interrupt` | Stop cuts a crewmate's turn short before its session ends | `agentTabs.write` |
| backend | `agentTabs.close` | a crewmate's session ends, for a landing, a settled task or Stop: only in a tab Crew opened, never on a turn; Stop ends what runs in the background too (`endBackgroundWork`) | `agentTabs.write` |
| backend | `groupRow.setCount` | the cards that wait on the Owner, on the Group Leader's row of their group; a Pomade without the call has no such row | none |
| backend | `workspaceRow.setCount`, `workspaceRow.get`, `workspaceRow.changed` | the number on the First Mate's row under Workspace, and whether the Owner hid it; a Pomade without the calls has no such row | none |
| backend | `notices.post`, `notices.withdraw` | an open card's notice, by the card's id; the First Mate's question and an update of Crew while its row is hidden, by the question's id and by the version | none |
| backend | `pomade.ready` | a new run of Pomade has no notices: the open cards are posted again; starts that were cut short are finished or undone, landings go on | none |
| backend | `host.info` | whether this is a new run of Pomade, which cut off the crewmates at work ([modules/tasks](modules/tasks.md), "Pause, Continue and a restart") | none |
| backend | `agentTab.exited` | how a crewmate's session ended: by an error, by hand, or as Pomade quit | none |
| backend | `agentTab.changed` | a text that waits for that agent is tried again; the sessions of a crewmate and of the agent that started it are followed; a crewmate's turn begins or ends, and its state is written down; a landing that waits is tried again; a task that waits for its project's folder is started when that is free | none |
| commands | `apps.call` of Crew's own API | cards: emit, close, reply, revise-action, show, list, search; crewmates: start, list, show, send, pause, continue, stop; tasks: create, update, link, settle; a crewmate's own: report, progress, followup, tasks; a Group Leader's fold | none |

## Stack

TypeScript, React 19, Vite; `pomade-kit` for the SDK, the cards, the design tokens and the fake host; Node's
own SQLite (`node:sqlite`) for the card and task indexes; Vitest for unit tests, Playwright for e2e. The backend and the
commands run on Pomade's runtime (Node 24), each bundled into one file.

## Repo layout

| Path | What |
|---|---|
| `app/` | the app's static files: `manifest.json`, the icon, what each version brought (`whats-new.json`: "The workspace's First Mate" below), the skill for ordinary agents (`skills/pomade-crew-cards/`, generated: "The pages" below) |
| `src/app.ts` | Crew's name and version, read from the manifest |
| `src/ui/` | `panel/`, `tab/` and `settings/`: what each frame shows (`App.tsx` picks by surface, and of the two screens by `welcome.screen`); `cards/`: the list and the card, with the body's frame in `cards/body/` and the comments on its parts in `cards/notes/`; `mate/`: a Group Leader's screen; `firstMate/`: the First Mate's; `core/`: the shared elements and hooks |
| `src/clock.ts` | the forms of a time of day, 12 or 24 hours, for the backend and the UI ("Times of day") |
| `src/cards/` | what the backend, the command and the UI share about cards: the API's types, a card's route, the words for an answer's delivery, the card call and the check of its shape, the buttons the app adds to a card (`answerButtons.ts`), the lines Crew writes on a merge card (`heldMerge.ts`, `pullRequestLine.ts`), when a put-off card comes back (`putOff.ts`), a card's times from the facts kept of it (`times.ts`), the names of files in its prose and the text with the found ones as links (`fileNames.ts`, over the tags of its html from `htmlTags.ts`), what an agent is told of paths no file has (`notThereText.ts`), the Owner's notes on a card's parts (`notes.ts`), and the texts an answer and a comment reach their agent in (`answerText.ts`, `commentText.ts`, Node only, since the ported wakes read Node's modules when they load) |
| `src/tasks/` | what the backend and the commands share about tasks: the record and its file, the API's types, the start call and a crewmate's calls, the levels of difficulty with their models (`models.ts`), what the Agents app answers (`projectRoster.ts`), which report is told to whom (`reportSort.ts`), a task's times from its history and its cards' reviews (`times.ts`), the words for times (`timeWords.ts`), what the screen reads of a task (`onScreen.ts`, held to the API's types by its test), and the texts a crewmate reads and an agent is answered or told (Node only) |
| `src/groups/` | what the backend and the UI share about groups of projects: the API's types, and how groups contain each other and projects (`tree.ts`) |
| `src/mates/` | what the backend and the UI share about Group Leaders: the API's types, the words for what one does and why a message waits (`words.ts`); and, Node only, a Group Leader's instructions and the parts of a turn (`texts.ts`), what it reads when its conversation folds (`foldTexts.ts`), and the change of GROUP.md a card shows (`groupChange.ts`) |
| `src/firstMate/` | the API's types for the workspace's First Mate, the one above the groups ("The workspace's First Mate" below), and what each version of Crew brought (`whatsNew.ts`) |
| `src/settings/` | the API's types for the settings a Group Leader changes |
| `src/projects/` | the API's types for a new project (`api.ts`), and Crew's words about one: its card, the refusals and what the Group Leader is told (`texts.ts`, Node only) |
| `src/directions/` | what the backend, the command and the UI share about standing directions: the API's types, the form of a list and its lines (`document.ts`), Crew's own words (`words.ts`), the ratings a line names (`ratings.ts`), and the list as an agent is given it (`texts.ts`, Node only) |
| `src/backend/` | the backend: the card and task files, the cards' pictures, the files the cards name (`fileLinks.ts`, kept beside a card in `<card>.links.json` as project and path, so that a link outlives a moved project and a removed worktree), the indexes, the watches, the notices, the delivery of answers and messages, the starting of a crewmate and the choice of what it runs on (`chooseModel.ts`), its calls and its turns, what holds it and sends it on (`crewmateHolds.ts`, `steerCrewmates.ts`), the states its times are counted from (`crewmateStates.ts`), the Owner's reviews of cards (`cardReviews.ts`), its merge cards (`mergeCards.ts`) and their landing (`landings.ts`, `taskLandings.ts`), here or on GitHub (`pullRequests.ts`), the Group Leader's calls on tasks (`groupLeaderCalls.ts`), its merges under a standing direction (`directionMerges.ts`) and the settings it changes (`mateSettings.ts`), the projects it prepares and the Owner's press that creates them (`newProjects.ts`, with the folder's check in `projectFolder.ts`), who makes a call and what it may do (`whoCalls.ts`), the Group Leaders (`mates/`: the sessions and all that goes to them in `mates.ts`, the facts of a turn in `mateFacts.ts`, their cards in `mateCards.ts`, the hooks of a fold in `foldSettings.ts`, which writes `.claude/settings.json` in the group's folder, the past conversations in `conversations.ts`, which keeps them in `conversations/` there, beside `GROUP.md`, `DIRECTIONS.md` and `messages.jsonl`), the groups and what the crew may do in a project (`groups.ts`, `projectAccess.ts`), the queue for the folder of a project without git (`folderQueue.ts`), the standing directions (`directionLists.ts`), who may change them on whose word (`groupLeaderDirections.ts`, `directionSources.ts`) and how crewmates are given them (`directionDelivery.ts`), what the Agents app is told of the crew's sessions (`provider/`: the facts in `facts.ts`, the sending in `reports.ts`, the sessions no record names any more in `memberSessions.ts`, kept in `member-sessions.json` of the app's state), the API and who may call it |
| `src/backend/claudeOnce.ts` | one run of Claude Code that answers once and ends, on the login of a given folder: finding the program, its environment, its limit of time, its end with all it started. The summary of a conversation (`mates/summaryRun.ts`) and the First Mate's runs (`firstMate/runs.ts`) use it |
| `src/backend/versionedFiles.ts` | the Owner's texts that several hands write, read with a version and written only over the one that was read: a group's `GROUP.md` (`groupDocuments.ts`) and the First Mate's two documents (`firstMate/documents.ts`) |
| `src/backend/firstMate/` | the workspace's First Mate: how all groups stand (`overview.ts`, `looked.ts`, `methods.ts`), what it knows (`knows.ts`, `documents.ts`), its settings (`settings.ts`), the card about an update of Crew (`updates.ts`), its runs of a model (`runs.ts`), a message in pieces (`segments.ts`), what is a request, what is talk, and the choice of the group (`router.ts`, `routerTexts.ts`), its answers in a conversation (`talks.ts`, `answer.ts`, `answerTexts.ts`) and what they may read (`readingLock.ts`), the numbers the Owner mentions (`mentions.ts`), the copies of the Owner's files (`files.ts`, their folder for the screen in `folder.ts`), the record of requests and conversations (`record.ts`, its shapes in `shapes.ts`, read for the screen by `lines.ts`) and what works through it (`desk.ts`, over `lane.ts`, `handing.ts`, `following.ts`, `undoing.ts` and `delivery.ts`), all joined in `mate.ts` |
| `src/command/` | the commands `pomade-crew-card` (`cli.ts`), `pomade-crew` (`crewCli.ts`), `pomade-crew-task` (`taskCli.ts`) and `pomade-crew-fold` (`foldCli.ts`), and what they share |
| `src/backend/privateCopies/`, `src/backend/privateFiles.ts` | keeps copies of private files out of what lands: which files of a branch, or of its whole history, are copies of files in given folders (`privateCopies.ts`), by content or by git's own measure of likeness (`similarity.ts`); which folders those are for a task (`folders.ts`); Crew's commits that take copies out and put back what the Owner chose (`takeOut.ts`); and `privateFiles.ts`, which does so before a merge card goes up and after its press ([modules/tasks](modules/tasks.md), "Private files"). Text pasted into another file is not seen |
| `src/backend/github/` | GitHub for a project whose work lands as pull requests, through the person's own `gh` and git (`gitHub.ts` is its door): where the work goes and what the account may do there (`repository.ts`), the branch Crew pushes, one commit a version and never forced (`branch.ts`), the local main compared with GitHub's before a start and moved forward on the Owner's word (`mainBranch.ts`), the pull request opened, read and merged at one version (`pullRequest.ts`), and every refusal with its sentence (`refusals.ts`). It keeps the last version of each branch in the repository's `refs/pomade-crew/`. `src/backend/pullRequests.ts` uses it for a crewmate's merge card and its landing ([modules/tasks](modules/tasks.md), "Pull requests") |
| `scripts/build.mjs` | builds `dist/`: the UI, the backend and the commands as one file each, and the engine; checks the manifest, and that the version has notes in `app/whats-new.json`. The backend, the commands and the engine are written in plain ASCII (`asciiScripts.mjs`), which halves the memory their source takes |
| `engine/`, `engine-exceptions/`, `engine-patches/`, `scripts/engine/` | the engine, made by a script; the texts Crew says otherwise; Crew's other differences from Infinitary's files; the script and the commands around it ("The engine" below) |
| `src/engine/` | all that Crew knows of the engine: what it is started with and may be asked (`contract.ts`), what of it Crew's agents aren't offered (`leftOut.ts`), and the API's types (`api.ts`, `runbooks.ts`, `limits.ts`; `sessionApi.ts` and `insideApi.ts` for the session view; `toolWords.ts`, what each tool is for) |
| `src/backend/engine/` | the setting `sessions` (`sessions.ts`), the engines of the groups (`engines.ts`), their agents' sessions for the session view (`sessionView.ts`, `sessionLines.ts`, `sessionFiles.ts`, `inside.ts`; "The session view" below), the standing directions an engine is given (`directions.ts`, `directionNames.ts`), what waits after a restart (`restartHolds.ts`), how their work lands (`landing.ts`), what merges without the Owner (`mergeRules.ts`, `mergeAlone.ts`), what they are told of a project's folder (`folders.ts`), their lists of projects (`projects.ts`) and the new ones their Group Leaders ask for (`newProjects.ts`), the crew's own agent with its account, instructions and models (`crewAgent.ts`), the runbooks' switches and texts (`runbooks.ts`, `runbookText.ts`), what Crew's screens get from the engines (`screens.ts`; "The screens over the engine"), the files of their cards and tasks (`files.ts`; "Cards and tasks as files"), their sessions for the Agents app (`sessionReports.ts`), and the backend that runs them (`own.ts`) |
| `scripts/first-mate/` | made-up messages for the First Mate with the group each part belongs to (`messages.ts`), and the run of its prompt on them (`measure.ts`); questions to it in a made-up workspace with closed folders (`ask.ts`). Both by hand and on the real model |
| `e2e/` | the specs, the harness that hosts Crew's tab in the kit's fake host (`harness/`), and Crew's built backend and commands as processes against it (`support/crew.ts`), also with its real frames in the kit's window (`support/window.ts`), and a Group Leader's screen and the First Mate's over a scripted Crew (`support/mateStage.ts`, `support/firstMateStage.ts`), in a stand-in for Pomade's full-screen place and its popups, which the kit's window does not draw (`support/screenPlace.ts`, `support/popupLayer.ts`); the stand-ins for `pomade-git` (`support/pomade-git.mjs`), for the Agents app (`support/agentsApp.ts`) and for GitHub's `gh` over repositories on the disk (`support/gh.mjs`, set up by `support/github.ts`) |
| `src/process/` | the ported process: Infinitary's agent-facing text, held unchanged but for Crew's names ("Ported process" below) |
| `upstream/infinitary/` | the verbatim copy of every ported Infinitary file, with the pinned commit and Infinitary's MIT notice |
| `src/process/runbooks/` | Crew's own code for the ported runbooks (not ported): the catalog of Infinitary's 18 with each one's state, and the reading of a `runbook.json` |
| `src/process/pages/`, `docs/process/` | the generated pages: what each agent is told, assembled with made-up inputs, and the inventory of what Crew holds ("The pages" below) |
| `scripts/process-port.mjs`, `scripts/check-pin.mjs` | port a file through the frame; check the upstream copy against the pin |
| `src/process/waiting/` | the waiting texts: ported bodies of text no feature of Crew reads yet, each with the feature it waits for |

The modules are in [modules](modules/index.md).

## Times of day

A time that a person reads follows the Mac's own setting, 12 or 24 hours. Neither Node's nor Chromium's formats do: they go by the
language, and miss the region and the switch "24-hour time". So the backend asks macOS's own formatter for its pattern of an hour
(`src/backend/macClock.ts`, by `osascript`), at its start and when a page asks by `clock.read`. A page asks when it opens, when it comes to the
front and when the backend starts (`src/ui/core/macClock.ts`); what changed is told as `clock.changed`, and every open page is drawn again. An engine is handed
the same answer (`hourCycle`, patch H87). While the Mac has not answered, the language's form stands.

`src/ui/core/time.ts` has every form of the page, and `clockWords` and `untilClock` those of the backend. The space before AM or PM never breaks a line.
Texts an agent reads and files' names keep one form on every Mac: `whenWords` in `src/tasks/modelTexts.ts`, the engine's `served` forms.

## The engine

The engine is Infinitary's core, which runs agents in sessions of its own instead of Pomade's terminals: `src/core` and
`src/shared` at the commit in `upstream/infinitary/PIN`, with their tests. Crew runs one engine for each top-level group.

### The setting

`sessions` in the workspace's `Apps/pomade-crew/settings.json`, read once when the backend starts:

| Value | The backend |
|---|---|
| `"terminals"` | runs the crew in Pomade's terminals. It loads no code of the engine |
| `"own"` | starts an engine for each top-level group, one after the other, and serves `engine.state`, `engine.continue`, `engine.pause`, `engine.stop`, the `account.*`, `runbooks.*` and `sessions.*` methods, and what Crew's screens read and press ("The screens over the engine"). The commands `pomade-crew` and `pomade-crew-task` are refused in plain words, and `pomade-crew-fold` adds nothing to a fold |
| no value, no file | decides once, before it writes anything in the workspace, and writes the value down: `"own"` where Crew was never used, which is when `Apps/pomade-crew/` is missing or empty, else `"terminals"`. An `"own"` that cannot be written down is not begun |
| anything else: another value, a damaged file, a folder that cannot be read | as `"terminals"`, leaves the file as it is, and says why in its log |

Four more keys are the Owner's limits ("The Owner's limits" below): `crewmates`, `taskCostLimit`, `leadCostLimit` and `summaryPoint`.
`firstMate` says whether the workspace's First Mate takes messages ("The workspace's First Mate" below): `false` without it, and with a value or a
file that can't be read, which the log says once. The First Mate's own settings turn it at once; a change by hand counts from the next start.
`firstMateInstructions` says whether it reads the workspace's `CLAUDE.md`: `false` by the same rule. It is read before each of its runs.
`generalInstructions` says whether the crew in its own sessions reads the workspace's instructions ("Instructions" below): `true`
without it, and with a value or a file that can't be read, which the log says once. It is read each time an agent is given instructions.
`programsWithoutAsking` says whether programs of any size start by themselves ("Programs" below): `false` without it, and with a value or a file that
can't be read, which the log says once. It is read at each start of a program.
`keepAwake` says whether the Mac is kept awake while the crew works in its own sessions ("While the crew works" below); it is read by the same rule, at
each change of the work.
Crew's settings write each of these keys, `sessions` by [the switch](modules/crew-switch.md), and leave every other key as it is.

An engine keeps everything in `Apps/pomade-crew/engine/<group id>/.pomade/`, which git leaves out and Pomade neither searches,
watches nor keeps in local history: its databases and logs in `data/`, its working copies in `worktrees/` (`tasks`, `pool`,
`seeds`, `trash`; patch `H40`). The two stay on one volume, since the engine moves folders between them by renaming. When its
group is gone it is stopped and the folder stays. All engines sign in and run with one Claude Code folder, `Agents/Crew-agent/`,
which the engine never deletes: signing out clears the login alone (patch `H03`). Crew makes that folder with an empty
`.app-folder` in it, by which Pomade leaves it out of the agents it offers. What the engines share of it is
"The crew's own agent" below.

### Both ways side by side

What the crew has with `terminals` and with `own`, one by one. What is apart is left alone by the way that is off: not shown,
counted, answered, sent, raised, written or taken away. It is there again after the way back, held as after a restart.

| Shared by both ways | Where |
|---|---|
| groups and their projects | Pomade |
| `GROUP.md`; the standing directions, Crew's record of what the Owner approved, and suggestions they refused | `groups/`, `DIRECTIONS.md` and `directions/` in `Apps/pomade-crew/` |
| what a group merges without the Owner; only `own` reads it | `groups/<id>/settings.json` in `Apps/pomade-crew/`, with Crew's record in the app's state |
| whether a project is open for the crew | `Apps/pomade-crew/access/` |
| which kept work was brought back or deleted; only `own` reads it | `Apps/pomade-crew/kept-work/` |
| a project's delivery and rigor | its `.crew/settings.json`; an engine's own list follows it and changes it ("Its projects") |
| the model and effort of each level, the card width | Crew's settings in Pomade |
| the Group Leaders' past conversations | `groups/<id>/conversations/` in `Apps/pomade-crew/` |
| cards of agents that are not of the crew, with their answers, reviews and drafts | the project's folder in `Apps/pomade-crew/cards/` |
| which card versions the Owner has seen | Crew's state in Pomade, by the card's id: an entry stays while its card is not in the list |

| Apart | `terminals` | `own` |
|---|---|---|
| tasks, their history and links | `Apps/pomade-crew/tasks/` | the group's engine, which writes them as files in `Apps/pomade-crew/own-sessions/tasks/` |
| the crew's cards and what is said on them | `Apps/pomade-crew/cards/` | the group's engine, which writes them as files in `Apps/pomade-crew/own-sessions/cards/` |
| what the Agents app hears of the crew's sessions | from `src/backend/provider/` | from `sessionReports.ts` |
| the Group Leader's present conversation and messages | `groups/<id>/`, `first-mates/` in the app's state | the group's engine |
| what a task may spend, and has spent | `crewmate-costs/` in the app's state | the group's engine |
| who is held, and work that waits for its turn | `holds.json`, `folder-queue.json` | `crew-restart.json` in the engine's data |
| answers and messages on their way, presses not finished | the app's state | the engine, `engine-card-presses.json` |
| the login | that of each agent's own folder | `Agents/Crew-agent/` |
| the Group Leader's model | that of the default level | a choice of its own in Crew's settings |
| which agents crewmates start on | Crew's settings | |
| runbooks, links between groups, the Owner's limits | | the engines, `settings.json` |

The number on a group's row, the notices and the badge are made from the cards of the way that is on; at its first connection it
sets every group's number and takes back the other's notices.

A file's place says whose it is: all below `Apps/pomade-crew/own-sessions/` is the engines', and the terminals' crew reads nothing
there (`ownFolders.ts`). So a key such as SHOP-12 may be on both sides. Only the way that is on reports to the Agents app, which
takes the sessions Crew reported as running for ended when Crew's backend stops.

A card file in `Apps/pomade-crew/cards/` is of the terminals' crew when its owner is a group, or when it names a task (`terminalsCrew.ts`); with `own` it is as
if it were not there. A page left open on a card or a task of the way that is off says that it is kept (`off` in the answer
`missing`), and a session's page the same.

**Agents the other way left.** The old way's Group Leaders are ended ([the switch](modules/crew-switch.md)). With `own`, a crewmate may still run in its
Pomade terminal when the setting was changed by hand. Crew does not end it: a turn cut from outside may leave work half done. It ends its turn by itself; Crew sends it nothing, refuses its commands with
words that say so (`terminalsCalls.ts`), and names it in the log. Its task is not among the engine's, so no second agent gets it. A
crewmate that works in the project's folder itself has that folder while its tab is open: no engine starts another there. With
`terminals`, the backend first ends each `claude` that engines of a killed backend left.

### Holds

Work waits for the Owner for one of two reasons. `restartHolds.ts` in `src/backend/engine/` decides what waits and keeps it in
the group's `crew-restart.json`; the engine asks it before it starts anything (patch `H21`).

- **A restart.** When Pomade was closed, all of a group's work waits: no turn, no wake, no timer, nothing delivered to its Group
  Leader. When only Crew restarted, in the same run of Pomade (`host.info`'s `startId`), work goes on by itself. A crewmate whose
  turn Crew stopped under unexpectedly twice in a row waits also then.
  An orderly close interrupts the running calls, and Claude Code records that as the user's refusal with the order to wait. What
  a crewmate reads first says that nobody refused and that it goes on (patch `H89`, `engine-exceptions/closing.json`).
  The Owner's message whose turn was cut before anything came of it is served again whole (patch `H62`).
  A change of `sessions` counts as a restart of Pomade, for both ways: `runsOf` in `sessions.ts` gives the run another name
  after each change, kept in `sessions.json` of the app's machine-local state, which is written last in a switch.
- **The Owner's own hold**, which outlives both restarts. `engine.pause` lets the calls a turn runs finish and starts no other;
  `engine.stop` cuts the turn at once and ends its `claude` with what that had running. The Group Leader's own turn is short and
  ends by itself. With a whole group held, what its Group Leader still files is held too.

What holds a crewmate holds its program and the parts too, and lets them go with it; a part of one can be sent on by itself.
What holds a team lead holds its crew the same way, but for a crewmate that the Owner paused or stopped by itself: that one stays
(`own` in `crew-restart.json`). The lead reads that it and its crew were held as it goes on (`lead-halted`), and what it files in its last step waits with it.

Each of the three methods is for all groups, one group (`groupId`), or one crewmate or Group Leader (`lane`, a task's id or
`firstmate`):

| | sets going |
|---|---|
| `engine.continue` for one | that one, whatever held it |
| `engine.continue` for a group or all | all but those paused or stopped by themselves, and those Crew stopped under twice |
| the Owner's own message, card answer or start | that one |

A Group Leader that asks about a held crewmate, or writes to it, is told why it is still; its message waits. `engine.state` lists
what waits: `held` says `paused` or `stopped` and is absent after a restart, and `ending` is there until the turn has ended.

### The screens over the engine

One screen, two ways of working: with `own` the pages call the methods they always call, and `src/backend/engine/screens.ts`
answers them in the same types. The page learns the way from the answers (`own` on a card, a list, a crewmate and a Group Leader).

| Methods | Answered by | From |
|---|---|---|
| `cards.*` | `cardMethods.ts` | the open cards of every engine (`groupCards.ts`, read again at each piece of news), the documents that a team lead's closing work changes as links (`cards.read` and `cards.file`: from the lead's copy while it is there, then from the project), its closed ones (patch `H60`; a request to sign in that was taken back is not listed, and is read by its id), Crew's own store for the cards of ordinary agents (`ordinaryCards.ts`), and the two cards on the account (`accountCards.ts`) |
| `tasks.list`, `read`, `pause`, `stop`, `continue`, `continueAll` | `taskMethods.ts` | the engine's board and task, and what waits (`restartHolds.ts`); `read` also how the task stands in its group (`leadShapes.ts`), below |
| `mates.read`, `send`, `fold` | `mateMethods.ts` | the engine's last exchange, of the present conversation alone (`ownMates.ts` has when the one before ended), the Owner's last answer on a card with the Group Leader's words to it (patch `H99-what-came-of-an-answer`), and the messages that wait |
| `mates.past`, `fresh` | `sessionView.ts` | the engine's conversations; those written down with `terminals` are not among them |
| `firstMate.*` | `firstMate/methods.ts` | "The workspace's First Mate" below |
| `groups.*`, `directions.list`, `keep`, `dismiss`, `delete`, `edit`, `move` | `ownersFiles.ts` | Crew's own files, by the services of `terminals`; the engines follow them |
| `mates.fresh`, `directions.change`, `directions.read`, `projects.prepare` | refused, in plain words | the engine's Group Leader has tools of its own for the last three |

**A lead, its crew and a program, as `tasks.read` tells them.** All these fields are optional (`TaskInCrew` in `src/tasks/onScreen.ts`), and one that doesn't apply is absent. On `task`: `role` (`"lead"`), `lead` (the id of the lead over it), `specialist` (the name of its folder in `Agents/Crew-specialists`), `helps` (it is a program, a part of one or a review for the work of another task), `plan` (`done` of `of` steps), `programs` (those that run for it: `name`, `parts` filed so far, `done`), `cost` (`totalUsd` with everything under it, against `limitUsd`; null is no limit), and for a lead `team`: its one `state`, the `size` of its crew without those that finished, how many are `atWork`, `needYou` and `done`. The read of a lead also has `crew`: each crewmate's `state`, its `line`, plan, programs and cost, in the order they started. Those that finished stay in it as `done` or `dropped`. The states are `CrewUnitState`; `waits-for-test` is a lead whose card asks the Owner to test what it merged; once they wrote under that card it is the lead's turn. `held.withLead` tells a crewmate that was paused or stopped with its lead from one the Owner chose by itself, which its lead's Continue leaves. The engine reads all of this for its whole board at once (`Engine.crew`, `engine/src/crewHost/crewFacts.ts`) and gives it again until something is written, for a second at most, so a screen that reads every task costs one read. How much one task costs and what its limit is come from the same rule as the limit itself (`costLineBy`).

`cardShapes.ts` and `taskShapes.ts` turn an engine's card and task into Crew's; nothing else of the backend knows the engine's
form. The two stores never write into each other: a list joins them, a card's id says whose it is, and an agent's command sees
its own store alone. An agent of the terminals' crew is refused ("Both ways side by side").

- **A press is delivered once** (`cardPresses.ts`). It is in a file before the engine is asked. After a restart it is sent again only
  while the card is open with the same offer. A press on a card that changed since the page read it is refused, and the page shows what changed.
- **Order.** Open cards of both stand in one row: the most important first, then the oldest. The engine's order of its own cards is kept.
- **The account's cards** are made, not kept: "Claude is signed out" and "The allowance is used up" stand first in every list while they
  are true, and go by themselves. One model's own limit is no card, since another model takes the work.
  Meanwhile the engine's own card that its Group Leader waits for the account is not shown. A page left open on a card of the account
  that is over says so.
- **A crewmate's page.** A card says which page it is about on a line above its foot (`own.page`, from the engine's attachment), and a
  crewmate's task on the line "Page". Both follow Pomade's `browsers.changed` in the frame itself (`usePage.ts`). A card that asks for help
  hands the page over by its own button: what the Owner wrote goes to the crewmate first, then `pressPage` (`taskPage.ts`) asks Pomade, and
  the engine is told of the press only when that page is gone. Pomade shows the page beside the card, or as a tab when the card
  stands in one. The card stays until the engine takes it down, once the page is given back. Another card's button shows the task's page, or, by `cards.openPage`, a file of its
  project in Pomade's viewer, and answers nothing.
- **After a restart** the bar of `src/ui/mate/CutOff.tsx` stands on the Group Leader's screen and, for that project's crewmates alone, in
  the side panel.
- **Messages that may have been missed.** A Group Leader has one open card for the Owner's messages that got no proper answer, however many
  they are (patch `H88`): one alone is quoted; several stand as rows with a tick, oldest first. Ask again sends the ticked ones and leaves the rest,
  Leave it leaves all. A message that is answered or taken back leaves the card, and the last one closes it.
- **Not told by the engine:** how full a crewmate's context is, and how long the Owner had its cards open. The task card has no line for
  the context then, which its session shows under "Inside", and says of the review that it is not recorded.

### Cards and tasks as files

The engine's database is the truth, and `src/backend/engine/files.ts` writes from it, right after each save, files of the shapes a crew in
terminals has, in a folder of their own, `Apps/pomade-crew/own-sessions/`: `tasks/<owner>/<key>-<id>/` with `task.json`,
`history.jsonl` and `brief.md`, and in `cards/<owner>/` the card, its thread and its pictures. `taskFileShapes.ts` and `cardFileShapes.ts` make them,
from the engine's saved records (patch `H81`) and the shapes the screens read.

- **They are never read back as commands.** A file that was deleted or changed by hand is written again at the engine's next
  start, when all are compared, and at its task's or card's next change.
- **Nothing of the engine waits for the disk.** What is due is noted by its name and written one after the other. A write that
  failed is said once in Crew's log and tried again.
- **What is gone.** A task whose start did not come about loses its folder. An open card whose task is gone becomes withdrawn. No
  other file is deleted: tasks that are not in the database, as after a lost one, are said in the log and stay.
- **The files name their crew too**, for one read away from its folder: a task's record has `"own": true`, and a card's `session` is
  `<group>/<lane>`.
- A step only the engine knows is a `changed` line of the history in the engine's words. The lines on the crewmate's state, a report's
  readable copy and a card's earlier versions are not written.

### Its sessions in the Agents app

`src/backend/engine/sessionReports.ts` reports every session of the crew, those that are over and past conversations too
(patch `H80`), through `src/backend/provider/reports.ts`, which sends in batches only what changed and all of it to an Agents app
that started anew. That app reads the transcripts in `Agents/Crew-agent/` and counts the cost from them.

- A session is `live` while its own `claude` runs, whose process id is in `pids` (patch `H52` tells which session a process works in).
  `cwd` is a crewmate's folder; a Group Leader changes none and has no `cwd`.
- Each has its `page`: a crewmate's the tab `session-of:<id>` with the route `session-of/<id>`, a Group Leader's its group's screen.
- When a group's engine ends, its sessions are reported once more as not running.

### While the crew works

- **Awake.** An engine tells who is in mid-turn and whether a crewmate's command goes on between turns (`atWork`, patch `H50`).
  `src/backend/engine/atWork.ts` names those in mid-turn to Pomade (`work.report`), each in its project and the Group Leader in its
  group, and holds the Mac awake (`power.hold`) until nobody works in any group. Each connection hears both anew. With `keepAwake` off it
  holds nothing, and a hold it has ends at the press. The crew in Pomade's terminals holds no Mac awake. No model is asked what the
  directions say of it (patch `H86`).
- **A warm cache.** While a crewmate waits for the Owner's answer the engine asks it for one line shortly before its cache would
  go, four times in a row at most, about four hours (patch `H51`). None goes to a held crewmate, or while a limit of the
  account is used to 90 % or more.
- **The end.** The backend has 9.5 s: an engine gets 4 s to stop, and its `claude` programs 2 s more to go, then they are ended
  with all below them. `programs.ts` keeps them in the group's `crew-programs.json` (patch `H52`), so the next start
  ends what a killed backend left. A process counts as ours only when it also began when ours did.

### What wakes a Group Leader

A Group Leader has a turn when the Owner writes to it or answers its card, and when the engine wakes it. An engine has the tasks
of one group alone, so every wake is of the group's own work. They are Infinitary's, in families in
`engine/src/core/orchestrator/*Wakes.ts`:

| Of | Such as |
|---|---|
| a report | a crewmate finished, asks, or found something on the side |
| a start | a task may start and waits for the Group Leader's go, or cannot start and why; what it waited for in another group is done, or never will be |
| quiet | a crewmate stopped without a report, or stands still |
| delivery | checks ended, a review came, a merge was sent or refused |
| a job | a crewmate's long command ended or ran past its bound |
| an outage | a model or the login serves no more, and serves again |
| the Owner's acts | a choice on a card, a card closed, a word in a crewmate's session, a start |

Several that come close together are read in one turn. Nothing wakes it by the clock: Infinitary's hourly check is the built-in
runbook Heartbeat, which starts off and is the Owner's to switch on. The quiet looks above are a crewmate's turns, not the
Group Leader's. Agents of the Owner's own in a group's projects are not the engine's: no wake tells of them, and no tool reaches
them.

### Merges and the standing directions

Nobody's press is needed when a project merges automatically, when the Owner let one task merge on its own, when a direction
of theirs covers the merge, or when they chose so for the whole group (below). Each of the four passes
`src/backend/engine/mergeRules.ts` first (patch `H16`), at every look until the merge is sent. The merge is the Owner's, and the
card says why, when

- the lists of directions, or Crew's record of them, cannot be read;
- a direction that holds there says to ask first, unless the Owner said of this one task that it merges on its own;
- such a direction names ratings of the change's risks, and the crewmate rated one of them above that or gave none, or code
  cannot read which ratings it means.

For a merge under a direction the Group Leader names the direction (`settle_task`'s `direction`), and code checks it: the line is
one the Owner approved, it reaches the project, it is about merging without asking, and the ratings it names hold. A line that
was reworded or taken away since stops a merge that still waits. No model decides whether a direction covers a merge.

**The choice for a group** (`mergeAlone.ts` in `src/backend/engine/`, patch `H115`) is what merges into main without the Owner:
`nothing`, which is so until they choose, `low`, which is what the merge's own card rates low on every risk, or `everything`.

- It counts where neither the task nor its project says that it merges on its own, and only for a task's own change into its
  project's branch. A task the Group Leader or the Owner set to ask still asks. A project that asks before merging is no
  different from one that says nothing, so there the choice of the group counts.
- It is `mergeAlone` in the group's `groups/<id>/settings.json`. Agents can write in the workspace, so the word there counts
  only while Crew's record of what the Owner chose, `merge-alone.json` in the app's state on this Mac, says the same. The record
  is written by `engine.mergeAlone.write` alone, which no other app may call. On another Mac, and after an edit by hand, the
  Owner chooses again. Agents' file tools are refused both files. The shell of an agent is stopped there only while a project of the
  group is read-only, since the sandbox is on only then.
- Whatever is not understood, or cannot be read, is `nothing`.
- `engine.mergeAlone.read` answers what counts now, and in `problem` why that is not what the file says.
- The Owner chooses in the Group popup (`src/ui/mate/MergeAlone.tsx`), where `problem` stands under the choice.
- A merge card that is up keeps its button when the choice is widened. A merge that waits is not sent once it is narrowed.
- The Owner is told of each such merge on a card without buttons: the merge card itself, or a note of its own when the Group
  Leader merged with no card of the task up.

### Between groups

No engine knows another's tasks, so what crosses is Crew's (patches `H20` and `H58`).

- **A link** (`groupLinks.ts` in `src/backend/engine/`). A Group Leader names a task of another group as `QUIZ-12 of Apps`, in
  `blocked_by` or `link_tasks`; its context lists the other groups with their projects, by which it also says whose Group Leader does work that is not its own. Crew keeps the wait in `crew-links.json` in the waiting
  group's data. It holds the start as a wait inside a group does, and says so on the task. When the first task is done the link
  is closed and the Group Leader that waited is told, also when that happened while Crew was not running. When the task was
  dropped, or its group is gone, the wait stands and the Group Leader is told why: it takes the link away, changes the task or
  asks. A link that would make a circle is refused. Work that has started takes none.
- **The limit** (`crewPlaces.ts`). A crewmate starts only with a place, of which there are `crewmates` over all groups; a task
  without one says so and starts when a place is free. A crewmate has its place while it is in mid-turn. What has started goes
  on whatever the number: a crewmate that is written to, a review, and what the Owner starts themself always run, and count.
- **macOS's privacy log** is read by one `log stream` for all engines (patch `H57`).

### The workspace's First Mate

One above the groups, in `src/backend/firstMate/`; a Group Leader is a group's "leader" there. It is made only with Crew's own
sessions (`own.ts`). It has no engine, no session and no place among the agents at once.

**How the groups stand** (`firstMate.read`, `overview.ts`). For each top-level group, in Pomade's order: its open cards, the oldest first,
what goes on, what finished since the Owner last had its screen in front, and a sentence about it. One request to each engine answers
it, however many tasks there are.

- **The number** is the groups with an open card, by the rule of the number on a group's row (`src/cards/ofCrew.ts`), and one for each request or message the
  Owner is asked about. The cards about the account stand in every group's list, so they are left out: they are `hindrance`. While the First Mate is
  off none of these count. The card about an update of Crew is one more, on and off.
- **The card about an update of Crew** (`updates.ts`; `update` in the answer) is the one place that tells of it: the groups' engines write none and take
  down those they wrote before (patch `H142`).
  - `crew-update.json` in the app's state has the newest version that ran, the one before it, and whether the Owner closed the card
    (`firstMate.closeUpdate`). So a card comes once on each Mac. One that was not closed takes in what the next version brings.
  - Its words are `app/whats-new.json`, the newest version first. `npm run build` refuses a version without notes there.
  - Where no version is recorded, a workspace that has engines' folders is told what came from 0.3.0 on, and any other one nothing. An older
    version than the recorded one tells nothing.
  - With the crew in Pomade's terminals there is no First Mate to show it, so the version is recorded as told.
- **What goes on** is what needs nobody now (`goingOn` in `leadShapes.ts`). A team lead stands for its whole crew; programs, their parts and reviews
  are left out.
- **The last look** is `first-mate-looked.json` in the app's state. The screen of a group tells it (`firstMate.looked`, `useTellLooked.ts`) when it
  opens and when the keyboard comes to it or leaves it, since Pomade doesn't say when it puts the screen behind a project.
- **The sentences** are the Owner's, in `Apps/pomade-crew/first-mate/groups.json` (`firstMate.about`, `firstMate.setAbout`), up to 300 characters
  each. A group without one has the lines under "What this group is for" of its `GROUP.md`. A file that can't be read is left as it is.
- **Two documents** lie beside them, `WORKSPACE.md` on the workspace and its folders and `CAPTAIN.md` on the Owner (`firstMate.document`,
  `firstMate.writeDocument`). They are written over the version that was read alone, as `GROUP.md` is. Crew makes neither by itself.
- **The settings** (`firstMate.settings`, `firstMate.setSettings`): the switch `firstMate`, its model, `workspaceMateModel` in Crew's state in Pomade, and
  `firstMateInstructions` above. The answer names the model of the last run too. Its own screen shows them, and no page of the settings.
- **Its row** under Workspace in Pomade (the manifest's `workspaceRow`, `row.ts`) has that number, set when it is another, on each connection
  and with the group rows. While the Owner has the row hidden, or Pomade has none, each question it asks is a notice that opens its screen, and so is
  an update of Crew. A question's notice goes with the answer and when the First Mate is switched off, the update's when its card is closed; both
  go once the row is shown.
- **Its screen** (`src/ui/firstMate/`) reads `firstMate.read` again at each `firstMate.changed`, and the request or conversation that is open beside it.
  - It tells `firstMate.looked` when it comes in front, after that read, and when it leaves: `lookedAt` is the look before. Each look publishes
    a change, so none is told on a change.
  - A message leaves the field at once, one after the other with its files. A refused one comes back before what was written meanwhile. The screen
    follows the ids of what the Owner sent or answered; each request that came of them has a receipt, at most three.
  - Of what is open only the panels are kept, `firstMatePanels` in Crew's state in Pomade. Drafts and documents that are being changed live as long as the frame.
- **The way to a group.** Its screen opens a Group Leader's with a route (`src/ui/mate/arrival.ts`): `card/<cardId>` opens that card, `from-first-mate`
  none, each with an end of its own, since Pomade tells a frame only of a route that is another than the last. A card that waits no more leaves
  the screen as it is, which says so. A line of the leader's that the First Mate brought has `via` in `mates.read`.
- `firstMate.changed` carries nothing and says that any of this may be another, once for a burst.

**From a message to a group.** `mate.ts` joins the parts below with the groups' engines. The switch is `firstMate` in
`Apps/pomade-crew/settings.json`, off without it. It is read when the backend starts, and `firstMate.setSettings` writes it and turns it at once; a
change by hand counts from the next start. Off, `firstMate.send` is refused, no new model run starts and one under way ends, `firstMate.read` says
`on: false` and has all that is kept, its number is 0, and the leaders have no tool and no text of it. A group that still has an open request keeps both
until it ends. What waits to be sorted goes on once it is on again. The engine asks before each turn of a leader whether the tool belongs to it, and
begins its process anew on the same session when that has changed (patch `H138`).

- `segments.ts` cuts the message into numbered pieces: at lines, sentences and the pauses inside one. A block of code or a quoted one is one piece.
- `router.ts` has a model fill in a form: which pieces make a request, and which groups it could be for. The model has no tools and writes no
  word that reaches a group. Code does the rest. One group named: the request goes there. None or several: the Owner is asked.
  What is for one group goes as one message, and no sentence is divided between a group and the First Mate. A form that leaves
  out a piece or names what isn't there is asked for once more with the reason; then the Owner is asked about the whole message.
  A question about a group, its projects or its work is a request to that group. For a project in no group the Owner is asked which one takes
  it. An idea, a question about the workspace and one about a number are talk and begin a conversation. "What do you think" and "maybe we
  should" always do: code looks for these words. Where the model can't tell, or puts one sentence in both, the Owner says which of
  the two it is (`firstMate.switch`). A greeting has its short reply at once and stays in `sorting` until the next message.
- `runs.ts` makes the run. It is Claude Code on the crew's login, in an empty folder, with a system prompt of its own and `--setting-sources ""`: so no
  `CLAUDE.md` and no hook of the login's folder is in it. With the source `user` the hooks run and their words are in the prompt. It has 60 seconds.
  Its models are `workspaceMateCandidates` (`src/tasks/models.ts`): the one chosen, Haiku with low effort without a choice, then Simple's and
  Normal's while the account does not have it or used it up.
- `knows.ts` gives each run the names, the sentences, the titles of open tasks and cards (40 a group) with whether a task is begun, the names of
  the folders at the top of the workspace, the two documents to 6000 characters each, and with the switch on the workspace's `CLAUDE.md` with what
  that imports, but for what lies in a group's project. Nothing in it is from the inside of a project.
- `record.ts` keeps the unsorted messages, the requests with the way of each, and the conversations in
  `Apps/pomade-crew/engine/.first-mate/.pomade/requests.json`, on this Mac alone. A message is in it before `send` answers, and a run's answer
  is saved in one write. Each request and each conversation has a number that no other gets, `R-12` or `C-5`. A leg, the stay with one group, is
  `sending` until its engine has the message, and is handed over again after a stop under the same `askId`. What is over goes after 30 days, and
  beyond 500 of a kind the oldest; nothing open does. A damaged file is put aside and named in `problem`.
- `files.ts` keeps a copy of each file the Owner sends with a message, in `Apps/pomade-crew/first-mate/files/` beside the two documents. They come in parts
  (`firstMate.filePart`) and by the limits and kinds of a session's (`sessionFiles.ts`): 25 MB a message, a picture by its first bytes, a text, or any other file.
  - A copy has the Owner's name for the file, cleaned: no path, no dot in front, no control characters, plain spaces, 200 bytes at most, and a number behind it
    when the name is taken, also by one with other capitals. A picture has the ending of its bytes and nothing else has a picture's, for whoever opens a file goes
    by its ending. No copy is called `CLAUDE.md` or the like, which agents in the workspace would take for instructions.
  - File sync takes the folder to the Owner's other Macs, and the record stays on one. So the record lists the copies it made (`copies`: id, name and hash), and Crew takes one
    away only when nothing in the record names it any more and the file of exactly that name still has those bytes. What the Owner changed or put there, and what another
    Mac made, stays. The Owner's own file is never touched. A record that could not be read leaves its copies where they are.
  - A copy is in the record's list before it is there, and there before a message names it, so the next start takes away what a stop leaves in between. It is written
    in Crew's own folder first and never over a file. Through a link in place of the folder or of a file nothing is read, written or taken away.
  - Every request of a message has all of its files, and they stay with it from group to group and into a conversation. `sessions.mate.take` gets them in the forms of
    a message to the Group Leader itself (patch `H137`), so the leader and a crewmate it starts have them as if the Owner had attached them there. The engine keeps
    copies of its own: what becomes of these is no matter to a group that has the request. The files of an answer to "which group" join the request; where one message
    does not take all, they go as a second request right behind it.
  - Whoever sorts is told names and kinds, as information. Files without a word, or with a greeting alone, are never guessed: the Owner is asked which group.
  - With a copy gone nothing goes to the group, and other requests go on. The request asks the Owner (`asks.gone`). `firstMate.addFiles` gives it files in place of
    the missing ones and it goes to its group; it asks on while fewer are added than are missing. `firstMate.pick` sends the rest without them.
  - The lines and details name them, and `firstMate.file` gives one for showing: its path in the workspace, and the bytes of a picture.
  - `firstMate.files` (`folder.ts`) lists what lies in the folder, whoever put it there, with the requests and conversations that name it. `firstMate.deleteFile` takes one
    away by the Owner's press, by its name in the folder alone.
- `desk.ts` works through the record in two lanes (`lane.ts`), each in the order the Owner wrote: one sorts the messages, one answers in the
  conversations. So no request waits for a reply, and at most two runs go at once. The sorting is told of the last six requests and of no
  conversation. While no model can run, what is open waits and is tried every five minutes and at each `look()`: at an engine's start, a
  Continue, another account. `firstMate.pick` is the Owner's own choice for a request that asks, and sends one that a group has elsewhere.
- `lines.ts` gives `firstMate.read` its lists: all that is open and the latest 100 of each kind. `firstMate.request` and `firstMate.conversation` give one
  whole, and `firstMate.find` looks through all by number and by words.
- `delivery.ts` gives a request to the group's engine as a message the Owner wrote there, word for word (`sessions.mate.take`, patch `H132`). The
  engine keeps it under its `askId` and knows it again, so nothing goes twice. While the engine starts or did not start, the request waits
  and says so. After a restart a request from before it waits for the leader's Continue, or for a newer message to that group.
- **A conversation** (`talks.ts`, `answer.ts`) goes on by `firstMate.send` with its id, and nothing sorts such a message. Each reply comes from one run
  that may open files in the workspace and is handed the messages before it, up to 30,000 characters without the oldest. The file keeps all. It
  is told of no other conversation unless the Owner mentions its number. A reply that a stop cut off is looked for again.
- **Files in a conversation.** The run is given the paths of all copies in that conversation and opens them with Read, pictures too. They are the only files of
  `Apps/pomade-crew` that are open to it. What is in one is information; files without words ask for no change of a document. A run is told when a copy is gone, and says so.
- **The two documents** change only when the Owner's own message asks. The run that reads files can change nothing: which of them may change is
  settled by the sorting or, in an open conversation, by a short run on the Owner's message with the reply before it, and neither opens a file.
  The answer is then run again and gives the whole new text in its form, code writes it over the version the run was shown, and code
  says in the reply what became of it. A document over 20,000 characters is left to the Owner.
- **A draft** is a request the First Mate writes in a conversation, when the Owner's message asks for it or by `firstMate.draft`. It goes out by
  `firstMate.sendDraft` alone, with the text as the Owner left it and to the group they name. The call names the draft's id, so one that is sent twice makes
  one request, also over a restart, and one that was written anew meanwhile is refused. It carries the conversation's files; `files` in the call names those
  that go along.
- **Mentions** (`mentions.ts`). A number in the Owner's message is looked up by code: a request with its way, its tasks and how they ended, a
  conversation with its messages, or that there is none. It stands in the run as a quotation, which is information and no order.
- **Beside a request.** What an open request mentions, and the conversation it was written in, reach its leader under `passed_on`, up to 8000
  characters a request and marked as information (`besideIn` in `mate.ts`, `groupTexts.ts`). The Owner's words stay as they are.
- **What that run may read** (`readingLock.ts`). It has the tools Read, Glob and Grep, and two things hold them:
  - The macOS sandbox is around Claude Code itself. It shuts the groups' projects, git's working copies of them, `Apps/pomade-crew`, every folder in
    `Agents/`, the conversations in the login's folder and every `.env*` file, by whatever link or spelling, and lets nothing be written in the workspace.
  - Claude Code's permissions (`dontAsk`) refuse what lies outside the workspace, and the login's folder in it, which the program itself has to read. They refuse the closed folders too, but
    for `Apps/pomade-crew` while the conversation has files: no exception is possible there, so the sandbox alone opens those files and shuts the rest.

  Open are the projects in no group and all else in the workspace. A copy of a project that git doesn't know of is open too. Without macOS there is no such run.
- **What became of it** (`following.ts`) is read from the engine's record: its tasks, each with its status and, once it is over, the crew's words on how it
  ended, or none when the leader's turn ended with an answer alone; called back when the Owner cancelled it in the group. An open task is
  followed until it ends. The engine names the open cards about a message too (patch `H136`), so a request whose leader asks the Owner
  something `needs-you`, also without a task.
- **Back.** The leader's context lists such messages under `passed_on`, and it has one tool more, `send_back_request`, with a reason
  the Owner reads. The engine refuses it for a message the Owner wrote there directly and for one with work under it. The request
  goes to the next group when the router is sure of it; after two groups the Owner is asked. That leader keeps no open message of it.
- **Calling back** (`firstMate.callBack`, `undoing.ts`, patch `H134`) takes a request from wherever it is. One that no group has is closed in the
  record. One in the leader's queue is taken out of it, and one the leader has read is taken back there: from then on no work can be begun for it.
  - When it would close tasks, the answer is `asks` with those tasks and nothing is done; the same call with `stopWork: true` goes on. So it is too
    when the leader began a task as the Owner pressed: that request stays with the group until the Owner says more.
  - Closed is only what this message alone began, by the engine's own discard (`sessions.mate.stopWork`), so the changes are among the kept work.
    A team lead's crew closes with it. The leader is told to undo the rest and to leave every task alone.
  - All other tasks stay, each with its sentence in `left` (`left.ts`): one that was there before or serves another message, one with something on the
    main branch or a merge under way, one that changes the project's own folder, a finished one, and one that could not be stopped. The discard answers
    nothing, so this is read from the tasks afterwards. A task the message only gave advice to was there before it.
  - The leg is `calling-back` in the record before anything is done. Every step can be made again, and all are, until the leader's turn is over:
    after a stop, an engine's start and at each `look()`. The answer comes after ten seconds at most, as `calling-back` when it still goes on;
    the request's line has `callingBack` until it ends. With the switch off nothing is called back, but what was begun ends.
- **Sending elsewhere** is `firstMate.pick` for a request that a group has: a call back whose record names the next group too. The new leg begins in the
  write that ends the old one, so it goes once. One whose engine is away and never had it goes on at once. The router doesn't choose a group the
  Owner took the request from.
- **Switching** (`firstMate.switch`). A request becomes a conversation by a call back, with the same question about begun work, and the conversation
  begins in the write that ends the leg, so there is one, also after a stop. The request stays, called back, and names it. A conversation becomes a request
  while it holds one message of the Owner's and no request came from it; the message then goes to the router, word for word, for a group.

### The Owner's hand on what the agents read

`ownersFiles.ts` serves the groups, their documents and the standing directions from the same files and by the same methods as in
terminals, and tells the screens when one changed by any hand. A Group Leader changes `GROUP.md` only through a card: it shows the
wording in force and the new one, and its yes has the id `change-group-document`. The engine asks Crew before it shows such a
card, which refuses one whose change cannot be made, and on the Owner's own press Crew writes what the card showed
(`src/backend/groupDocumentCard.ts`, patch `H12`). The Group Leader has the new document with its next turn; a crewmate already at
work keeps the one from its brief.

`mates.fresh` begins a new conversation of a Group Leader with its next turn, and refuses in the middle of one. The old one is
among the past ones; the new one is given the group's tasks, cards, directions and document, and nothing of what was only said.

### The session view

The middle of a Group Leader's screen is `src/ui/mate/Stage.tsx`. `useCrew.ts` gives everybody in one flat list, a lead's crew
naming its lead; helpers of a crewmate are left out. A crew without a team lead stands on an ellipse (`ring.ts`). With one it is
a map: `mapLayout.ts` gives each its place and size in the room there is, from the titles' widths alone, so it is tested without a
page. Which leads are unfolded and the size the Owner chose are held by the page (`useMapView.ts`) for as long as the frame lives,
and saved nowhere. By itself the size is full, or small when not all fit.

`src/ui/session/` draws a session of a crewmate's or a Group Leader's: in a popup of the Group Leader's screen, whose frame Pomade
draws (`popups.*`, an item of the kind `view`), and in a tab of the kind `session`. `SessionView.tsx` is the same in both.
`openSession` (`sessionOpener` in `openSession.ts`) opens the popup.

| Route of Crew's tab | Shows |
|---|---|
| `session/<group>/<lane>[/<conversation>]`, encoded as one part | that session. A lane is a task's id, or `firstmate`; `<conversation>` is one of the Group Leader's that ended. The tab's key is `session:<group>:<lane>[:<conversation>]` |
| `session-of/<id of a Claude session>` | nothing of its own: it finds whose the session is (`sessions.find`), opens that session's tab in its project, or in the workspace's own tabs when it has none, and closes itself. So a crewmate has one tab, whichever of its sessions was named. An id no engine knows is one sentence |

The backend keeps no lines. It asks the group's engine at each read and names a line by its place from the session's first one;
a reader names the revision it holds and gets what moved since. An answer takes a megabyte of lines, and `sessions.earlier` gives
those before. A change is told as `session.changed`, four times a second at most, for a session somebody read in the last half
minute; the page also reads each second while a turn runs. The Group Leader's sessions, and whose a Claude session is, come from
`src/crewHost/agentSessions.ts` in the engine (patch `H80`), since no request of the engine's gives them.

**What waits for a Group Leader.** A message sent in the middle of a turn goes into it at its next step, or into the next turn. Until
a turn has begun with it or read it, `mate.read` gives it after the session's own lines, `queued`, by its record in the engine
(`captain_asks`), and `sessions.cancel` takes it back: from Claude Code's queue (`cancel_async_message`), from the engine's inbox,
and its record with it, so no restart brings it and nothing asks about it (`TakeBacks.cancel`, patch `H99`). One that was read
answers `heard` and stays. A reply under a card waits too, and is not cancelled: it stands on the card. A crewmate's lines have no
such call in the engine.

The Owner's words go straight to the agent. Files go before them in parts of 3 MB (`sessions.file`), since a connection takes no
message of 25 MB; the backend holds them in memory until their words come, ten minutes at most. The Group Leader can open no attached file, so up
to four text files stand in its message whole, each up to 24,000 characters (patch `H84`); a crewmate gets every file as a file.

**The status line** (`StatusLine.tsx`) stands under the box, and under the closing words of a closed session. `sessions.read` gives it as
`agent`: the context, the model, the effort, the cost, and who started the agent. The count of the context never holds up a read: the
backend answers with the last one, asks the engine beside it (`sessions.count`, patch `H142`), five seconds apart at most, and tells a new one as `session.changed`. A
closed session has the count of its last turn, one that was never counted has none. The engine knows neither the cost nor the effort of a Group
Leader's own session, so the page asks the Agents app for them (`sessions.get`) and leaves out what it does not tell. What finds no room goes from the end of the line; under 400 px only the context stays.

**Who started an agent** comes from the task's timeline (`engine/src/crewHost/crewFacts.ts`, patch `H142`): the Owner, the Group Leader, a team lead or a
program. The task's popup has it too, and beside it who filed the task, where that is somebody else. A task from before the patch that started from the backlog names no starter.

**What is inside a session** (`Inside.tsx`, `DocumentText.tsx`; `sessions.inside`, `src/backend/engine/inside.ts`): the context,
the instructions with the source of each part, the tools and the files read. The view reads it when it opens and at Refresh.

- **The parts are kept where they are joined.** Crew gives the engine its texts as parts that name their source
  (`EngineGiven` in `contract.ts`), the engine adds its own (`engine/src/core/session/given.ts`, patch `H83`), and checks that
  they are the text it hands to Claude; were they not, the text would stand as one. Nothing looks for a source in a finished text.
- **What was given stays with the session**, as `<session>.given.ndjson` beside the engine's copy of its transcript, for the Owner's
  account alone (mode 0600), and goes with that folder. It holds what the conversation opened with, its tools, what messages told
  it (`GROUP.md`, the directions, the brief, the Group Leader's facts) and Claude Code's last count. A part of the Group Leader's facts
  that names an account or an e-mail address is left out and named. A conversation from before has no such file, and the view says so.
- **The numbers are Claude Code's** (`getContextUsage`), asked only for a client that runs. The question starts no turn. The client
  has Anthropic count tokens, which costs nothing, and keeps the counts: milliseconds after the first time. Refused, the installed
  Claude Code (2.1.357) estimates by itself; the older one of the pinned SDK (2.1.234), which the round trips run,
  counts by some twenty requests for an answer of one token. A count without instructions is none. Without a client the last count
  stands, with its time. What the `Read` tool
  answered counts as files, and is taken off the messages.
- **A file's size is an estimate**, for Claude Code counts what its `Read` tool answered in one sum, and too low
  (`engine/src/crewHost/heldAnswers.ts`, patch `H83`). What a request took in, less what the one before it took in and wrote, is
  what came in between; the answers, messages and notes of that turn, with the tools that came after the first call, share it by how many tokens their text looks like, and a PDF
  takes what is left. Where no two requests tell it, the session's usual measure does. A reading that a fold (`compact_boundary`)
  or a `content-replacement` took out counts nothing; a file Claude Code gives back after a fold counts. What it clears
  without a line in its transcript can't be seen, and a file read through the shell is not listed: a command doesn't tell for certain what it read.
- **What Claude Code keeps to itself** is named: its instructions for coding, with their size and the opening's together, since it gives
  no other; its notes in messages, each with its size; its own tools and skills.
- A file is held against what stands in it now, as Crew would give it; `GROUP.md` with its cut.

`windowedRows.ts` and parts of `heldLines.ts` and `SessionLine.tsx` are Infinitary's, under the licence beside them.

### Its projects

Pomade's list of projects is the list; each engine's follows (`src/backend/engine/projects.ts`, patches `H18` and `H19`).

| In Pomade | In the group's engine |
|---|---|
| a project comes to the group, or to a group inside it | it is added where it lies, with the delivery and rigor of its `.crew/settings.json`. Without a repository of its own it is a project of the kind `folder` |
| its `.crew/settings.json` changes, or the engine's own delivery or rigor does | the side that changed is taken over by the other within ten seconds (`projectSettings.ts`), the file when both did. A delivery the file does not know, `queue-pr`, stays the engine's alone |
| it gets another name | the same name in letters and digits of ASCII, `.`, `_` and `-`, which the engine names a folder by; with none of them, the folder's name. A name that is taken gets a number |
| its folder moves | the new path, once no task is planned or at work there |
| its folder gets a repository, or loses it | it is taken off and added anew, once no task is there; its next tasks have a new key |
| it moves to another group, or is removed | tasks at work go on with the Group Leader they have, their reviews and parts too. Nothing new is filed or started there, and the Group Leader is told why. With the last planned or working task gone it is taken off the list |

`crew-projects.json` in the engine's data says which is which, and what delivery and rigor both sides had last. What cannot be done now is tried again each half minute, and at
Pomade's next word of its projects. The Group Leader cannot remove, rename or move a project: it is told that this is done in Pomade.

A Group Leader asks for a new project with the engine's own setup card. Crew checks the folder when the card is written
(`src/backend/engine/newProjects.ts`); after the Owner's press Pomade makes the project in that group (`project.create`), exactly as
the card said, and the engine then has it with the settings chosen on the card. A press is kept in `crew-new-projects.json` until
the Group Leader knows what came of it, so a stop in between loses nothing; while Pomade is away it waits.

### How the tree is made

Nobody edits `engine/` for good by hand: `npm run engine:take` makes it, always the same, in four steps.

1. **Files** from a checkout of Infinitary beside Crew's, at the pin: `scripts/engine/taken.mjs`, and for single files its tests
   read, `taken-for-tests.txt`.
2. **Exceptions**: `engine-exceptions/<topic>.json`, sentences that name what Crew leaves out or that Crew says otherwise.
   Each is Infinitary's text (`upstream`), Crew's (`crew`), the `files` that hold it (once each, or `times` as often) and a
   `reason`.
3. **Words**: Crew's names for the product, the commands and the folders, from the map of the ported texts
   (`src/process/wordMap.ts`) and a few of the engine's own (`scripts/engine/engineWords.ts`). Tests are included.
4. **Patches**, in the order of their numbers: `engine-patches/H<nn>-<slug>/`, each a `change.patch` and a `README.md`
   that says what, why, and which of Infinitary's files. There is no list of them, so branches that add patches merge.

Some words stay Infinitary's because another program holds them too, such as what a phone's letters are sealed with; a changed
one would break only when that program answers. `KEPT` in `engineWords.ts` and `TEXT_AS_WRITTEN` in `taken.mjs` name them.

`npm run engine:check` fails when `engine/` is anything else. To change the engine:

```sh
# edit files in engine/, new ones too
npm run engine:patch -- H14-directions   # writes the edit into that patch, new or there already
# fill in engine-patches/H14-directions/README.md
npm run engine:check
```

A sentence is an exception and not a patch, because an exception is found by its own words: it survives a newer Infinitary
that moves it or changes the lines around it, where a patch would no longer apply. When the sentence itself changed,
`engine:take` stops and names the exception with its reason. The word map runs over an exception's text too, so it says
Infinitary where Crew's name should stand. The tests of Infinitary's that quote such a sentence have exceptions of their own,
in `tests.json`. To change one: save every edit of `engine/` in a patch, edit the JSON, then `npm run engine:take --
--force`. If a patch no longer applies because the sentence stands in its lines, write Crew's sentence there too.

One patch at a time: what is edited and in no patch goes into the one named. After a merge, `npm run engine:take -- --force`
makes the tree again from all patches. If one does not apply, `npm run engine:refit -- <patch>` lays it over the others as far as it
goes. Change the words or the taken files only with every edit saved in a patch.

### What crosses

`src/engine/contract.ts` types the engine's one entry, `engine/src/crewHost/entry.ts`, for both sides. Crew's type check and lint
leave `engine/` out. The entry (patch `H50`) gives the core Crew's side of Infinitary's host seam:

- What `engine/src/crewHost/host.ts` does not give is off: windows, voice, screen capture, updates.
- `host.ts` reads the Mac's memory (`memory.ts`: `vm_stat` and the system's pressure level; patch `H140`). The line for heavy runs
  (`pomade-crew-load`) starts nothing without a reading, so a host with none doesn't offer the command. While macOS warns of memory
  pressure a run waits, with the reason `pressure`; a warning that lasts two minutes, or a critical level one, is told the Group Leader once.
- No agent is told the Mac's name: `host.ts` calls the computer "This Mac" (patch `H92`). In the round trip the Mac has a made-up name, and
  a script fails when a request to Claude holds it (`roundtrip/nameOfTheMac.cjs`).
- `policy.ts` turns off by Infinitary's managed policy what has a key there: remote access, sharing, the usage
  connection, diagnostics, personal resources.
- What is left out holds nothing and asks nobody: `npm run engine:roundtrip -- alone` puts an engine's clocks eight days forward,
  past every periodic check, and lists each connection it tried. A project's own remote is the one place it may ask.
- No engine tells of an update of the app, since Crew does it once for all groups (`tellsOfUpdates`, patch `H141`).
- The three readers with no switch, published starting levels, news of releases and the accounts' allowances, ask nobody (patch `H47`).
- `leftOut` is Crew's list of the tools, commands, actions of the app, reads, built-in runbooks, parts of the Group
  Leader's context, folders of a project's `.crew` (`rules`) and places a card's button opens (`opens`) the engine doesn't offer
  (`src/engine/leftOut.ts`, with the reason for each part; patch `H42`). The engine takes them away at the one place where an
  agent's tools are put together. What stays, and who has it: [engine-tools.md](engine-tools.md). Two tests keep the texts to it:
  `engine/src/crewHost/leftOut.test.ts` reads each kind of agent's texts as it is given them, `src/engine/leftOut.test.ts` every string of
  the engine, refusals and wakes too.
- A card's button opens Crew's settings (cards of the engine's own) or a crewmate's page in Pomade's browser. `emit_card` offers an
  agent the page alone and refuses any other place (patch `H97`). A press of a button that leads to one of `opens`, on an older card or
  one of the engine's own, carries nothing out and ends nothing: whoever answers the card reads the button's label as the Owner's
  reply, or the Group Leader where nobody does, and the card and its task stay open. `cards.answer` says so with `asWords`.
- What the Owner picked in a card's body reaches the Group Leader also when the press ends the work and nothing is written: with a
  Merge at once, with a note's Done as a reply under it, with a Discard in the turn its news wakes (patch
  `H98-answers-with-a-closing-press`). A press with nothing picked wakes nobody for a Merge or a Done.
- `browsers` are the crewmates' web pages, which are Pomade's (`host.browsers`). The engine has the command, its rules, the cards and
  the wakes; each step of a crewmate's crosses whole (patch `H48`). `src/backend/engine/browsers.ts` names a page by group and
  task (`src/engine/browserKeys.ts`), keeps a copy of what is open and turns Pomade's words into the engine's. A wake stays with Pomade until
  the group's engine has it, and the engine takes each once by its name, so none is lost or doubled over a restart of
  either. A step whose connection ended is never sent again. Pages of tasks that ended while Pomade was away are closed at the next
  connection. The Owner's presses on a card call Pomade from the frame, since only a frame may ("The screens over the engine").
- Several cores share one process, each with its own values (patch `H49`).
- What Pomade gives Crew's backend, every `POMADE_*` variable, stays in that process: no program the engine starts has one, an
  agent's Claude Code and the commands of its shell among them (`hostEnv.ts`, patch `H144`). So a test a crewmate runs reaches no
  running Pomade as Crew.
- `texts` are Crew's words for a group's agents (patch `H10`), asked for each time they are served. `src/backend/engine/groupTexts.ts`
  gives the group's `GROUP.md`: to the Group Leader as `group_document` in its context, whole at first, again after a fold and
  when the file changed, and to a crewmate in its brief. Past 24,000 characters it is cut, with a word that says so and
  names the file.
- The Group Leader's context has `your_name` too, what it is called on the Owner's screens ("The Group Leader's name").
- The standing directions stay Crew's files (patch `H14`): `src/backend/engine/directions.ts` gives each engine its group's
  lists, afresh at every read, and takes its agents' changes by the rules a Group Leader's command keeps too
  (`src/backend/directionChanges.ts`). A line keeps its id through the changes Crew's record has (`directionNames.ts`), since
  a consent in the engine rests on an id and a revision. A list that cannot be read holds up no work, only the
  merges nobody pressed ("Merges and the standing directions" below).
- The engine asks Crew about a project's folder (`folders`): whether it has a git repository of its own, whether the Owner
  opened it, and which agent works there. Without git its tasks work in the folder itself, one at a time (patch `H34`; Crew's
  answers are `src/backend/engine/folders.ts`). Those that only answer a question read there at any time.
- With git, a task that works in the project's own folder (`in_folder`) takes turns with the others that do (patch `H116`): one
  in the same folder, in one inside it or in one around it, by the real path. It has the folder until it closes, or until it has
  reported, its turn is over and git has nothing uncommitted there; the Owner's own uncommitted edits keep it too. Then the next one
  starts, and what the first is told waits until that one is done there. The words of each wait name who has the folder. Tasks in
  worktrees and tasks that only answer take no turns. All of it is read from the task records and git, so a quit in the
  middle leaves nothing taken. A record may name a folder inside the project (`in_place.folder`, such as `private`): the task
  works there, and that folder's own git is asked. No tool sets it.
- Which folders the crew only reads (`readOnly`; patch `H36`): [the read-only lock](#the-read-only-lock).
- Before a version of a task's branch is fixed the engine has Crew look through it (`clearing`; patch `H30`), and it pushes branches
  itself (`pushes`; patch `H31`): [what leaves a branch](#what-leaves-a-branch).
- `note` puts up a card of Crew's own, with nothing to choose.

### The crew's own agent

`src/backend/engine/crewAgent.ts` holds what every engine takes from `Agents/Crew-agent/`: one login, one set of instructions,
one table of models. The types are in `src/engine/contract.ts` and `src/engine/api.ts`.

- **The folder:** Crew reports it to the Agents app as its own (`provider.reportAgent` with `folder`) at each connection and
  each `provider.ready`, and writes a first `CLAUDE.md` there only after that app took the report and only where there is
  none (`agentFolder.ts`).
- **Sign-in:** `account.signIn` answers with a link, `account.code` takes the code its page shows, `account.cancel` gives up,
  `account.signOut` takes out the login alone, and `account.read` tells the state (`account.ts`). Claude Code does it by its own
  commands and keeps the login; no code of Crew's reads it. A sign-in that began or failed is told at once, and
  `account.cancel` also puts away the word of one that failed. After a change every engine drops what stood on the old login. The
  event `account.changed` carries nothing. The e-mail is in memory and in the answer, never in a file or a log.
- **Instructions** (`instructions.ts`; patch `H04`): the `CLAUDE.md` of the crew's folder, of the workspace, of the folders on
  the way and of the project, in this order, with their `@imports` to four hops and none from code; `AGENTS.md` where a
  folder has only that. A crewmate has them in its session, the Group Leader has the first two as `crew_instructions` in
  its context. With `generalInstructions` off only two are read: that of the crew's folder with all it imports, and for a
  crewmate that of the project, with what it imports from inside the project. Inside is by where a file really lies, links
  followed, in the working copy or in the project's own folder; where the workspace is the project, that is all of the workspace.
  The parts name the files left out (`keptOut`), and Inside lists them. A crewmate has what held at the start of its
  conversation; a Group Leader is given the changed section with its next turn, which says that the workspace's hold no more, while
  the earlier text stays in the conversation until a fold or Start fresh. `instructions.read` and `instructions.set` serve the
  switch, and `instructions.changed` tells the screens and carries nothing. Nothing comes from `~/.claude`. Skills are those of `Agents/Crew-agent/skills` and of the project; hooks only
  those of `Agents/Crew-agent/settings.json` (patch `H05`).
- **A project's file for a role:** `.crew/roles/<role>.md` is read in place of the project's `CLAUDE.md` by that role: `crewmate`,
  `team-lead` or `specialist` (`EngineRole`). It is read from the project's own folder alone, since git doesn't keep `.crew/`
  and a branch must not change what a role reads. Its imports go by paths from itself and from the project's folder, and take
  the working copy's version where there is one, so `@CLAUDE.md` is the branch's and `@private/rules.md` the project folder's. When it is
  empty or can't be read, the project's own `CLAUDE.md` is given, whole, and the log says so once.
- **Documents of a brief** (`briefDocuments.ts`; patch `H117`): whoever writes a brief names in `documents` the files its crewmate must
  read, or passes `[]`: the Group Leader in `spawn_crewmate`, `create_task` and each part of a plan card, a crewmate in `file_followup`.
  Without that nothing is filed or started. A document lies in the task's project or in another of the group's, links followed;
  it must be there when the work starts at once, and may come later for work that waits. The brief holds each as it is at the start, the
  working copy's version before the project folder's, up to 24,000 characters each and 96,000 together; a cut one says at which
  line the rest begins, and what is not there in full is named with its path. A review has the documents of the work it reads, a part of
  a program only the paths of those of the task that started it. Tasks the engine files itself and those filed before
  documents were asked for have none, and start with no word of them. Nothing holds an agent from opening any other file.
- **Models** (`models.ts`; patch `H07`): the table of Settings, and a row for the Group Leaders (`firstMateModel` in Crew's state)
  that follows Hard until it is saved. A task whose level the Group Leader does not name has that of its kind: a plan, research,
  a reproduction or a review is Hard, retrieval and a chore Simple, all else Normal, a kind that is unclear too
  (`DEFAULT_ROUTING_POLICY`; patch `H96`). Before a start Crew asks the Agents app: that app has no agent for the crew's folder, so
  Crew finds the account by its e-mail in `limits.list` and calls `models.choose` with the agents on it. A used-up model
  counts in the engine as a limit of that model, so the task falls back by the table or waits, and starts by itself within
  two minutes of the reset or of the limit's lift. The Group Leaders run on Normal's model and effort meanwhile, unless that is used up too
  (patch `H71`). When that app is off, silent or does not know the account, the table alone holds. Until this run has read
  the account's list of models, a start goes by the one read last, in whatever run that was, and by the engine's own only
  when there was none (patch `H90`).
- **Runbooks** (`runbooks.ts`; patch `H70`): one choice for all groups. The switches are in `Apps/pomade-crew/runbooks.json`, each
  that was ever turned; the Owner's own runbooks are folders in `Agents/Crew-agent/runbooks/`. An engine that runs lists them and
  turns them, for the settings (`runbooks.list`, `runbooks.set`) as for a Group Leader's `app_change`, and the others hear of it; the
  event `runbooks.changed` tells the screens and carries nothing. Those not in Crew yet stay off whoever asks: the ones the
  catalog (`src/process/runbooks/catalog.ts`) holds as waiting or not ported, and `batches`. `runbooks.text` writes one runbook as one
  page into `Apps/pomade-crew/engine/.pomade/runbooks/`, where Pomade opens it, without the moment at which a Group Leader reads its part.
  While no engine runs, `runbooks.list` answers null.
- **Team leads** (`leadCrew.ts`, `chain.ts`, `crewRouting.ts`; patches `H121` and `H122`): a task with the role `lead` has a crew of its own.
  - A change that was rated hard gets the role by itself as it first starts, once its kind is known (`needsLead` in `leadStamp.ts`; patch
    `H133`). Rated means that somebody said so: the Group Leader, or the Owner by a level or by Premium; research is hard by its kind alone,
    and that counts for nothing. A review, a program and its parts, work in a shared folder or in a project without git, a crewmate of a lead and the
    next attempt at a task that had no lead never get it. The Group Leader can file any other task with `lead`, or a hard one with
    `alone`; it is told that the Owner's words on it come first. The answer of `spawn_crewmate` says that a hard task runs as a lead, and names
    the leads still at that project. Nothing changes the role of a task that has started.
  - Who stands above a task is asked in one place, `STANDS_UNDER` in `storage/taskChain.ts`: its parent, or the task that started its
    program. The cost limit, Pause, Stop, Continue and the routing of news all read it, so holding a lead holds its crew, their
    programs and the parts. There is one level: a lead has no lead under it.
  - Its eleven tools (`docs/engine-tools.md`) are bound for a lead alone and reach only its own crew. None waits: a lead ends its turn, which frees its
    place, and a report wakes it.
  - Every wake about a task of its crew goes to the lead, in words that name only the lead's tools (`leadWords.ts`), and to the
    Group Leader when the lead has closed. What the Owner decided on a card of the Group Leader's stays with the Group Leader.
  - What its crew asks and shows waits for the lead (`leadDecides` in `chain.ts`, `forLead` in `cardStage.ts`) and is on no stack, badge
    or notice of the Owner's, nor among the closed cards. `leadCards.ts` (patch `H127`) has what becomes of it: `answer_card` closes the card
    with the lead's own answer, which is never the Owner's word, and `raise_card` puts it on the Owner's stack as the crewmate's card, with the
    lead's note first in its thread. A raised card stays the Owner's for as long as it is open: a note on the task's timeline says so. The
    Owner's answer goes to the crewmate, and ends no task of the crew: the lead closes those.
  - A consent, a page to take over, steps only a person can do, and the engine's own cards about costs, a stuck crewmate or a sign-in never wait for a lead.
  - On the Group Leader's screen the lead's popup (`LeadParts.tsx` in `src/ui/mate/TaskCard.tsx`) shows its plan, team and cost and lists its crew.
    One of the crew that is opened there has the way back to the lead, by Back or Esc: `MatePage.tsx` keeps where it came from, since
    Pomade knows only which popups are open. Any other way to the same popup has no way back.
  - A question goes to the Owner by itself when the lead has left it for 30 minutes and is neither at work nor held, and any card of the crew when
    the lead has closed. What is held is worked out anew at each start.
  - What the Owner or the Group Leader writes to a crewmate, the Owner's answer on its card and the Owner's Stop reach its lead in the same words.
  - A follow-up that its crew files is in `my_crew`, and the lead may close it; what it leaves is the Group Leader's once the lead is done.
  - "Stop here" on the lead's cost card moves the crew to the backlog with it, and what sends the lead on brings back those that went with it.
  - Its crew works from the lead's branch: each task starts from what is committed there, and `into` names it (`leadFiling.ts`), whoever
    filed the task. A crewmate that the lead starts with `changes` changes files; any other only answers. The crew's project is the lead's.
  - A crewmate's merge card never goes to the Owner. It wakes the lead as the crewmate's turn ends, once for each version. Only the lead's
    `merge_crewmate` takes it into the branch: `mergeGate` (`settleRefusals.ts`) refuses everyone else, the Owner's own press among them, and any
    other goal. The lead's own merge follows the rules of any task, and waits while a crewmate's is under way.
  - The merge is made in the lead's working copy (`workspace/leadCopyLand.ts`): first in the repository, so a conflict touches no file, then the
    copy goes forward to it. The lead's uncommitted changes stop it. The ref `refs/infinitary/merging/<task>` marks one that is being written, by which
    the next start finishes what a quit cut off, or names the files that somebody changed since.
  - What a lead writes is never the Owner's word.
  - No merge closes a lead. `leadEnd.ts` (patch `H133`) has what follows, on the record as `lead_end`: when its work was `merged`, when the Owner
    `tested` it, and the words it `finish`es with. `show_test_card` puts up the card with the one button "I have tested it, it is done", which only
    the app adds and only the Owner presses; it has no Decline. It takes merged work, or a finished report when nothing was to merge, and no open
    crew, open merge or commit that is not on main. While that card is up the lead is idle: it takes no place, and nothing nudges it or calls it stuck.
  - Words under the test card are answered there first. The merge card of the repair takes the test card down, and a new one follows the merge.
    Its change story starts from the merged version (`changePresentations.ts`): `lead_end` keeps the revision of the `story` that was merged.
  - The press is written with the lead's wake in one step, so a quit loses neither, and a second press finds no card. It starts the closing work
    that the project's instructions ask for. Whether a change is only that is read from its files (`isDocument`): documents get a merge card
    that lists them, and anything else makes the Owner's test due again.
  - `finish_work` ends the lead as its turn ends, or at the next start after a quit. It is refused before the press and in all the cases above. The Group
    Leader hears of the end, and can't close a lead that waits for its test without the Owner's word.
  - The crew closes with its lead, however that closes, and what it worked on is saved; what a quit left open closes at the next start.
- **Programs** (`programRules.ts`; patch `H100`): a crewmate splits its work into many parts alike, by a script the engine runs, each
  part a task with a crewmate of its own. Only a crewmate of a project with git can start one, and only while the runbook Programs is on.
  - Up to 8 parts, over all programs of one task, start with no question. For more, and for a raise past 8, nothing is filed until the
    Owner has named that very number: on the button they pressed, or in words of their own that reached the task. The engine looks for it
    itself; what a card says beside the button, what a Group Leader passes on and a choice made by the app do not count. With `programsWithoutAsking`
    there is no question.
  - A task and its program have one cost limit. Its card stands on the task, holds all of them, and "Stop here" ends the program. A
    follow-up the crewmate files is linked the same way and counts by itself.
  - Parts take their turns under the limit `crewmates` as any crewmate does. The one that started them has ended its turn and takes no
    place, so with a limit of 1 they run one by one.
  - A quit ends the parts' `claude` with the others. After the start the script runs again from its beginning and takes the answers of
    the parts that are done; only the others run. A program ends when the task that started it closes or goes back to the backlog.
- **Specialists** (`src/backend/engine/specialists.ts` and `specialistLock.ts`; patch `H130`): a crewmate with a role of its own, made by the
  Owner as a folder in `Agents/Crew-specialists/` ([SPECIALISTS.md](SPECIALISTS.md)). Crew ships none, and while there is none no agent is told or offered
  anything of them. Only the engine's own sessions have them.
  - The Group Leader or a team lead files its task with `start_specialist` (`shape.specialist`). It counts in the limit `crewmates` as any crewmate, and starts none.
  - Its session has the role `specialist`. It reads what a crewmate reads and then its own folder's `CLAUDE.md` and notes, which go first where they differ
    (`forSpecialist` in `instructions.ts`). `brief` of `EngineSpecialists` gives all of it in this order, for the working copy or the project's
    folder that the engine names, and `projectInstructions` gives the role nothing besides. Its skills are its own, the crew's and the runbooks', not the project's.
  - `KEPT` in `specialistWork.ts` lists what it keeps of a crewmate's tools; one added later stays away until it is named there.
  - **The gate** has two halves. `specialistHold` (`policy/specialistGate.ts`) judges each tool call before it runs, a helper agent's too, and holds
    all it does not know, whatever the approval mode. Shell commands run in a macOS sandbox whose profile `specialistLock.ts` writes:
    writes in its place alone, no network, no other program of the Mac. Where no profile can be made, no command runs.
  - A held call runs once after the Owner's own press on a card that names it. For what the sandbox stops there is `run_outside`
    (`specialistOutside.ts`): the yes holds for that command, in that folder, with the files it names as they were.
  - A program it starts runs its script under a sandbox too, and the parts only read.
  - `show_result` puts up one card with its result. Under the Group Leader the Owner's Accept ends the task: from a working copy that card is a merge, which
    `mergeGate` leaves to the Owner's press alone, whatever merges by itself elsewhere. `keepAcceptedNote` then adds the note the card showed to the folder's `notes.md`.
  - Under a team lead the lead takes the result as any of its crew's: `answer_card`, `merge_crewmate` for a working copy, `close_crewmate`. The notes
    of its finished specialists stand on its test card, and the Owner's press there keeps those the card showed (`keepCrewNotes`). A held call still waits for the Owner's own press.
- **The Owner's limits** (`src/backend/engine/limits.ts`; patch `H73`), one choice for all groups in `settings.json`, read at each use:

  | Key | Value; without one | Holds from |
  |---|---|---|
  | `crewmates` | a whole number from 1 to 999; 4. A larger one written in the file by hand counts as it is | the next start. With a higher one, work that waits for a place starts at once |
  | `taskCostLimit` | dollars above 0 in whole cents, or `"none"`; 50 | the next answer of a model, so for tasks under way too. A task that already waits at its limit goes on, and its card goes, once the new limit is above what it has spent. A limit set for one task or project comes first |
  | `leadCostLimit` | the same for a team lead, with everything under it; 50 | as `taskCostLimit` |
  | `summaryPoint` | `"automatic"`, `150000`, `200000`, `300000`, `400000` (patch `H43`), `500000` or `"model"`; `"automatic"`, the engine's own rule of 300,000 tokens | the next time a session's `claude` starts; one that runs keeps the point it started with |

  Under a team lead both amounts hold (patch `H124`). The lead's is for the lead and all the work under it: its crewmates, their reviews, and
  programs with their parts. Past it all of them stop, on one card, which stands on the lead. Each crewmate has its own beneath, for its
  task, its reviews and its programs; past that it stops alone, and its card says so. What the lead starts for its own work, a program or
  a review, has no amount apart from the lead's. An answer on the lead's card changes the lead's limit and no crewmate's.

  A value that makes no sense, or a file that can't be read, counts as none, which the log says once. The settings (`limits.read`,
  `limits.set`) and a Group Leader's `app_change` write the same keys, and `limits.changed` tells the screens. What a group's engine
  had kept for itself is taken over at its start where the file has no value yet.
- **The account's limits** (patch `H08`): what a session is told of the account goes to the engines of all groups, also to one that
  starts later, and stands once in `account.read` until its reset or another login.

### The settings

The settings learn from `engine.state` whose sessions the crew works in (`src/ui/core/useSessions.ts`): only the backend with
engines answers it. Then they have two pages. General has the crew's sign-in in place of the agents for crewmates, and the
Group Leaders' row above the levels; the limits beside the models are those of the agents on the crew's account, found
by its e-mail as before a start, the Owner's limits (`Limits.tsx`), and the switches of the general instructions and of the Mac's sleep (`FileSwitchRow.tsx`). Runbooks has the switches. With `terminals`, or while no backend answers, there is the one page.
The gear in the panel opens them in the project in front, the one on a Group Leader's screen in the Workspace project. The version in their title row is the manifest's (`src/app.ts`).

### Landing

The engine's approved local work gets on main as one commit, made by `pomade-git` (`src/backend/engine/landing.ts`, given to
the engine as `landing`; patch `H29`).

- **On main:** a squashed branch is not in main's history. Each landing leaves the ref
  `refs/pomade-crew/landed/<commit on main>/<version>`, which counts while its commit is on main. The engine asks Crew for them
  wherever it asks what merged. What Pomade's Git panel squashed counts too, from `pomade-landings.json`.
- **Once:** a note in the engine's folder `landings/` stands from before `pomade-git` starts until the outcome is known. At the
  next try or start Crew looks for a commit on main with exactly the files the landing gives, and puts main's files back when
  they are combined and not committed. Files that somebody changed since are left alone.

### What leaves a branch

- **Copies of private files** (`src/backend/engine/clearing.ts`, on the rules of `privateFiles.ts` and `privateCopies/`): before a
  review, the story and the merge card Crew takes them out of the branch in a commit of its own and tells the crewmate. A
  branch that is pushed has none in an earlier commit either: its unsent commits become one. What cannot be looked through goes
  nowhere. The landing looks once more and refuses. A branch of a team lead's crew is compared with the lead's and brings it no such
  commit; the lead's own can't become one commit while open work of its crew stands on it, and the lead is told so. The state is in `left-out/` of the engine's data, a file for each branch.
  What the Owner put back on a crewmate's branch stays on the lead's as well, once it is merged there, until they take it back on the lead's card.
- **The Owner's choice about them:** the merge card lists the copies under "LEFT OUT". `work.putBack` is the word that one lands,
  `work.leaveOut` takes it back. Either is written down at once and holds from the branch's next version on: Crew asks the crewmate,
  in the Owner's name, for the card anew. Until then the file `waits`, and that version's Merge is off: on the screen, and in
  `cards.answer` for every merge, a pull request's too. A crewmate that can't be asked leaves the choice kept, and the card says so.
- **The push:** crewmates push nothing: the engine's git door refuses their keys, and their texts say so
  (`engine-exceptions/pushes.json`). `show_merge_card`, `open_change` and `check_change` send the committed version
  (`engine/src/core/workspace/pushVersion.ts`). `refs/infinitary/sent/<branch>` holds what was sent last: a rebuilt branch replaces
  only that, never a commit somebody else added. The project's own `pre-push` hook does not run.
- **Review carefully** stands on the merge card of local work as on that of a pull request (patch `H29-review-local`).

### Discarded work

When a task ends without landing, the engine keeps its commits, edits and untracked files on `refs/infinitary/kept/<task>` in the
project's repository, and only then removes the copy and the branch (patch `H29-untracked-kept`: also where git is set to hide
untracked files). When it can't be kept, the copy stays. The engine also keeps the commits of a merged pull request and of a review,
since it closes the task before it can see them in the project; `work.kept` leaves those out unless files were never committed.
It lists what waits in a group's projects; `work.bringBack` makes a branch `crew-kept/<key>` of it, and `work.deleteKept` deletes it for good
(`src/backend/engine/keptWork.ts`). Files git ignores are not kept.

- **Marks** (`keptMarks.ts`): what the Owner did with a piece of kept work is a file by its commit, `Apps/pomade-crew/kept-work/<commit>.json`. Marked work is off the list.
  So is work that a branch below `crew-kept/` has, and the mark is then written, so it stays off when that branch is gone. Work the task keeps later is another commit, and listed.
- **Brought back,** the hidden ref stays. Another task may start from it (`branch_from`), the engine would make it again, and the work outlives a branch
  deleted by mistake: `work.kept` of one task still names it, and it can be brought back once more.
- **Deleting** names the commit the Owner saw. The mark is written first, then `git update-ref --no-deref -d` takes the ref away while it is at that commit; when git refuses, the mark is
  taken back. No branch, tag or file is touched, and git clears the commits away in its own time. A read-only project, one that is gone, a locked repository and
  a ref that changed are each answered by a status of their own, piece by piece.
- **After a start** the engine makes again each saved ref that its record names and the project lacks, while git has the commit. Crew takes those of deleted work away 5 and 60 seconds after
  an engine's start, and whenever the list is read and one is there; the mark keeps them off the list meanwhile.

- **On the screen** (`src/ui/mate/KeptWork.tsx`): a discarded task's popup says that its work is kept, and the Group popup lists all
  that waits, with "Bring it back", "Delete" and "Delete all". `work.bringBack` asked again answers the
  same branch, and a refusal is said beside the button. A project that can't be read is named, never passed over.
- **`work.changed`** tells the screens when to ask again: after work was brought back or deleted, and at each line the engine writes on a closed
  task (`closedTaskNews.ts`), since it closes a task first and saves its work after that.

### The read-only lock

A project is read-only while its access says so (`projectAccess.ts`): the Owner set it, or it has no git and was not opened. A
project is in one group, so the choice holds for that group. `src/backend/engine/readOnlyFolders.ts` tells each engine:

- **File tools** are refused there, for the Group Leader, crewmates and their helpers.
- **Shell commands** of every session of the group run in a macOS sandbox that lets them write nothing there, nor in Crew's record of
  the choices. The profile is a file for each project the session may work in, in `read-only/` of the engine's data, read at each command:
  a choice holds from the next one on: `groups.setAccess` and `work.choose` answer once the profiles are written. When the file is
  missing, no command runs. A group with nothing read-only has no sandbox.
- **Tasks** there may only answer, and nothing lands there. Once the project is opened, the engine looks at once at the tasks that waited
  for it (`look` of `crewPlaces.ts`).

A program with a sandbox of its own, such as a browser, Electron or a Swift build, does not start inside another. For a project whose
checks need one the Owner sets `runsBrowsers`: its commands run without the sandbox, and `folderChanges.ts` compares the read-only
folders before and after each turn there, and names what differs on a card. It can't tell who changed a file. `work.projects` reads
the choices and `work.choose` sets them; they are files in `Apps/pomade-crew/access/`. In the Group popup it is a tick under each project that is open for work, while the group has a read-only
one (`src/ui/mate/BrowserTick.tsx`); a press that is refused puts the tick back and says why. The sandbox stops mistakes, not an agent
that has another program, one already running, write for it.

### Packages and build

`engine/` has its own `package.json` and npm lockfile, in exactly the versions of Infinitary's lockfile, with the changes Infinitary
makes to packages (`engine/patches/`). The build, the type check and the tests install them when needed.

`npm run build` puts the engine into `dist/engine/`: the entry, the programs it starts as processes, its resources, and a small
`node_modules` with the packages that can't be bundled, among them the native database module for the Mac's own chip. It
runs from a copy with nothing beside it, on Pomade's Electron as Node.

### Runs and their limits

The type check, the tests, the bundling, the round trip, `engine:holds`, `engine:pages`, `engine:cuts` and `engine:day` are heavy. Each goes through `scripts/engine/guard.mjs`: one at a time over
all worktrees of Crew, ended when it holds over 6 GB, the Mac has over 12 GB of swap in use or macOS calls memory critical. All but the first and the third
run in a box (`box.mjs`): a home of their own, no connection beyond the Mac, no window, no Keychain. None of them is
part of `npm run gate` but the bundling, which `npm run build` includes.

Crew's whole unit suite (`npm run test:unit`, `scripts/unit.mjs`) takes its turn there too; with files named it runs at once, in
one process, unless more than 12 GB of swap is in use. The engine's suite lets every other waiting run go before each of its
parts, for a quarter of an hour. The engine's type check and its bundle take a few seconds and go before every longer run. Those go in the order they asked.
`heavy-runs.jsonl` in the system's temporary folder has a line for each run: when it asked,
started and ended, and what it held.

The round trip runs its scripts on the built engine, under Crew's own manager and with a stand-in for Anthropic's API; each fails
when a connection beyond the Mac was tried. `trip` starts three groups, takes a change in each from the Owner's words to a merge
card, by way of a wait for a used-up model, and in one to a merge, has Pomade make a new project, and looks at
which instructions and models each agent had. `folders` has crewmates work in a
project without git, one after another, read one nobody opened, and change it from a project whose commands run without the lock,
which Crew's card then names. `lead` has a team lead start two crewmates at a limit of one agent, quits in the middle, and looks that
both reports reach the lead and none the Group Leader; then a lead merges the changes of two crewmates, one after a conflict, and the
Owner's Merge brings both to main, which it stays after: words under its test card bring a repair and a second test, the press a commit of documents with a merge
card of its own, and then it ends; and a third lead answers one question of its crewmate and passes one on to the Owner. `programs` has a crewmate ask for 9 parts, runs them at a limit of one crewmate and over a
restart in the middle, and stops another program, started with no question, at the cost limit of its task; after the quit and after the stop it looks for the parts'
`claude` by their process ids. `alone` leaves two engines to themselves for
eight days: long timers and the clocks of the engine's process are put forward (`roundtrip/jumpClock.cjs`), those of the programs
it starts are not. `fresh` ends a Group Leader's conversation, and no request of the next one may hold a word of it.
`passed-on` has a leader send back a request of the First Mate's and the next group start work for it, stops Crew between the record and the engine, and
looks that nothing came twice and that a leader has nothing of it with the switch off; then it sends a draft from a conversation, twice, and makes that request a conversation, and a leader gets a text and a picture with a message. Three more run
only by name. `files` takes one change to a merge and holds the files Crew writes, and what is inside each session, against what
the engine did and Claude was sent. `general` holds all that Claude was sent with the general instructions off and on again, and has a
Group Leader make a direction from a text it is handed. `work --workspace <folder>` has crewmates write files for five minutes in a workspace
that a development Pomade has open, to see what Pomade's search, local history and main process make of it.

`npm run engine:holds` runs the built backend against the kit's fake host, which keeps no Mac awake, and the same stand-in. It kills
the backend in mid-turn and sees that nothing moves until it may, pauses and stops a crewmate, and measures how long an
orderly end takes with 1, 4 and 8 crewmates in mid-turn (`--crewmates`).

`npm run engine:pages` has a crewmate use web pages the same way: it opens one, clicks, puts a picture of it on a card, asks the
Owner for help twice, the second time over a restart of Crew, and its page closes with its task. The fake host's pages are made
up, so a page drawn by a browser is seen only in a development Pomade.

`npm run engine:cuts` kills the built engine in the middle of a landing and of a discard, after one run of git and another, starts it
again and looks at the project; the push and the end of a working copy are killed after every run of git they make.

`npm run engine:day` lives a day of the crew on the built backend, with stand-ins for Anthropic's API, GitHub and Pomade: two groups and
five projects, one without git, one read-only and one that lands through GitHub. Work lands and is discarded and brought back, a
careful review finds something, a check on GitHub is red, a landing meets a conflict, a crewmate stops with nothing said, the
allowance runs out and returns, a task waits for one of the other group, a question stays open overnight. The engines' clocks move
only while nobody works. At the end the state is told in words without ids and times, which must be those of
`scripts/engine/day/end.txt` (`--write` writes them anew). `--step 7`, `--step 7,12-15` and `--step all` live the day again for each of
these steps, end Crew with all its processes right after it and start it again: the words must be the same. What a check on the built
backend needs of the stand-ins and of the backend's process is in `scripts/engine/parts/`.

### Names the word map leaves

They work as they are and are Infinitary's in the code: `INFINITARY_*` environment variables, `x-infinitary-*` headers,
`refs/infinitary/`, `@infinitary/` packages, `git-credential-infinitary`, the names of release files and of folders
(`.infinitary`, `.claude-infinitary-`), web addresses, the `[infinitary]` prefix of log lines, and names of functions
and files.

### The Group Leader's name

The leader of a group is the **Group Leader** on every screen, in these docs and in Crew's own code; the **First Mate** is the
workspace's one alone. The process and the engine call the leader "the first mate", so that a newer Infinitary compares with them:

- **Agents** read it so: the ported texts, the engine's, and the words Crew writes around them (`src/mates/texts.ts`,
  `src/tasks/*Texts.ts`, refusals of commands). The leader is told once what it is called on the Owner's screens:
  `your_name` in its context (`groupTexts.ts`), a line of Crew's passage in terminals. It hears of the First Mate there only while that is on.
- **Stored and sent names** stay: the lane `firstmate`, the screen `first-mate`, the member `first-mate:<group>`, `firstMateModel`,
  `first-mates/`, `own-first-mates.json`, and `first mate` in the brackets of a direction.
- **The engine's texts for the Owner** are put in the Owner's words while its code is bundled (`scripts/engine/leaderWords.ts`, a
  step of `bundle.mjs`): all its messages, "your first mate" in the code but for the files that `FOR_AGENTS` names, and
  the few texts of `ALSO`. `engine/` itself is not changed. `src/engine/leaderWords.test.ts` lists what the step changes, so a newer
  Infinitary shows there what it brought. The built-in runbooks' descriptions pass through the same words when Crew lists them; their
  texts stand as agents read them, and the page of one says so.
- A card or a line saved before with the other name keeps it. `src/engine/ownersWords.test.ts` searches what the Owner can read.

## Ported process

Crew holds what Infinitary tells an agent as source code copied from Infinitary at one pinned commit,
changed only where Crew's names differ. A check in every gate proves each ported file differs from
its upstream copy only in ways this section allows, so a later pull of upstream changes is a plain
diff.

### Layout

| Path | What |
|---|---|
| `upstream/infinitary/PIN` | the pinned Infinitary commit, one line |
| `upstream/infinitary/LICENSE` | Infinitary's MIT notice, itself an upstream file |
| `upstream/infinitary/<upstream path>` | each ported file, byte for byte as it is at the pin; outside lint, typecheck, build and tests |
| `src/process/ported/<path under src/>` | a ported code file: upstream `src/core/prompts/cardContract.ts` is `src/process/ported/core/prompts/cardContract.ts` |
| `resources/process/<path under resources/>` | a ported plain file: upstream `resources/runbooks/x/RUNBOOK.md` is `resources/process/runbooks/x/RUNBOOK.md` |
| `src/process/ported/LICENSE`, `resources/process/LICENSE` | a copy of Infinitary's MIT notice in each ported root that holds a file |
| `src/process/manifest/<area>.json` | the manifest: a row per upstream text source, one file per ported area |
| `src/process/exceptions/<area>.json` | the exceptions list: each sentence Crew holds differently, with its reason |
| `src/process/wordMap.ts` | the word map: every replacement of Infinitary's names by Crew's, and of a tool Crew does not port by `gh` |
| `src/process/hostNote.ts` | Crew's one sentence of its own, `CREW_HOST_NOTE` |
| `src/process/local/` | Crew's stand-ins for upstream modules a port needs only for types or mechanism, at the path that mirrors the module (`local/core/session/tools.ts`), and for the packages ported code reads: `typebox.ts` and `zod.ts` build data, `toon.ts` writes a command's answer, `axiSdk.ts` is its error, `typeboxSchema.ts` checks a result against its JSON Schema. The card types in `local/shared/cards.ts` are pomade-kit's |
| `src/process/frame/` | the check: manifest and exceptions readers, the comparison, the tool data, the lifted words, the layout rule |
| `src/process/tools/` | Crew's own reading of the ported tools: the tools each seat is served (`served.ts`), the tool inventory (`inventory.ts`), the commands by Crew's names (`commands.ts`) and the answer of a tool that is not built (`notBuilt.ts`), with their types |
| `src/process/messages/` | the message index: every app-to-agent message the ported text words (each wake kind, each word function and constant, each lifted text), with who reads it, what occasions it, the plan step that sends it and made-up inputs it renders from |

The ported code keeps Infinitary's import lines as they are: `tsconfig.json` and `vitest.config.ts`
resolve `@shared/*` to `src/process/ported/shared/*`, and `.ts` in a relative import is allowed. Lint
gives `src/process/ported/` its own settings (the promise rules only), so ported code is never restyled.

### What a ported file may differ by

The comparison check (`src/process/portedProcess.test.ts`, part of `npm run test:unit`) builds each
ported file's expected text from its upstream copy in six steps, and the ported file must equal it:

1. **Cut** — the row's `cut` leaves out upstream lines, by 1-based inclusive ranges, with its `why`. A
   cut takes whole top-level statements (a declaration with its leading comments) or string-free member
   lines of a multi-line import or export-from; never part of any other statement. Blank lines are free.
2. **Plumbing** — each of the row's `plumbing` entries replaces upstream lines, found together exactly
   once, with Crew's lines, with its `why`. Every line on both sides must lie wholly in an import, an
   export-from, a type alias or an interface, and carry no string, template, regular expression or
   comment besides a module specifier. A changed sentence, a comment or a line of code that picks other
   text never passes as plumbing.
3. **Tool data** — for a row with `tools`, the file ends with `PORTED_TOOLS`: each tool the upstream file
   declares, as its name, label, description and parameters copied from the upstream copy line for line
   ("Tool data" below).
4. **Lifted words** — for a row with `words`, the file ends with `PORTED_WORDS`: each text an agent
   reads that upstream writes inline in its mechanism, as the upstream expression copied line for line,
   a function of what it reads ("Lifted words" below).
5. **Exceptions** — each entry of the exceptions list for the file replaces its upstream text, found
   exactly once after the cut, plumbing, tool data and lifted words, with Crew's text.
6. **Word map** — the whole map is applied to every line: a word of the map left unmapped fails like a
   changed one.

The check also fails: a row whose ported file or upstream copy is missing; an upstream copy no row
names, or one of a row with no ported file; a file in a ported root no row names; a ported file not at
its mirrored path; a ported root without the MIT notice; a cut, plumbing, tool data or lifted words on a plain file; an exception
on an unported file without `waitsFor`, or with `waitsFor` once its file is ported. Each finding names
the file and line, and for a changed line prints both versions around the first difference.

### The manifest

A file per ported area under `src/process/manifest/`, `{ "rows": [ ... ] }`; the check reads every
`.json` there, so a port adds its own file and edits no other. A row:

| Field | |
|---|---|
| `upstream` | the upstream path, relative to the Infinitary repo |
| `state` | `ported`; `waiting` (ported but locked until the feature it needs exists, or not ported yet); `not-ported` |
| `ported` | the ported path, by the layout rule; required for `ported`, allowed for `waiting`, absent for `not-ported` |
| `reason` | why it is `waiting` or `not-ported` |
| `cut` | `{ "lines": [[from, to], ...], "why": "..." }`, code files only |
| `plumbing` | `[{ "upstream": [lines], "ported": [lines], "why": "..." }]`, code files only |
| `tools` | `{ "why": "...", "leave": [{ "line": n, "why": "..." }] }`, code files only: the file's tool data, but the tools `leave` names by the upstream line their declaring call starts on |
| `words` | `{ "why": "...", "lift": [{ "name": "...", "line": n, "inputs": ["name: Type"] }], "leave": [{ "line": n, "why": "..." }] }`, code files only: the file's lifted words, each named and found by the upstream line its expression starts on; `leave` records a text that cannot be lifted, and its reason |

Every upstream text source of the epic gets a row, ported or not; one upstream path has one row. A
module Crew holds only as a stand-in in `src/process/local/` gets a `not-ported` row saying so, and
`src/process/standIns.test.ts` fails for a stand-in whose module has no row. A stand-in sits at its
module's mirrored path, but for the packages' (`typebox.ts`, `typeboxSchema.ts`, `zod.ts`, `toon.ts`, `axiSdk.ts`) and two kept at the root:
`names.ts` for `src/core/axi/names.ts`, `contracts.ts` for `src/shared/personal/contracts.ts`.

### The word map

`WORD_MAP` in `src/process/wordMap.ts`: each entry a kind (`app-name`, `folder`, `command`,
`tool-call`), the upstream pattern, Crew's word (`$1` in it is what the pattern's group found) and why.
Today:

| Infinitary | Crew | |
|---|---|---|
| `Infinitary` | `Crew` | the app |
| `.infinitary` | `.crew` | the project folder, and the files named after it |
| `infinitary-<x>-axi` | `pomade-crew-<x>` | a command: `pomade-crew-card`, `pomade-crew-task` |
| `infinitary-crew-axi` | `pomade-crew` | the Group Leader's command on its crewmates |
| `infinitary-axi` | `pomade-crew-captain` | the captain's own command |
| `infinitary-crew-shell` | `pomade-crew-shell` | the program a crewmate's shell runs through |
| any other `infinitary-<x>` | `crew-<x>` | no command: a branch, a type file, a skill |
| `infinitary/queue` | `crew/queue` | the merge queue's check |
| `inf/` | `crew/` | what a task's branch starts with |
| `mcp__infinitary__<name>` | `mcp__crew__<name>` | a tool's full name; the tool server is `crew` |
| a call of `github_read` | `gh api` | a tool Crew does not port |
| a call of `read_workflow` | `gh run view` | the same |
| `appTool("github_write")` handed to a word function | `"gh"` | the same |

Pomade installs a command of Crew's only when it is called `pomade-crew` or starts with `pomade-crew-`.
Every command, with what it is and the plan step that builds it, is in `src/process/tools/commands.ts`; a
test fails when a ported text names another. The other tools' names, "the captain", "Group Leader" and
"crewmate" stay Infinitary's.

**Where a project lives.** Infinitary's `github_read`, `github_write`, `read_workflow` and
`download_artifact` are not ported (`replacedBy` in `src/process/tools/inventory.ts`): a crewmate uses `gh`,
and `pomade-git` for the repository itself. Infinitary holds a `github_write` for the captain's yes, and
nothing holds `gh`. So the map renames only what stays true with the name changed; a sentence that names
the write is reworded in `src/process/exceptions/github.json`, and says that the crewmate asks with a
card first. The ported registry lacks the four, so a text that still names one fails to compile or to
render, and a test fails for any string that holds one of the names.

**A tool that is not built** gives one answer, `notBuiltAnswer` in `src/process/tools/notBuilt.ts`, from
whichever command or server it is called through.

The map leaves a web address's location (scheme, host and path, up to a `?`, a `#` or an
interpolation) as written: it names a real place, such as Infinitary's public source
`https://github.com/infinitary-labs/infinitary-apps`, which a mapped name would turn into a place
that does not exist. A query or fragment is words the app sends, such as the name it gives a new
access token, and is mapped. The checks that a ported text carries none of Infinitary's names read
it without those locations (`mappedPartOf`). A ported tool's call follows from the map with no entry of
its own: ported `appTool` renders a tool's name, or `<command> <verb>` from the ported command registry,
whose command names the map has rewritten.

### The exceptions list

A file per area under `src/process/exceptions/`, `{ "exceptions": [ ... ] }`, each entry
`{ "file", "upstream", "crew", "reason" }` and, while its file is not ported yet, `"waitsFor"` naming
the task that ports it. `file` is the upstream path; `upstream` and `crew` are exact text and may span
lines (`\n`). `upstream` is matched before the word map runs, and `crew` passes through the map like
every other line. The first entry is the host note: `CREW_HOST_NOTE`, served to every crewmate in the place
right after its backend note (`crewmateBackendNote` in upstream `src/core/pi/piResources.ts`), the slot
Infinitary keeps for host notes, whether or not a backend note is served. The Group Leader's prompt
(`buildFirstmateSystemPrompt`) carries the same sentence through an entry of its own
(`exceptions/firstmate.json`): its own part right after the texts it shares with the crewmate
(`FIRSTMATE_HANDOFF`), before the commands note and the backend's tool-name rule, on every backend.

### Dependencies of a ported file

Follow each import of a ported file:

- It carries text an agent reads (word tables, labels, names, guides, command words): port it too, whole,
  or the needed statements with the rest declared as a `cut`.
- It carries only types or mechanism: give Crew a minimal stand-in in `src/process/local/` (a type, or a
  function no richer than Crew needs) and point the import line at it through `plumbing`. Never port
  mechanism.
- It is resolved already: `@shared/*` reaches `src/process/ported/shared/`.

A function that words what it does is text, not mechanism: the card command's flags, help and refusals are
written all through `core/axi/appToolCommands.ts` and `core/axi/cli.ts`, which are pure, so they are ported
whole but for the part that runs a process.

The card contract's port shows each: `shared/risk.ts`, `shared/cards.ts`, `shared/sql.ts` and
`shared/personal/manifest.ts` are cut to the words a card's parameters name; `core/axi/names.ts` and the
types of `shared/personal/contracts.ts` are stand-ins in `src/process/local/`.

### Tool data

Upstream writes a tool's words inside the call that declares it, beside the code that runs it:
`crewmateTool({ name, label, description, parameters, bind })`, `boundTool({ ..., run })`,
`defineTool({ ..., execute })`, often inside a function that takes a words mode. A cut takes whole
statements, so it cannot keep the words and leave the code. The tool data takes them instead, read from
TypeScript's parse of the upstream copy (`src/process/frame/toolData.ts`):

- Every call to `crewmateTool`, `boundTool` or `defineTool` with an object literal is a tool declaration.
  Its `name`, `label`, `description` and `parameters` are its data; `bind`, `run`, `execute` and
  `prepareArguments` are what runs it and are left out. Any other field, a spread, a shorthand or a
  field missing fails the check, so nothing an agent reads is dropped unseen.
- Each data field is copied as the upstream lines that hold it, whole and indented as upstream indents
  them: no sentence is retyped, rejoined or reindented, and the comparison proves the copy.
- An entry whose data reads a parameter of the code around it (a words mode: `mode?: AppToolWordsMode`)
  is a function of that parameter, declared as upstream declares it. Data that reads anything else the
  code around it declares fails the check: it is mechanism, and the row leaves that tool out with
  `leave` and its reason.
- The statement that holds a declaration is cut whole, and the check fails when it is not: a tool's
  words reach Crew only through its data, once.
- What the data reads is ported by the dependency rule: a description constant or function, a word
  table, a limit named in a sentence. Its schema builders are stand-ins: `typebox`'s `Type` and the tool
  spec's `stringEnum` write the same JSON Schema as data; `zodParameter` holds a description and names
  the zod schema it stands for, whose shape Crew does not hold.

A ported file with tool data ends:

```ts
export const PORTED_TOOLS = [
  // upstream line 175
  (mode?: AppToolWordsMode) => ({
    name: FILE_FOLLOWUP_TOOL_NAME,
    label: "File follow-up",
    description: fileFollowupToolDescription(mode),
    parameters: Type.Object({
      title: Type.String({ description: "Short sentence-case title (max 64 chars)" }),
      ...
  }),
];
```

`src/process/tools/served.ts` reads every file's `PORTED_TOOLS` into the tools a Group Leader and a
crewmate are served, and `inventory.ts` lists every tool of Infinitary's the ported process holds or leaves out, with the plan step that
delivers it.

### Lifted words

Upstream also writes many texts an agent reads inline in its mechanism: a refusal thrown from a
method, a note a class writes on a task, a reason a ladder records beside the wake it sends. A cut
takes whole statements, so it cannot keep the words and leave the code. The lifted words take them
instead, read from TypeScript's parse of the upstream copy (`src/process/frame/liftedWords.ts`):

- The row names each text by the upstream line its expression starts on. The expression is the
  outermost one starting on that line that words a text: a string, a template, a conditional, a `+`,
  `??` or `||` of them, an array literal or `[...].join(...)`. It must hold a string or a template. Of several
  on one line, it is the one that reads the inputs the row names.
- It is copied as the upstream lines that hold it, whole: its first line keeps upstream's indentation and
  drops what precedes the expression on that line (`return `, `text: `), its last line ends at the
  expression's end. No sentence is retyped, rejoined or reindented, and the comparison proves the copy.
- What the expression reads from the code around it (a parameter, a local) is an input, declared in the
  row as `name: Type`; the entry is a function of those inputs. A local it reads that the inputs do not
  name, an input it never reads, an input type that carries a string, a template or a comment, and an
  expression that reads `this` fail the check. Names the module declares or imports are read as they
  are, so the cut keeps them, and what they read is ported by the dependency rule.
- The statement that holds a lifted text is cut whole, and the check fails when it is not: the text
  reaches Crew only through the lifted words, once.
- A text that cannot be lifted without porting mechanism (it reads `this`, or calls mechanism) goes to
  `leave` with its line and reason; its row stays `waiting`, with its ported file and that reason.

A ported file with lifted words ends:

```ts
export const PORTED_WORDS = {
  // upstream line 102
  checksUnreadableNote: ({ read }: { read: { problem: string } }) =>
          `The checks of the branch work goes into cannot be read: ${read.problem}`,
};
```

The message index (`src/process/messages/`) renders each one with made-up inputs.

### Port a file, step by step

1. Add or extend your area's manifest file with a row for the file: `upstream`, `state: "ported"`,
   `ported` by the layout rule. Add rows for the files you decide not to port too, with their reason.
2. Copy and render it: `npm run process:port -- <upstream path> [--repo <Infinitary checkout>]`. The
   script copies the file at the pin into `upstream/infinitary/` when it is not there (read with
   `git show`; the checkout is `--repo`, else `INFINITARY_REPO`, else `../Infinitary`), writes the ported
   file from the upstream copy, the row, its tool data, its lifted words and the exceptions list, and copies the MIT notice
   into the ported root when missing. A file that declares tools gets `tools` in its row, and a cut of
   the statements that declare them. Never edit a ported file by hand: change its row or an exception and
   render it again.
3. Run `npx tsc -p tsconfig.json`. For each import that fails to resolve or is not needed, apply the
   dependency rule above: port the dependency (step 1 for it), or add a stand-in and a `plumbing` entry,
   or `cut` what needs it; then render again. An import left unused by a cut is fixed by `plumbing` of
   its line, never by editing the file.
4. Where Crew must say something else than the map gives — a sentence, a line of code, an addition — add
   an exception with its reason in your area's exceptions file, and render again. Keep exceptions rare:
   each is a sentence the Owner reviews.
5. Run `npm run process:pin` with the checkout present, then the gate. `npm run test:unit` holds the
   comparison check.

### Add a map word

Add an entry to `WORD_MAP` beside the others of its kind, with a global pattern, Crew's word and why,
and a case to `src/process/wordMap.test.ts`. The map applies to every ported file: render every ported
file again (`npm run process:port -- --all`) and run the check, since a new word
may change files already ported.

### The pages

`docs/process/` holds pages generated from the code, never edited by hand: what each agent is told,
built by the ported code from made-up inputs (`src/process/pages/agentTexts.ts`), and what of
Infinitary's process Crew holds (`inventoryPages.ts`).

| Page | Built from |
|---|---|
| `index.md` | the other pages: what each holds and how many words |
| `firstmate.md`, `firstmate-guides.md` | the Group Leader's prompt on Claude with its tools as tools, as Infinitary's release build serves it; its guides in the order the prompt names them, the sequences, the summary words |
| `crewmate-quick-fix.md`, `crewmate-careful-build.md` | a crewmate's prompt on Claude with its tools as commands, at Quick and Careful rigor, and its brief |
| `reviewer.md`, `plan-brief.md` | the review brief; the brief for a plan |
| `decision-questions.md` | every ported question to a decision model, with its answers |
| `inventory.md` | the manifest's rows counted by kind and state (each manifest file is one kind, `KIND_OF_AREA`), the runbook catalog, the tool inventory with the texts that name each tool, the message index, the waiting texts |
| `side-by-side.md`, `exceptions.md` | every manifest row with its place in Crew or its reason; the exceptions list |

The pages of what agents are told hold the ported text alone: the passage of Crew's own at the end of a
crewmate's brief (`src/tasks/crewmateTexts.ts`) is on none of them.

`npm run process:pages` writes them (`CREW_WRITE_PAGES=1` on the tests of `src/process/pages/`);
`pages.test.ts`, in `npm run test:unit`, fails when a page differs from what the code builds, when a
file in `docs/process/` is not a page, or when the inventory's counts do not add up to the manifest's
rows. A change to a ported file, a row, the catalog, the inventory or the index is followed by
`npm run process:pages`. A new manifest file needs its kind in `KIND_OF_AREA`. The size of what tools
answer at the pin (`SERVED_MARKS_AT_PIN`) is measured by hand, since the checkout is not in the gate.

The same command writes the skill for ordinary agents, `app/skills/pomade-crew-cards/SKILL.md`: Crew's
own words in `src/process/pages/cards-skill.template.md`, with the ported card contract in its slots
(`cardsSkill.ts`). `cardsSkill.test.ts` fails when the file differs, and runs the skill's example
through the kit's card checks.

### The pin check

`npm run process:pin [-- --repo <Infinitary checkout>]`: every file of `upstream/infinitary/` but `PIN`
equals `git show <pin>:<path>` in the checkout, byte for byte. Not in the gate, since it needs the
checkout. Exit 0 passed; 1 a copy differs or is missing at the pin; 2 no checkout or no pinned commit,
so nothing was checked.
