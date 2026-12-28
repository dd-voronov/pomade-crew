---
doc: docs/modules/agents-reports.md
audience: engineers, product
holds: what Crew tells the Agents app about its agent and the sessions of its Group Leaders and crewmates — the facts of each, when they are sent, what happens without that app, what is kept, tests and known limits
kind: reference
---

# What Crew tells the Agents app

The Agents app (`pomade-agents`) lists everyone who works for the Owner. Crew tells it that Crew is one agent, and which
sessions are its Group Leaders' and crewmates', on which task and started by whom. Crew calls, and reads nothing back but which sessions
were refused. The calls, their shapes and what a report means are pomade-kit's (its README, "Agent providers"); the code is `src/backend/provider/`.

## The facts

**The agent** (`provider.reportAgent`): id `crew`, the name and the icon of the app, a role line, and no settings page.

**A session** (`provider.reportSessions`), made in `facts.ts`:

| Field | A Group Leader | A crewmate |
|---|---|---|
| `member` | `first-mate:<group's id>` | `crewmate:<task's id>` |
| `role` | `first-mate`, "Group Leader", "Group Leaders" | `crewmate`, "Crewmate", "Crewmates" |
| `task` | none | the task's id, its key as the label, its title on one line of at most 200 characters, and `closed` when it is done or dropped |
| `place` | the group | the task's project, whatever folder it works in |
| `startedBy` | none | the session that started it, which need not be a Group Leader's; none when a person did, or when it is not known |
| `page` | the screen `first-mate` with the group's id as its key | none: no page of Crew's opens at one task |

- **The member stays** when its session's id changes: after `/clear`, a fork, Start fresh, and when it is brought back. Each session it had is reported.
- **`startedBy` stays too.** The task's record follows the starter into its later sessions, since news goes there; the report names the one that asked for the work.
  Of a filed task that is the session that queued it, or a later one that starts it.
- There is no `own`: these are Claude Code's or Codex's sessions, and the Agents app reads their transcripts.

With the setting `sessions: own` the facts are the engines' and are made in `src/backend/engine/sessionReports.ts`; when they are sent and what
stays due is as below. A crewmate's session then has a `page` too, a running one `live`, and no `startedBy`
([its sessions in the Agents app](../ARCHITECTURE.md#its-sessions-in-the-agents-app)).

## When

- **Everything,** the agent and all sessions with the past ones: when Crew's backend connects to Pomade, which is at each start of
  either, and at the Agents app's event `provider.ready`, published when it begins to serve the calls.
- **What changed,** a moment after a task or a Group Leader changed: a session became known or got another id, a task closed, opened again or has other words. A
  change of none of these facts, such as a tab's state, sends nothing.

A call has 200 sessions at most. A report that comes again changes nothing, so what was sent is kept in memory only, to spare calls.

**What the Agents app did not take** stays due, and nothing of Crew's waits for it or says so to the Owner (`reports.ts`):

| | Then |
|---|---|
| it is absent, or too old to know the calls | it goes with the next report: the event, a changed fact, or a start |
| it does not answer, or the call broke off | it is tried again after 5, 20 and 60 seconds, then as above |
| it refused one session | the reason is in the backend's log; the session goes again when its facts change, and with everything |

## What is kept

`member-sessions.json` in the app's machine-local state (`memberSessions.ts`), by member: its `earlier` sessions, and the session that
started it once the record names a later one. It holds only what neither a task's record, nor a Group Leader's state, nor a written-down
conversation says.

## Tests

- Unit: each fact over the backend's parts and the kit's fake host (`facts.test.ts`); when a report goes and what stays due (`reports.test.ts`). The
  stand-in for the Agents app checks reports with the kit's own checks (`agents.fixture.ts`).
- `e2e/agents-reports.spec.ts`: a Group Leader starts two crewmates while the Agents app is absent; it comes, a task is closed, Pomade and Crew start again.

## Known limits

- An earlier session of a crewmate that was replaced before Crew kept `member-sessions.json` is not known, and for such a task `startedBy` may name a later session of its starter.
- Tasks and written-down conversations travel with the workspace. Those of another Mac are reported here too, with sessions that have no transcript on this one.
- A `/clear` made while Crew's backend is not running is not followed ([tasks](tasks.md), "Known limits").
