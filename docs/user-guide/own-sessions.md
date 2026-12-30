---
doc: docs/user-guide/own-sessions.md
audience: users
holds: Crew's own sessions — signing the crew in and out, reading a session and writing to it, Inside, limits, what the crew reads, runbooks, and keeping the Mac awake
kind: reference
---

# Crew's own sessions

Crew's own sessions are one of the two ways your crew can work. [The Group Leader](group-leader.md#terminals-or-crews-own-sessions)
says how to switch to them. This page holds for that way alone; with Pomade's terminals, none of it is there.

You ask for work through a group's leader. The command `pomade-crew` is refused in every terminal, but your other agents
can still put up [cards](cards-for-agents.md).

## Sign the crew in

The First Mate, all Group Leaders and everybody in their crews work on one Claude account. Until you sign in, the crew waits.

1. Open **Crew settings**, the gear at the top of Crew's panel or of the Group Leader's screen. Under **The crew’s sign-in** press **Sign in**.
2. Press **Open the page** and sign in on Claude's page. It ends with a code.
3. Copy the code, paste it into **Code** and press **Sign in**.

The settings then say **Signed in as** and your address, with the plan. A line under it appears when a limit of the account is nearly
or fully used. If the code is not taken, press **Get a new code**: a code works once, for a few minutes.

**Sign out** asks once more and says how many crewmates stop. Their work is kept, and the crew waits until you sign in again.

- **Sign in again** in the settings means that Claude no longer takes the sign-in.
- The card **Claude is signed out** stands first in every list until you sign in. Its button **Sign in** opens the settings.
- The card **The allowance is used up** goes by itself when there is some again, and the crew goes on. **Check again** asks at once,
  for example after you changed your plan.

## Read a session and write to it

The wheel in the middle of the Group Leader's screen opens the Group Leader's session. **Open session**, on a crewmate's task or on a card, opens the one behind it.
You see what the agent says and does, line by line.

- **Write in the box** and press Enter. Shift+Enter makes a new line. A crewmate hears you at its next step; until then your line is marked **queued**.
  So does a Group Leader that is in the middle of something, and there **Cancel** stands beside the mark: the Group Leader never gets that message, and your
  words go back into the box if it is empty. Files that went with it have to be added again. If the Group Leader has heard it by then, it stays, and Crew says so.
- **Add files** with the paper clip, by pasting, or by dropping them on the session: up to 25 MB in one message. A crewmate can
  open any of them. A Group Leader reads only text files: up to four in a message, the first 24,000 characters of each.
