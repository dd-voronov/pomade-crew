---
doc: docs/modules/crew-switch.md
audience: contributors
holds: the switch between the crew's two ways of working, and what becomes of the conversations it ends
kind: reference
---

# The switch of the crew's way of working

The crew works in Pomade's terminals or in Crew's own sessions ([the setting](../ARCHITECTURE.md#the-setting)). Crew's settings
switch it, for all groups at once. The code is `src/backend/switch/`, the ending of Group Leaders `src/backend/mates/`, the
settings' section `src/ui/settings/HowCrewRuns.tsx`.

## What holds it, what it ends, what stays

| | |
|---|---|
| holds the switch | a crewmate on a turn, being started, asking in the middle of a turn or ending it after Pause; a command it left running (own sessions); its merge that is landing |
| does not hold it | a crewmate that is paused, cut off or idle, or that waits on a card; a Group Leader, whose turn is cut, as the page says before |
| ends | each group's leader; one in a terminal has its tab closed. No other tab is ever closed |
| stays | tasks, cards and crewmates, on their own side until the switch back |

An agent's terminal stays open over the switch, so a command a crewmate left running in it goes on and holds nothing.

`terminalsNow.ts` and `ownNow.ts` say who holds it. `openWork.ts` counts the open work of either side from its files alone.

## The steps

1. **Still.** What Crew was opening or typing in Pomade comes to its end, and nothing new begins (`gate.ts`; in own sessions the
   engines' holds are frozen). After 10 seconds without that, the press is refused.
2. **The look** is made again. A holder, or a settings file that cannot be read, refuses the press.
3. **`sessions` is written,** by one rename, with the rest of the file as it was. Until here the crew works as before; from here on the other way.
4. **Crew's background part ends,** as at any stop. Pomade starts it again: after a second, or later when it had just started.
5. **The Group Leaders end.** The new start sees by `sessions.json` in the app's machine-local state which way was on last. It puts each old Group
   Leader's conversation on the shelf, then clears its state.
6. **The present way is noted** in `sessions.json`, last.

A kill before step 3 leaves the old way. After it the next start does steps 5 and 6 again, which changes nothing that is done. The
setting changed by hand in the file takes steps 5 and 6 the same.

The Group Leaders of own sessions are known from `own-first-mates.json` in the app's state (`src/backend/engine/ownMates.ts`), since no
engine runs with the terminals on. Their engine begins a new conversation when it runs again, before anything else is asked of it.
A new Group Leader begins with the Owner's next message: all is held as after a restart of Pomade.

## The shelf

A Group Leader's conversation ends by the switch, by Start fresh, or when it is cleared. `shelf.ts` puts it away, over any stop, from
`ended-conversations.json` in the app's state:

1. a turn is interrupted and the tab closed. One whose input box holds words of the Owner's stays open, and is tried again every 10 seconds;
2. the conversation is written as Markdown ([Group Leader](group-leader.md), "Past conversations");
3. its summary is added when it is there. Nothing waits for it.

**The summary** is made by a run of its own (`summaryRun.ts`): `claude -p /compact --resume <session> --fork-session`, on a copy that is not
saved, with no tools, no MCP servers and no settings but the user's. It is no agent of the crew: it has no lane and no tab, is reported to
nobody, and ends. No Group Leader is told of it. It is a note for the Owner: at most ten short lines in plain words on what was
talked about, what was decided and what stayed open (`forOwner` in `foldTexts.ts`). The whole conversation stands beside it.

- The model and effort are those of Simple tasks in Settings. When Claude Code says that the conversation is too long for the model, or
  that the account does not have it, the next level's is asked, in the order a Simple crewmate's start takes (`summaryModels`).
- One run at a time, at most 6 minutes each, 3 tries 5 minutes apart. A stop of Crew ends the run, and that was no try.
- Signed out or with its limits used up, the account is asked again every 15 minutes for a week. That costs no try.
- What it cost stands in the file's head (`summary_cost_usd`) and in Crew's log. `total_cost_usd` of such a run has the old
  conversation's cost in it; the last `cost-state` of the transcript is taken off.
- Only Claude Code can do it. Another agent's conversation is put away without a summary.

## What the next Group Leader is told

The rule is the same after Start fresh and after the switch, in both ways of working: open work, and nothing that was over before.
In own sessions the moment is kept in the engine's settings (`firstmate-fresh-since`; patch `H94`, `beforeFresh.ts`):

| Part of what a Group Leader is told | Of the time before the moment |
|---|---|
| the Owner's answers, reads and clicks; the cards' threads; the engine's log of the crew (`recent_fleet_outcomes`, `supervision_log`) | only on a task still open; a thread also while it waits for an answer |
| the Owner's messages (`open_asks`, `open_work`) | those with no answer yet |
| tasks (`tasks`) | the open ones. A list says how many closed ones it leaves out; asked for closed ones by status it names the finished work, never what was only said or decided. One is read whole by its key |
| replies still to be checked for a lasting correction | dropped |
| open tasks and cards, the backlog, standing directions, `GROUP.md`, projects, models, limits | whole |
| one card, task or message by its id | whole: only the Owner or open work names it |

## The pages

An open page stays open. At `app.backend` with `started`, each asks again (`src/ui/core/backendStarts.ts`): the settings become those of the other way,
lists show its work, and words in a field stay. A page of a card, a task or a session of the way that is off says so.

## The API

Types in `src/engine/switchApi.ts`. Both ways serve it, for Crew's own pages alone.

| Method | Does |
|---|---|
| `switch.look` | the way that is on, who holds a switch, which Group Leaders end, what stays by group, how much waits on the other way, and what else is in the way |
| `switch.go` `{ to }` | switches, or refuses with the look it was refused by |

## Tests

| Where | Covers |
|---|---|
| `src/backend/switch/switch.test.ts` | Crew's whole backend as a process, with stand-ins for the engine's build and for `claude`: there and back, the holds, a file that cannot be read, a signed-out account, a change by hand, and a kill after each file that is written, both ways |
| `src/backend/switch/parts.test.ts` | the counts, who holds it, the gate, the press, own Group Leaders |
| `src/backend/mates/shelf.test.ts`, `summaryRun.test.ts` | the tab, the tries, a stop, a kill; the run's call, its words, its model and the next one, its cost, its limit |
| `src/backend/mates/startFresh.test.ts`, the engine's `firstmateFresh.test.ts` | the whole first request of the next Group Leader, after cards, tasks and words that were over before |
| `npm run engine:roundtrip -- fresh` | the engine's own Group Leader: its conversation is put away, and no request of the next one has a word of it or its summary |
| `e2e/crew-switch.spec.ts` | the section in each state at two widths; the switch there and back over the built backends with pages open |

## Known limits

- Words of the Owner's that wait unread in an own Group Leader's inbox when it is cut go to the next one of own sessions.
- Tasks, open cards and messages that nobody answered are open work, not the conversation: the next Group Leader is told of them, and
  a card may quote the Owner.
- A conversation too long for each of those models gets no summary, nor does one of a single exchange: Claude Code folds neither. It is not tried twice.
