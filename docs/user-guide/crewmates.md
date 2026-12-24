---
doc: docs/user-guide/crewmates.md
audience: users
holds: asking an agent to start a crewmate, what the project needs, which model the crewmate runs on, where the work goes, what the crewmate does, how to follow, message, pause and stop it, and what happens when Pomade restarts
kind: reference
---

# Crewmates

A crewmate is an agent that Crew starts for one piece of work, in a background tab, in a git worktree and on a
branch of its own. You ask your group's [first mate](first-mate.md) for the work, or an agent you run in a Pomade terminal. The work comes back to you as a card.

## Ask for one

Say what you want in plain words, and that a crewmate is to do it. The agent starts it with `pomade-crew start` and
passes your words on. The skill that comes with Crew covers cards alone: if the agent does not know the command,
tell it to run `pomade-crew --help`.

The crewmate works in the project of the terminal you asked in. A start needs:

- The project's folder to be a git repository of its own, not a folder inside one and not a worktree.
- **Full autonomy** on in the profile of the crewmate's agent. Nobody sits at a crewmate's terminal to answer a permission prompt.
- For delivery through pull requests: GitHub's command `gh`, signed in, a remote on GitHub (`origin`, or the only
  one) and the right to push there.

A start that cannot be done says why, and Crew takes back what it had made for it.

## Which model it runs on

The harder the work, the stronger the model. The agent you ask judges how hard it is, or you say so: "this is a hard
one". Before you change anything, the four levels are:

| Level | Model | Effort |
|---|---|---|
| **Simple** | Sonnet | Medium |
| **Normal** | Opus | Medium |
| **Hard** | Fable | Medium |
| **On demand** | Fable | Extra high |

When nobody says how hard it is, a task is Normal. In
[Crew's own sessions](first-mate.md#terminals-or-crews-own-sessions) that holds for a change; a plan, research or a
review is then Hard, and a quick look or a chore is Simple.

**On demand** is yours alone to ask for: say that you want the on demand model, or the best one. An agent does not choose
it by itself.

Before a start, Crew asks the Agents app which agent has something left for that model:

- **The model is used up:** the crewmate runs on the model of a level near it. Hard takes Normal's; Normal takes Simple's;
  Simple takes Normal's, then Hard's. The agent you asked is told which one and why. On demand takes no other.
- **All of them are used up:** nothing starts, and the agent is told when the first one is back, if that is known,
  and which of the chosen agents was left out because "Allow automatic starts" is off for its account.
  Crew does not start the work by itself then: ask again.
- **Nobody knows what is left,** or the Agents app is off: the crewmate starts, and the agent is told so.

The crewmate is `claude` until you allow others. Name an agent when you ask, and it is that one and no other; a Codex
agent runs on its own model. A crewmate that comes back to a task runs on the model it started on.

The model and effort of each level, and the agents that may be crewmates, are yours to change in
Crew's settings, behind the gear at the top of its panel ([Your cards](cards.md#models-by-difficulty)).

## Where the work goes

A project delivers either to the main branch on this computer (`local-only`) or through a pull request on GitHub
(`direct-pr`). The choice is `delivery` in `.crew/settings.json` in the project's folder. Crew makes that folder at
the first start, with `local-only`, and git does not see it. For one piece of work you can ask for the other way.

A crewmate starts from the main branch on this computer. When its work goes through a pull request, Crew first
compares that branch with the one on GitHub:

- **Yours is behind**, as after every merge on GitHub: the agent asks you whether to pull first. Say yes, and Crew pulls
  and starts the crewmate; say no, and it starts from what you have. Files you have changed are never overwritten: if
  one is in the way, nothing is pulled and the agent tells you which.
- **Yours has commits GitHub does not have:** push them first. The pull request would show them too.

## What happens

- A tab opens behind yours, titled with the task's key and name, such as `QUIZ-1 Add a timer`.
- The crewmate commits on its branch. It never pushes or merges: Crew does that.
- When the work is done, its card comes to Crew: a merge card for a change, a note with **Done** for an answer to a
  question. [Your cards](cards.md#a-crewmates-merge-card) says what each button does.
- A crewmate starts, changes and closes no tasks: it reports on its own and notes what it found for later.
- Crew types into the session of the agent that started it what that agent has to know, such as that the crewmate
  asks it to act, has stopped or has gone quiet. A card that asks you something is yours: the agent is not told
  while it waits for you.
- What you write in **Anything to add?** when your press on the card ends the work goes to that agent too: the
  crewmate is gone by then, so the agent decides whether your words need anything done.
- A crewmate whose session is opened again runs in its agent's normal mode, so it may ask you for permission in its
  terminal.

## Follow, message, pause and stop

**First mate**, the first row in each top-level group of the Projects panel, opens the group's screen: its crewmates at
work, and the cards that wait on you. The number on the row is how many wait. A press on a crewmate opens its task;
"Open terminal" there and on a card shows the crewmate's terminal beside it, and you can type in it.
After a restart of Pomade it also brings the crewmate's session back. A crewmate that was cut off goes on only when you
press "Continue", answer its card or write to it.

For the rest ask the agent, or type in a Pomade terminal:

| Command | What it does |
|---|---|
| `pomade-crew list` | this project's tasks and what each crewmate does now; `--all` for every project |
| `pomade-crew show <task>` | one task, by its key: what was asked, its level, agent, model and effort, its worktree and its history |
| `pomade-crew send <task> "<text>"` | sends the crewmate a message, also in the middle of its turn |
| `pomade-crew pause <task>` | the crewmate finishes the step it is on, then waits; nobody asks it for anything meanwhile |
| `pomade-crew continue <task>` | sends it on, also when its session was stopped or broke off |
| `pomade-crew continue --all` | sends on every crewmate that was at work when Pomade quit; `--group <name>` only those of one group |
| `pomade-crew stop <task>` | ends its session at once, also in the middle of its turn, and closes its tab; the branch and the worktree stay |

A paused crewmate also goes on when you answer its card, or write to it in its own terminal.

**When Pomade quits while crewmates work,** they are cut off: after the start each stands as `cut-off` and does nothing by
itself. Send them on one by one or all at once; each first checks what it had already done. Those you paused or stopped stay so.

A task listed as `open` is work that a crewmate noted for later: nobody has started it.
