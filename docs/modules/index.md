---
doc: docs/modules/index.md
audience: engineers, product
holds: the module map — each module's scope and where it lives in code
kind: reference
---

# Modules

A module is a real area of Crew with a home in the code. Tickets name one in `module:`; process and
project-management items use `meta`. A new area gets its row here first.

| Module | Covers | Where in code |
|---|---|---|
| `ui` | the side panel's list, the card in the tab with its body and answer buttons, the settings ([cards](cards.md), "On the screen"); a Group Leader's screen: its crew with team leads, the task card, the cards in popups ([Group Leader's screen](group-leader-screen.md)); the First Mate's screen ([First Mate](first-mate.md), "Its screen") | `src/ui/` |
| `core` | cards: the backend that writes and indexes them, raises their notices, takes answers to their agents and opens them, and the command agents use ([cards](cards.md)); tasks: the record, the start of a crewmate in its own worktree, on the model its difficulty asks for, messages to it, its reports and follow-ups, the landing of its branch from a card, here or through a pull request on GitHub, with copies of private files left out, and the commands `pomade-crew` and `pomade-crew-task` ([tasks](tasks.md)); groups: whose work a task is, what the crew may do in a project, work in a folder without git, the group's document ([groups](groups.md)); the Group Leader: its session, its context and wakes, folding, Start fresh and past conversations, the Owner's messages, who may call what ([Group Leader](group-leader.md)); standing directions: the lists, the Owner's review, who is given them ([directions](directions.md)); what the Agents app is told of the crew's sessions ([agents reports](agents-reports.md)) | `src/backend/`, `src/cards/`, `src/tasks/`, `src/groups/`, `src/mates/`, `src/directions/`, `src/command/` |
| `first-mate` | the workspace's First Mate: a message sorted and passed to the right Group Leader, conversations and drafts, calling back, how all groups stand, its row and its settings ([First Mate](first-mate.md)) | `src/backend/firstMate/`, `src/firstMate/`, `src/ui/firstMate/`, `scripts/first-mate/` |
| `process` | the ported process: Infinitary's agent-facing text held unchanged but for Crew's names, the check that proves it, the generated pages of what each agent is told, and the card skill for ordinary agents ([process](process.md)) | `src/process/`, `resources/process/`, `upstream/infinitary/`, `docs/process/`, `app/skills/` |
| `engine` | Infinitary's core as Crew's own sessions, one for each top-level group while the setting `sessions` is `own`: its take-in, patches, build and start ([the engine](../ARCHITECTURE.md#the-engine)); team leads, [specialists](../SPECIALISTS.md), programs and cost limits ([the crew's own agent](../ARCHITECTURE.md#the-crews-own-agent)); what merges without the Owner ([merges](../ARCHITECTURE.md#merges-and-the-standing-directions)) | `engine/`, `engine-patches/`, `scripts/engine/`, `src/engine/`, `src/backend/engine/` |
| `switch` | the switch between terminals and Crew's own sessions, and what becomes of the conversations it ends ([the switch](crew-switch.md)) | `src/backend/switch/`, `src/backend/mates/shelf.ts`, `summaryRun.ts`, `src/engine/switchApi.ts`, `src/ui/settings/HowCrewRuns.tsx` |
| `meta` | process, docs, repo setup, the test suites | `app/` (but `skills/`), `scripts/`, `e2e/`, `src/app.ts`, the configs at the root |