- **Stop**, or Ctrl+C, ends a crewmate's turn, and the crewmate stays ready for your words. A Group Leader's session has no such button. To keep a crewmate from
  going on, use [Pause or Stop on its task](crewmates.md#pause-stop-and-continue).
- **Show earlier** brings older lines, **New lines** goes to the end, and Cmd+F finds words.

**The line under the box** shows how full the agent's memory of this conversation is, in percent and in tokens. The bar turns yellow from 70% and red
from 85%. After it come the model and its effort, the estimated cost, and who started the agent. A Group Leader's cost and effort are there only when the
Agents app knows them. In a narrow window only the first part stays. **Inside** shows what fills the memory.

The session of a closed task, or a conversation that has ended, can only be read. Its line shows the last count.

## Inside: what an agent was given

**Inside**, at the right of the line above the box, shows what the agent knows and what it has. Looking changes nothing.

- **Context:** how full the agent's memory of this conversation is, and with what.
- **Instructions:** each text the agent was given, with the file it came from. Click one to read it. **changed since** marks a file that is
  different today. A file you kept from the crew is named, marked **not given**.
- **Tools:** what the agent can use.
- **Files:** what it has read with its reading tool.

Claude Code's own instructions are named there, but it does not give out their text. **Refresh** reads all of it again, **Back to session** closes it.

## Limits

**Limits** in the settings hold for all groups:

- **Agents at work at once.** How many work at the same time, 4 until you change it. Team leads, specialists, crewmates and the parts of programs count; Group
  Leaders and the First Mate don't, nor does who only waits. Type any whole number from 1 to 999, or press **−** and **+**; in the field the up and down arrow
  keys do the same. Enter or leaving the field saves what you typed, Esc drops it. What is no such number is not saved, and the old limit still holds. The
  next one waits for a free place. What you start yourself and reviews don't wait, but count.
- **Cost of a crewmate’s task.** $50 until you change it, for each task with its review and its programs. Choose an amount from the list, **No limit**, or
  **Own amount** for one you type in dollars, such as 75 or 12.50. What is no amount above 0 is not saved, and the old limit still holds. A new limit counts
  for tasks under way too, and one that waits goes on when it is under the new limit. A limit you set for one task comes first. Costs are estimates at the
  models' list prices, not your bill. The limit holds for crewmates in Pomade's terminals too: there the Agents app tells the cost after each turn, so a task
  may pass it by a turn.
- **Cost of a team lead’s task.** $50 until you change it, for the [lead](team-leads.md#team-leads) and its whole crew together. Each crewmate's own limit holds too.
- **Sum up a long conversation.** An agent that has gone on for long writes a summary and goes on from it. Sooner costs less, later forgets less. A
  change holds for an agent from the next time its Claude Code starts. A model whose own limit is lower sums up there.

### At a cost limit

The task stops at a safe point, and a card asks you. A team lead's limit stops its whole crew, with one card on the lead; a crewmate of a lead that reaches
its own stops alone.

- **Allow $50 more** sends it on, with that much more: the button names the amount of your setting.
- **No limit for this task** sends it on for good.
- **Stop here** ends it, with its programs and, for a lead, its crew. The task goes back to the backlog, and the work is kept.
- **Another amount:** write it in the field under the card.

[Programs](team-leads.md#programs) count in the limit of the task that started them.

## Your general instructions

**Your general instructions**, in the settings under **What the crew reads**, is on until you turn it off. It covers the Group Leaders and crewmates of all groups; the
[First Mate](first-mate.md#its-settings) has a switch of its own.

- **On:** the crew works by the `CLAUDE.md` of your workspace with all it imports, and by any `CLAUDE.md` in a folder above the project.
- **Off:** those are left out. The crew still reads its own file `Agents/Crew-agent/CLAUDE.md` with its imports, the group's document, your standing
  directions and its runbooks. A crewmate also reads its project's `CLAUDE.md`, or the project's file for crewmates.

A change holds for crewmates that start after it. A Group Leader is told at its next turn, but the old text leaves its conversation only when that is
summed up, or with [Start fresh](group-leader.md#one-long-conversation-and-starting-fresh).

**A project's file for crewmates:** write `.crew/roles/crewmate.md` in a project, and crewmates there read it in place of the project's `CLAUDE.md`. A
line such as `@CLAUDE.md` or `@docs/testing.md` brings another file in. While the file is empty, they read `CLAUDE.md`.
`.crew/roles/team-lead.md` does the same for team leads, and `.crew/roles/specialist.md` for [specialists](../SPECIALISTS.md#what-it-reads), which read their
own folder's `CLAUDE.md` besides.

To give the crew only some of your rules, turn the switch off, attach the file with them in the Group Leader's session, and ask it to make standing directions from it.

## Runbooks

A runbook is guidance the crew follows for one kind of work, such as testing. Press **Runbooks** at the top of the settings. Your choice holds for all groups.

- **Built in:** turn each on or off. **Heartbeat**, off at first, has the Group Leader look over work that waits with nothing to bring it up, or after 55 quiet minutes.
- **Not in Crew yet:** these cannot be turned on. Point at the switch to read why.
- **Yours:** the runbooks you add or make with a Group Leader.
- **Make your own:** ask a Group Leader, for example "Copy Testing rules and always test on a phone". The copy is off until you turn it on, which turns the
  built-in one off. **Open folder** shows the files of your runbooks.

**View** opens a runbook's text. A change reaches crewmates that start after it.

## Keep the Mac awake

**Keep the Mac awake while the crew works**, in the settings under **Your Mac**, is on until you turn it off. With it off, the Mac may fall asleep in the
middle of a task; the work goes on when it wakes.
