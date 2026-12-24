---
doc: docs/user-guide/first-mate.md
audience: users
holds: a group's first mate — writing to it, what it does alone and what it asks on a card, new projects, the group's document, what wakes it, starting fresh and past conversations, and what happens when Pomade restarts
kind: reference
---

# The first mate

Each top-level group in the Projects panel has a first mate: one agent that takes what you ask for, splits it into tasks,
starts a crewmate for each and answers for them. You write to it; you need not follow each crewmate.

## Write to it

Open **First mate**, the first row in the group, and write in the box at the foot of the screen. Your first message starts
it; until then nothing runs. It runs on the agent and model that Crew's settings give a crewmate of **Normal** difficulty, and
that agent needs **Full autonomy** on in its profile.

Your message stands over the box at once, and its answer beside it when its turn ends. A message that cannot be delivered
yet says why and goes by itself later. The usual reason is text you left unsent in its terminal. The wheel in the middle opens that terminal, where you can type too;
only what you write in the box can be cited later as your word, such as for a standing direction.

One request may touch several projects of the group. Each gets a crewmate of its own.

## What it does alone, and what it asks

- **Alone:** it splits work, starts, briefs, pauses and stops crewmates, answers their questions from what you have said and
  from the group's document, and sends weak work back.
- **On a card:** a request that can be read two ways, a question it cannot answer, work nobody asked for, and anything that
  leaves your computer or deletes something. A merge is your press on the crewmate's card, unless a standing direction of yours allows it (below).

It works on its own group's projects alone.

**Merging without asking.** Tell the first mate, say, "Docs only merges without asking", or press **Keep** on such a line in
**Directions**. From then on it merges that work without a card, and its next card lists it under **Merged without
asking**. A line you have not approved, or whose words were changed, allows nothing; deleting the line ends it. You can go by
the ratings a crewmate gives its change, too: "Merge without asking when low on everything". Write those in English, in that form; if a rating is
missing or the words are not clear to Crew, you are asked.

**Settings.** Ask it to open a project or make it read-only, to change how careful the work is or how it is delivered, or which
model a level of difficulty gets. The models hold for all your groups. It changes a setting only when you asked for it.

**New projects.** Ask it for one, or for a folder you have to become one: "make a project for the shop". It prepares the project, and Crew asks you
on a card with the name, the folder, the group, whether it gets a git repository, and the first mate's reason. **Create project** (or
**Add project**) creates exactly that; **Not now** creates nothing. If it does not work out, the card comes back and says why. In a
project without git the first mate can read the files, and no crewmate works there until you open it. The first mate creates no groups, and moves, renames and removes no project.

**The group's document** (GROUP.md) says what the group is for and what is agreed for all its projects. The first mate
proposes a change on a card that shows the old and the new wording; it is made when you say yes, and exactly as shown.

## What wakes it

Only its crew: a crewmate that reports, asks something, or stops without a word. When you answer a crewmate's card, merge, or write to a crewmate
yourself, the first mate is not disturbed: it reads of it at its next turn.

## One long conversation, and starting fresh

You talk with the first mate in one conversation that goes on for as long as you like. When it gets too long, the agent shortens
it to a summary by itself. What should hold for good belongs in the group's document or in a standing direction.

To begin anew, press **⋯** beside the first mate's name and choose **Start fresh**. The next message you write begins a new, clean conversation:
the first mate knows the group's document, your standing directions and the open work, and nothing of what you said before. Your crewmates
keep working. While the first mate is in the middle of a turn, wait until it is done.

**To read an old conversation,** press **⋯**, then **Past conversations**, and click one. They are listed by your first message and their
dates. A short summary, of ten lines at most, is added at the end of each a few minutes after it ended. Each is a text file in your workspace, in `Apps/pomade-crew/groups`, so it goes wherever you sync or commit the workspace.

## After Pomade restarts

The first mate does nothing until you act in the group: write to it or to a crewmate, answer its card,
or press **Continue all**. Your next message brings back the same conversation.

If it was at work when Pomade quit, the line under its name says **cut off when Pomade quit**. **Continue all** sends it on
together with its crewmates, and so does your next message. It first checks what it had already done.

## Terminals, or Crew's own sessions

Your crew works in one of two ways, and **Crew settings**, under **How the crew runs**, switches between them for all groups:

- **Pomade's terminals:** each first mate and crewmate is an agent in a terminal tab.
- **Crew's own sessions:** each works inside Crew, on one Claude account that you sign in to on the same page.

Choose the other way. The page says what a switch does now, and nothing happens until you press **Switch**. While a crewmate is at work or
its merge is landing, the page names it instead; wait until it is done, or pause it. A crewmate that is paused or waits on you does not hold the switch.

**What ends:** the first mates' conversations. New ones begin with your next message. The old ones stay under **Past conversations**.

**What stays:** the tasks, crewmates and cards of each way are its own. They are kept while the other way is on, are not shown there, and are back when
you switch back. Groups, projects, standing directions and the cards of your other agents are there on both.

Crew is away for a few seconds. Your terminals and other tabs are not touched.
