---
doc: docs/user-guide/crewmates.md
audience: users
holds: asking an agent to start a crewmate, what the project needs, which model the crewmate runs on, where the work goes, what the crewmate does, how to follow, message, pause and stop it, its web page, and what happens when Pomade restarts
kind: reference
---

# Crewmates

A crewmate is an agent that Crew starts for one piece of work, in a git worktree and on a
branch of its own. You ask your group's [Group Leader](group-leader.md) for the work. The work comes back to you as a card.

Your crew works in one of two ways, [in Pomade's terminals or in Crew's own sessions](group-leader.md#terminals-or-crews-own-sessions). Where this page names
one of them, it holds for that one alone. In Pomade's terminals a crewmate has a background tab, and you can also ask an agent you run in a terminal for one.

## Ask for one

Tell the Group Leader what you want in plain words. A start needs:

- The project to be [open for work](group-leader.md#what-the-crew-may-do-in-a-project). In a project without a git repository of its own, a crewmate works in
  the folder itself: no worktree, no branch and no merge.
- In Crew's own sessions: [the crew signed in](own-sessions.md#sign-the-crew-in).
- In Pomade's terminals: **Full autonomy** on in the profile of the crewmate's agent. Nobody sits at a crewmate's terminal to answer a permission prompt.
- For delivery through pull requests: GitHub's command `gh`, signed in, a remote on GitHub (`origin`, or the only
  one) and the right to push there.

In Crew's own sessions at most 4 agents of the crew work at once, over all groups. Another task waits for a place and starts by itself. You change the
number in the settings, under [Limits](own-sessions.md#limits). There, hard work gets a crewmate with a crew of its own, and you can define crewmates with a role:
[team leads, specialists and programs](team-leads.md).

**From your own agent** (Pomade's terminals). Say what you want, and that a crewmate is to do it. The agent starts it with `pomade-crew start` and
passes your words on; the crewmate works in the project of that terminal. The skill that comes with Crew covers cards alone: if the agent does not know the command,
tell it to run `pomade-crew --help`. A start that cannot be done says why, and Crew takes back what it had made for it.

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
[Crew's own sessions](group-leader.md#terminals-or-crews-own-sessions) that holds for a change; a plan, research or a
review is then Hard, and a quick look or a chore is Simple.

**On demand** is yours alone to ask for: say that you want the on demand model, or the best one. An agent does not choose
it by itself.

Before a start, Crew asks the Agents app which agent has something left for that model:

- **The model is used up:** the crewmate runs on the model of a level near it. Hard takes Normal's; Normal takes Simple's;
  Simple takes Normal's, then Hard's. The agent you asked is told which one and why. On demand takes no other.
- **All of them are used up:** nothing starts. In Crew's own sessions the task starts by itself once there is some again. In Pomade's terminals
  the agent is told when the first one is back, if that is known,
  and which of the chosen agents was left out because "Allow automatic starts" is off for its account.
  Crew does not start the work by itself then: ask again.
- **Nobody knows what is left,** or the Agents app is off: the crewmate starts, and the agent is told so.

In Crew's own sessions every crewmate runs on the crew's Claude account. In Pomade's terminals the crewmate is `claude` until you allow others. Name an agent when you ask, and it is that one and no other; a Codex
agent runs on its own model. A crewmate that comes back to a task runs on the model it started on.

The model and effort of each level, and the agents that may be crewmates, are yours to change in
Crew's settings, behind the gear at the top of its panel ([Your cards](cards.md#models-by-difficulty)).

## Where the work goes

A project delivers either to the main branch on this computer (`local-only`) or through a pull request on GitHub
(`direct-pr`). The choice is `delivery` in `.crew/settings.json` in the project's folder; without one it is `local-only`. The Group Leader can change it for you. For one piece of work you can ask for the other way.

**In Crew's own sessions** a project with a remote is compared with it at each start, and the crewmate begins from the main branch that is further ahead,
yours or the remote's. You are not asked, and your own branch is not changed.

**In Pomade's terminals** a crewmate starts from the main branch on this computer. When its work goes through a pull request, Crew first
compares that branch with the one on GitHub:

- **Yours is behind**, as after every merge on GitHub: the agent asks you whether to pull first. Say yes, and Crew pulls
  and starts the crewmate; say no, and it starts from what you have. Files you have changed are never overwritten: if
  one is in the way, nothing is pulled and the agent tells you which.
- **Yours has commits GitHub does not have:** push them first. The pull request would show them too.

## What happens

- The crewmate appears around the wheel on the Group Leader's screen. In Pomade's terminals a tab opens behind yours too, titled with the task's key and name, such as `QUIZ-1 Add a timer`.
- The crewmate commits on its branch. It never pushes or merges: Crew does that.
- When the work is done, its card comes to Crew: a merge card for a change, a note with **Done** for an answer to a
  question. [Your cards](cards.md#a-crewmates-merge-card) says what each button does.
- A crewmate, unless it is a [team lead](team-leads.md#team-leads), starts, changes and closes no tasks: it reports on its own and notes what it found for later.
- Crew tells the agent that started it what that agent has to know, such as that the crewmate
  asks it to act, has stopped or has gone quiet. A card that asks you something is yours to answer.
- What you pick in the card or write in **Anything to add?** when your press on the card ends the work goes to that agent too: the
  crewmate is gone by then, so the agent decides whether it needs anything done.
- In Pomade's terminals, a crewmate whose session is opened again runs in its agent's normal mode, so it may ask you for permission in its
  terminal.

## Follow and message

**Group Leader**, the first row in each top-level group of the Projects panel, opens the group's screen: its crewmates at
work, and the cards that wait on you. The number on the row is how many wait. A press on a crewmate opens its task, with its steps, its time, its model and what you asked.

- **In Pomade's terminals,** **Open terminal** there and on a card shows the crewmate's terminal beside it, and you can type in it.
  After a restart of Pomade it also brings the crewmate's session back.
- **In Crew's own sessions,** **Open session** shows [its session](own-sessions.md#read-a-session-and-write-to-it), and you can write to it there.
- **Open in project** opens the same in a tab of the project.

### A crewmate's web page

In Crew's own sessions a crewmate can open web pages in Pomade, to test its work or to look something up. Its task then has a line **Page**; click it to watch the page beside the task.

When only you can go on, for example to sign in, the crewmate puts up a card. Its button opens the page and gives it to you. If Pomade keeps a sign-in for that site,
the card also offers to use it. Press **Return control** over the page when you are done: the crewmate goes on, and the card goes.
What you typed on the card goes to the crewmate first. If the page has stopped meanwhile, the crewmate is told of your press.

## Pause, Stop and Continue

The buttons are at the foot of a crewmate's task.

- **Pause:** the crewmate finishes the step it is on, then waits. It says **Pausing after this step**, then **Paused by you**. A long command runs to its end first.
- **Stop** asks once more, then ends its session at once, also in the middle of a step. The task and its files stay.
- **Continue** sends it on. So does your answer to its card, and in Crew's own sessions a message to it.

A crewmate you paused or stopped stays so when Pomade restarts, and **Continue all** leaves it out.

### After Pomade was closed

Nothing goes on by itself. A bar on the Group Leader's screen says how many wait:

- **Continue all** sends on the group's crewmates and its Group Leader. Each first checks what it had already done.
- **One by one** (own sessions) lists those that wait, each with **Continue**. The same bar stands in Crew's side panel for the crewmates of the project you are in.

Your answer to a crewmate's card, or a message to it, sends that one on too.

### Commands

In Pomade's terminals you can also ask an agent, or type in a terminal:

| Command | What it does |
|---|---|
| `pomade-crew list` | this project's tasks and what each crewmate does now; `--all` for every project |
| `pomade-crew show <task>` | one task, by its key: what was asked, its level, agent, model and effort, its worktree and its history |
| `pomade-crew send <task> "<text>"` | sends the crewmate a message, also in the middle of its turn |
| `pomade-crew pause <task>` | the crewmate finishes the step it is on, then waits; nobody asks it for anything meanwhile |
| `pomade-crew continue <task>` | sends it on, also when its session was stopped or broke off |
| `pomade-crew continue --all` | sends on every crewmate that was at work when Pomade quit; `--group <name>` only those of one group |
| `pomade-crew stop <task>` | ends its session at once, also in the middle of its turn, and closes its tab; the branch and the worktree stay |

A paused crewmate also goes on when you write to it in its own terminal. One that was at work when Pomade quit is listed as `cut-off`.

A task listed as `open` is work that a crewmate noted for later: nobody has started it.
