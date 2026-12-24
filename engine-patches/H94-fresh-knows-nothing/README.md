# H94 — A conversation begun anew is told of open work alone

**What:** of the time before Start fresh, or before the switch of the crew's way of working, a first mate is told only what is on a task still open (`isOfThisConversation` in `beforeFresh.ts`, over the moment patch `H80` keeps):

- `captain_resolutions`, `thread_activity` and `recent_fleet_outcomes` in its context, and the tool `supervision_log`; a thread that waits for an answer stays;
- the captain's messages in `open_asks` and `open_work`, but for those that have their answer;
- the lists of the tool `tasks`, which leave out what closed before and say how many; asked for closed tasks by status they name the finished work, without the questions and decisions. A read by key is whole.

Replies that wait to be checked for a lasting correction are dropped at that moment, since the check quotes them.

**Why:** the owner starts fresh so that the next first mate knows nothing of the last conversation. The titles of cards read minutes before told it a secret word.

**Infinitary's files it changes:** in `src/core/orchestrator/`: `firstmateContext.ts`, `openWork.ts`, `firstmateTools.ts`, `firstmateTaskTools.ts`, `homeFirstmate.ts`, `firstmateAgent.ts` and `firstmateAgentOptions.ts`; `src/core/tasks/taskQuery.ts`, `src/core/pi/taskTools.ts` (the line under a list), `src/core/storage/taskSelection.ts` and `decisionStore.ts`; the tests' `tests/helpers/firstmateHarness.ts`.

**Its test:** `firstmateFresh.test.ts`, over the whole first request.
