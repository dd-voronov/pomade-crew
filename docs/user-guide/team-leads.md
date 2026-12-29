---
doc: docs/user-guide/team-leads.md
audience: users
holds: work that takes more than one crewmate — team leads and their crews, how they look on the screen, pausing and stopping them, their merge card and your test; specialists; programs
kind: reference
---

# Team leads, specialists and programs

All three are there in [Crew's own sessions](group-leader.md#terminals-or-crews-own-sessions) alone. You ask the [Group Leader](group-leader.md) for the work,
as always; it decides who does it, and your words on that come first.

## Team leads

A team lead is a crewmate with a crew of its own. It owns one large piece of work from the first question to your test.

**When one is started.** By itself for a change that is rated hard, by the Group Leader or by you, in a project with git. You can ask for one, "give this to a
team lead", or against it: "one crewmate is enough". A review, or work done in the project's folder itself, gets none of itself.

**How it works.**

1. It reads the project and asks you on a card, all at once, what only you can decide.
2. When something will look or work differently, it shows you a prototype on a card before it builds, until you agree.
3. It makes a plan and does the work alone or with crewmates it starts. There is one level: its crewmates have no crew.
4. Questions of its crew go to the lead first, and it brings you only decisions about the product, with a note of its own. One it leaves open for 30 minutes
   comes to you by itself. A sign-in, a permission and a cost limit always come to you.
5. Its crew's changes are merged into the lead's own branch, which the lead decides. You get one merge card for the whole.

### On the Group Leader's screen

A lead is a wider box with cards stacked under it. It says how far its plan is and what it does, such as `4 of 6 · waits for its crew`.

- **Unfold its crew** with the button at its right, which shows how many there are, or with a Cmd+click on the lead. The same folds it again.
- **⋯** beside the Group Leader's name has **Unfold all team leads** and **Fold all team leads**.
- **The size of the crew** follows the room. **Make the crew smaller** and **Make the crew larger** in the same menu change it, and so does a pinch. When not
  everybody fits at full size, or you chose a size, a control shows the size, **Full**, **Small** or **Icons**, with **−** and **+**. **Fit** lets the size
  follow the room again.
- **Rest the pointer** on anybody for a summary: the task, what they do at the moment, a lead's plan, team and cost.

**Click a lead** to open it. **Plan**, **Team** and **Cost** stand at the top, then its **Crew**, its programs and the steps of its plan. Click one of the
crew to open that crewmate, and press Esc to come back to the lead. You can write to each in [its session](own-sessions.md#read-a-session-and-write-to-it);
the lead reads what you write to its crewmate.

**Pause, Stop and Continue** on a lead cover its whole crew. Stop asks once more and names how many. A crewmate that you paused by itself stays paused when
the lead goes on.

### Your test at the end

After you press **Merge**, the lead stays. It puts up a card with what to try and one button:

- **I have tested it, it is done:** the lead does the closing work, such as the ticket, the documents and the backlog, as the project's instructions ask, and
  ends. If that changes documents, you get a merge card that lists them.
- **Something is wrong:** write it in the field and press **Chat**. The lead repairs it, you merge the repair, and the card comes again.

While the card waits, the lead takes no place among the [agents at work](own-sessions.md#limits).

## Specialists

A specialist is a crewmate with a role you define, such as a tax advisor: with its own instructions, skills and notes. There are none until you make one, as a
folder in `Agents/Crew-specialists`. [Specialists](../SPECIALISTS.md) says how.

- **Who starts it:** the Group Leader or a team lead, when the work fits. You can ask for it by name.
- **It works by** your instructions for the crew and the project, as a crewmate does, and by its own, which
  [go first](../SPECIALISTS.md#what-it-reads) where they differ.
- **Without asking** it reads, searches the web and writes documents in its project.
- **It asks on a card** before it sends, deletes or changes anything else.
- **Its result**, when the Group Leader started it, comes to you on a card with **Accept** and **Ask for changes**, and waits for your press, whatever you
  chose under [What merges without you](group-leader.md#what-merges-without-you). When a team lead started it, [the lead takes the
  result](../SPECIALISTS.md#how-its-task-ends), as from any of its crew.

On the screen it stands among the crew, and its task says **Specialist** and its role.

## Programs

A program is a script that gives the same kind of work to several agents at once, such as checking six pages, and puts the results together. A crewmate, a
team lead or a specialist starts one. You can ask for one, or leave it to them. A specialist's program only reads.

- **Up to 8 parts** start without asking. That counts all programs of one task. For more, a card names the number and what for, and nothing starts before you
  press its button or say yes to that number in your own words. To never be asked, write `"programsWithoutAsking": true` into
  `Apps/pomade-crew/settings.json`.
- **You see it** as marks on the box of whoever started it, and in its task with how many parts are done.
- **Cost:** the parts count in the limit of the task that started them.
- **Places:** each part counts among the [agents at work](own-sessions.md#limits); whoever started the program takes no place while it waits.
- **Pause, Stop and Continue** on the task cover its program. After Pomade was closed, only unfinished parts run again.
- A project without git runs no programs, and none start while the [runbook](own-sessions.md#runbooks) **Programs** is off.
