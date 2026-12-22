---
doc: docs/user-guide/crewmates.md
audience: users
holds: asking an agent to start a crewmate, what the project needs, where the work goes, what the crewmate does, and how to follow, message and stop it
kind: reference
---

# Crewmates

A crewmate is an agent that Crew starts for one piece of work, in a background tab, in a git worktree and on a
branch of its own. You ask an agent you run in a Pomade terminal to start one. The work comes back to you as a card.

## Ask for one

Say what you want in plain words, and that a crewmate is to do it. The agent starts it with `pomade-crew start` and
passes your words on. The skill that comes with Crew covers cards alone: if the agent does not know the command,
tell it to run `pomade-crew --help`.

The crewmate works in the project of the terminal you asked in. A start needs:

- The project's folder to be a git repository of its own, not a folder inside one and not a worktree.
- **Full autonomy** on in the profile of the crewmate's agent: `claude`, unless you name another of Pomade's
  agents. Nobody sits at a crewmate's terminal to answer a permission prompt.
- For delivery through pull requests: GitHub's command `gh`, signed in, a remote on GitHub (`origin`, or the only
  one) and the right to push there.

A start that cannot be done says why, and Crew takes back what it had made for it.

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
- Crew types into the session of the agent that started it what that agent has to know, such as that the crewmate
  asks it to act, has stopped or has gone quiet. A card that asks you something is yours: the agent is not told
  while it waits for you.
- What you write in **Anything to add?** when your press on the card ends the work goes to that agent too: the
  crewmate is gone by then, so the agent decides whether your words need anything done.
- A crewmate whose session is opened again runs in its agent's normal mode, so it may ask you for permission in its
  terminal.

## Follow, message and stop

Crew's screen has no list of tasks. Ask the agent, or type in a Pomade terminal:

| Command | What it does |
|---|---|
| `pomade-crew list` | this project's tasks and what each crewmate does now; `--all` for every project |
| `pomade-crew show <task>` | one task, by its key: what was asked, its worktree and its history |
| `pomade-crew send <task> "<text>"` | sends the crewmate a message, also in the middle of its turn |
| `pomade-crew stop <task>` | ends an idle crewmate's session and closes its tab; the branch and the worktree stay |

A task listed as `open` is work that a crewmate noted for later: nobody has started it.
