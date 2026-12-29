---
doc: docs/user-guide/group-leader.md
audience: users
holds: a group's leader — writing to it, what it does alone and what it asks on a card, what merges without you, new projects, what the crew may do in a project, discarded work that is kept, the group's document, what wakes it, starting fresh and past conversations, what happens when Pomade restarts, and the switch between Pomade's terminals and Crew's own sessions
kind: reference
---

# The Group Leader

Each top-level group in the Projects panel has a Group Leader: one agent that takes what you ask for, splits it into tasks,
starts a crewmate for each and answers for them. You write to it; you need not follow each crewmate. If you don't want to pick the group yourself, write to the
[First Mate](first-mate.md), which passes your words on; such a message says **you, via First Mate** here.

## Write to it

Open **Group Leader**, the first row in the group, and write in the box at the foot of the screen. Your first message starts
it; until then nothing runs. Your crew works [in Pomade's terminals or in Crew's own sessions](#terminals-or-crews-own-sessions):

- **In Pomade's terminals** it runs on the agent and model that Crew's settings give a crewmate of **Normal** difficulty, and
  that agent needs **Full autonomy** on in its profile.
- **In Crew's own sessions** it runs on the model in the row **Group Leader** of Crew's settings, once
  [the crew is signed in](own-sessions.md#sign-the-crew-in).

Your message stands over the box at once, and its answer beside it when its turn ends. A message that cannot be delivered
yet says why and goes by itself later. In Pomade's terminals the usual reason is text you left unsent in its terminal.
In Crew's own sessions a message is marked **queued** until the Group Leader has heard it, and **Cancel** beside it takes it back
([more](own-sessions.md#read-a-session-and-write-to-it)).
When you answer one of the Group Leader's cards there, your answer and what the Group Leader says to it take the place of these lines.

The wheel in the middle opens the whole conversation, and you can write there too. In Pomade's terminals that is the Group Leader's terminal, and
only what you write in the box can be cited later as your word, such as for a standing direction. In Crew's own sessions it is
[its session](own-sessions.md#read-a-session-and-write-to-it), where you can also attach files.

One request may touch several projects of the group. Each gets a crewmate of its own. In Crew's own sessions hard work gets a
[team lead](team-leads.md#team-leads) with a crew.

## What it does alone, and what it asks

- **Alone:** it splits work, starts, briefs, pauses and stops crewmates, answers their questions from what you have said and
  from the group's document, and sends weak work back.
- **On a card:** a request that can be read two ways, a question it cannot answer, work nobody asked for, and anything that
  leaves your computer or deletes something. A merge is your press on the crewmate's card, unless a standing direction of yours or your choice for the group allows it (below).

It works on its own group's projects alone. Asked for work in another group's project, it says which group that is: ask the Group Leader
there.

**Merging without asking.** Tell the Group Leader, say, "Docs only merges without asking", or press **Keep** on such a line in
**Directions**. From then on it merges that work without a card. In Pomade's terminals its next card lists it under **Merged without
asking**. A line you have not approved, or whose words somebody else changed, allows nothing; deleting the line ends it. You can go by
the ratings a crewmate gives its change, too: "Merge without asking when low on everything". Write those in English, in that form; if a rating is
missing or the words are not clear to Crew, you are asked.

### What merges without you

In Crew's own sessions, press **Group** at the top of the Group Leader's screen and choose for this group:

- **Nothing:** you press Merge on every card. So it is until you choose.
- **Low-risk only:** a change rated low on everything merges by itself; every other one asks you.
- **Everything:** every change merges by itself, whatever its risk.

You are told of each such merge afterwards. The choice holds for merges into main, of [team leads](team-leads.md#team-leads) and of single crewmates; a lead decides itself what goes into its own branch.
A direction that says "ask me" still asks, a team lead still waits for your test, and the result of a [specialist](team-leads.md#specialists) that the Group Leader started for your press. The choice is kept on this Mac:
on another one it is **Nothing** until you choose there.

### Directions, settings and projects

**Your directions.** Press **Directions** at the top of the Group Leader's screen to see them all. To change one, double-click it, or press the pencil beside
it: **Enter** saves, **Esc** leaves it as it was, and a click elsewhere saves too. To change whom it is for, drag it between **Every group** and your
group's part, or press the arrow beside it. One that is for a single project or for the Group Leader only stays there; ask the Group Leader to change that.
What you edit or move counts as approved by you. The crew hears of it at its next turn, and the old words no longer hold. If somebody changed the line while you
were writing, nothing is overwritten: you see its new words and yours. In the file of the directions, and in all that your agents read, the
Group Leader is called the first mate.

**Settings.** Ask it to change how careful the work is or how it is delivered, or which
model a level of difficulty gets. The models hold for all your groups. It changes a setting only when you asked for it. In Pomade's terminals it can also
open a project or make it read-only; in Crew's own sessions [you do that yourself](#what-the-crew-may-do-in-a-project).

**New projects.** Ask it for one, or for a folder you have to become one: "make a project for the shop". It prepares the project, and Crew asks you
on a card with the name, the folder, the group, whether it gets a git repository, and the Group Leader's reason. **Create project** (or
**Add project**) creates exactly that; **Not now** creates nothing. In Pomade's terminals, if it does not work out, the card comes back and says why.
In Crew's own sessions the button is **Add project**, or **Start** when work begins with it, and you can change the project's settings on the card. In a
project without git the Group Leader can read the files, and no crewmate works there until you open it. The Group Leader creates no groups, and moves, renames and removes no project.

## What the crew may do in a project

Press **Group** at the top of the Group Leader's screen. Beside each project you choose:

- **Open for work, in a worktree:** each crewmate works in a copy of its own. A project with git starts this way.
- **Open for work, in the folder:** the same choice for a project without git. Crewmates work in the folder itself, one at a time, and nothing takes their changes back.
  Such a project is read-only until you open it.
- **Read-only:** the crew changes nothing there. In Pomade's terminals no crewmate starts there. In Crew's own sessions one may still
  read there to answer a question; any other task waits until you open the project.

**Checks that start a browser** (own sessions). In a group with a read-only project, Crew keeps every command of the crew from writing there. A browser or an
app can't start under that guard. If the checks of another project need one, tick **Its checks start a browser or an app** under that
project. Its commands then run without the guard; Crew looks through the read-only projects after each turn, and a card tells you if anything
there changed. The guard stops mistakes, not a program that is set on getting round it.

## Discarded work that is kept

In Crew's own sessions, discarded work is not lost. Press **Group** at the top of the Group Leader's screen: it is listed under **Discarded work that is kept**. A discarded task
says **Its work is kept.** too. Changes that were not committed are kept as well, but not files that git ignores.

- **Bring it back** puts the work on a branch of its own in the project, whose name begins with `crew-kept/`, and takes it off the list. A line names the branch until you close
  the popup, and **Copy its name** copies it; the task goes on saying where its work is. The branch you are on and your files stay as they are. If you delete that branch later, you can bring the work back again from the task.
- **Delete** deletes that work for good. It asks once more: press it again to do it. This cannot be undone. Your branches and files are not touched, also not a branch the work was brought back on.
- **Delete all** does the same with all that is listed.

Nothing is deleted in a project the crew may only read: open it for work first. When something could not be deleted, a line says why, and that work stays as it was.

In Pomade's terminals a discarded branch is deleted.

## The group's document

The group's document (GROUP.md) says what the group is for and what is agreed for all its projects. The Group Leader
proposes a change on a card that shows the old and the new wording; it is made when you say yes, and exactly as shown. To write it
yourself, press **Group**, then **Edit**, or **Write it** when there is none.

## What wakes it

Besides your messages and your answers to its cards, only its crew: a crewmate that reports, asks something, or stops without a word.

**In Pomade's terminals,** when you answer a crewmate's card, merge, or write to a crewmate
yourself, the Group Leader is not disturbed: it reads of it at its next turn.

**In Crew's own sessions** it also wakes when you do one of these, when checks or a long command end, when a task can start or cannot, and when a used-up model is back.
Nothing wakes it by the clock, unless you turn on the [runbook](own-sessions.md#runbooks) **Heartbeat**.

If it may have missed something you wrote, a card says **Your Group Leader may have missed your message**. **Ask again** sends it once more, **Leave it** does not. (Own sessions.)

## One long conversation, and starting fresh

You talk with the Group Leader in one conversation that goes on for as long as you like. When it gets too long, the agent shortens
it to a summary by itself. What should hold for good belongs in the group's document or in a standing direction.

To begin anew, press **⋯** beside the Group Leader's name and choose **Start fresh**. The next message you write begins a new, clean conversation:
the Group Leader knows the group's document, your standing directions and the open work, and nothing of what you said before. The old
words over the message box go at once. Your crewmates keep working. While the Group Leader is in the middle of a turn, wait until it is done.

**To read an old conversation,** press **⋯**, then **Past conversations**, and click one. They are listed by your first message and their
dates. A short summary, of ten lines at most, is added at the end of each a few minutes after it ended. Each is a text file in your workspace, in `Apps/pomade-crew/groups`, so it goes wherever you sync or commit the workspace.

## After Pomade restarts

The Group Leader does nothing until you act in the group: write to it or to a crewmate, answer its card,
or press [**Continue all**](crewmates.md#after-pomade-was-closed). Your next message brings back the same conversation.

If it was at work when Pomade quit, the line under its name says **cut off when Pomade quit**. **Continue all** sends it on
together with its crewmates, and so does your next message. It first checks what it had already done.

## Terminals, or Crew's own sessions

Your crew works in one of two ways, and **Crew settings**, under **How the crew runs**, switches between them for all groups:

- **Pomade's terminals:** each Group Leader and crewmate is an agent in a terminal tab.
- **Crew's own sessions:** each works inside Crew, on one Claude account that you
  [sign in to on the same page](own-sessions.md#sign-the-crew-in).

In a workspace where you never used Crew, the crew starts in its own sessions. Where you used it before and never chose, it stays in Pomade's terminals.

Choose the other way. The page says what a switch does now, and nothing happens until you press **Switch**. While a crewmate is at work, a
command of its still runs or its merge is landing, the page names it instead; wait until it is done, or pause it. A crewmate that is paused or waits on you does not hold the switch.

**What ends:** the Group Leaders' conversations. New ones begin with your next message. The old ones stay under **Past conversations**.

**What stays:** the tasks, crewmates and cards of each way are its own. They are kept while the other way is on, are not shown there, and are back when
you switch back. Groups, projects, standing directions and the cards of your other agents are there on both.

Crew is away for a few seconds. Your terminals and other tabs are not touched.
