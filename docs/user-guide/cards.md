---
doc: docs/user-guide/cards.md
audience: users
holds: the list of cards in the side panel, a card in the tab, its conversation, how to answer it and comment on it, how the answer reaches the agent, a crewmate's merge card and a careful review, a card with a pull request, the files left out of a merge, and Crew's settings
kind: reference
---

# Your cards

A card is a question or a note an agent put up for you. Press Crew's icon in Pomade to see the cards of the
project you are in. A new card also comes as a Pomade notice; click it to open the card. The notice goes away
once the card is answered or withdrawn.

## Waiting on you

The side panel lists the open cards: the newest first while your crew works in Pomade's terminals, the most important first in
[Crew's own sessions](group-leader.md#terminals-or-crews-own-sessions). Each row shows what the card is (**Decision**,
**Note** or **Merge**), its title, the agent that wrote it (for a crewmate, its task) and the time. On the Group Leader's screen a card of a
[team lead or a specialist](team-leads.md) names that role.

- A blue dot marks a card you have not opened, or one the agent has changed since.
- The number beside the heading, and the red one on Crew's icon, count what waits in this project.
- **Answered** at the bottom unfolds the cards you answered, and any withdrawn ones. In Crew's own sessions
  a request to sign in that was taken back is not there.
- Switch the project, and the list follows.
- With nothing open, the panel says **No cards are waiting on you.**

## One card

Click a row to open its card in Crew's tab. The next card opens in the same tab.

- The head names the agent, or the crewmate's task, and the project. In Crew's own sessions it also names the model that wrote the card,
  with its effort where there is room.
- In Crew's own sessions a line under the title says where the work came from: **You asked** with the time and your words, or **You replied** and
  **You chose** when it began on another card. Press it to read all of it.
- The body scrolls; it fades out at the bottom while there is more to read.
- A merge card has a risk chart. Point at a dot to read what it is about and why.
- What you need to do yourself after a merge is at the end of the body.
- An answered card says what you chose and when; a withdrawn one says why, if a reason was given.
- A link in the body opens where Pomade opens web links.

### What the agent says on a card

When the agent changes a card it can also say something about it, such as what it changed. Its lines and yours are the
card's **Conversation**, at the right of the card, the oldest first, each with its time. **crew** is the agent that wrote
the card and **leader** the Group Leader. The conversation stays there after you answer. Crew writes there too, as **app**,
when it could not carry out your press. **working** at its end means the agent is busy since you wrote.

Where there is no room beside the card, the conversation is under its text. **›** hides it: one line above the field then
shows what was said last, and a press on it brings the conversation back.

### When a card changes or ends

In Crew's own sessions a line under the head of a crew's card tells you more:

- **Changed** or **Rewritten**, with the time: the agent changed the card since you saw it. The new parts are marked.
- **Ended.** with the reason: the card asks nothing any more. **Close** puts it away; words you typed go along.
- **Your answer waits.** The agent is paused or stopped, or Pomade was closed. Press **Continue** beside it to send the agent on with your answer.
  Such answers stand first under **Answered**, which counts them.
- **The merge waits.** with the reason, such as a check that still runs. You need do nothing more, unless the line asks you to.

A card with a warning sign is from Crew itself, such as [**Claude is signed out**](own-sessions.md#sign-the-crew-in).

## Answering

Press a button at the bottom of the card. Your answer is saved with the card, and Crew passes it on to
the agent that wrote it. Nothing is sent before you press. To say something without a choice, see
"Write to the agent and leave the card open". On the card of an ordinary agent Crew does nothing
else with the button: a **Merge** or **Discard** is carried out by the agent. On a crewmate's card Crew carries out
Merge, Discard and Done itself.

- **Anything to add?** takes your own words. They go with whichever button you press, on a note too.
- **⌘1** presses the main button, and **⌘2**, **⌘3** and so on the ones before it: each button shows its key. They work wherever the keyboard is
  in Crew's tab, also while you write or pick an answer. A key does what a press on its button does: it asks again where the button
  does, takes you to the question that needs an answer, and does nothing on a button that is off.
- **Decline** is there on a decision that has no button for saying no. A note has **Got it**, or **Done** when
  pressing it closes a crewmate's task.
- A button that discards work asks once more: press it again.
- If the card changed while you were reading, your answer is not taken. The card shows its new state and a line
  that says why.
- What you picked and wrote and did not send stays with the card, also when you close Crew's tab or the agent changes
  the card.

### Write to the agent and leave the card open

- **Chat** sends the words in **Anything to add?** without a choice. The card stays open, and the agent answers in the
  conversation or changes the card.
- **Files:** press the paper clip in the field, drop files on the card, or paste a picture. Each waits above the field, and **×** takes
  it away. They go with **Chat** or with any button of the card, up to 25 MB together. Crew says why it does not take one.
- Files are there on the cards of Crew's own sessions. An agent in a terminal takes text only.
- If you picked options and press **Chat**, your picks go along. **settings · 3 values** under your message shows them.
- **A comment on a part:** press **Comment** at the top of the card, then click a part, such as a paragraph, a picture or
  an option, or select words. Write in the small box and press Enter. While **Comment** is on, a click only picks; press
  **Done** to stop.
- **Your comments** wait in the conversation, marked **Not sent**, each with **Edit** and **Remove**. Click a comment's
  quote to see its part. If the agent takes a part out of the card, its comment says **This part is no longer in the
  card** and still quotes it.
- **Send 2 comments** (or how many) takes the place of **Chat** while comments wait, and sends them with your words.
- **A button of the card** sends your words and comments too, with your choice.
- **Not delivered yet.** under what you sent means the agent does not have it yet; the reasons are below.

### A crewmate's merge card

A [crewmate's](crewmates.md) card names its task, such as `QUIZ-1 Add a timer`. Here Crew does what you press:

- **Merge the branch** ends the crewmate, puts the version the card shows on main as one commit, removes the branch
  and its worktree, and closes the task. The card then says **Merged into main as** with the commit. When the work
  is to go on after the merge, the task stays open instead: Crew makes the branch and the worktree again and brings
  the crewmate back.
- **Discard** ends the crewmate and drops the task; nothing of the work gets on main. It asks once more: press it
  again to do it. A card whose work goes on has **Not now** in its place, which only answers the crewmate.
  - In Crew's own sessions the work is kept under **Group**, at the top of the Group Leader's screen, where you can [bring it back or delete it](group-leader.md#discarded-work-that-is-kept).
  - In Pomade's terminals the branch and its worktree are deleted, with every commit that is not on main. While there are changes
    that are not committed, nothing is discarded.
- **Review carefully** (own sessions) has a second crewmate read the change before you merge. If it finds something only you can decide, you get a card; clear
  mistakes go back to the crewmate that made them. Then the merge card comes again. The button is not there when the work already gets such a review.
- **Done**, on a note that is a task's answer, ends the crewmate and closes the task. A branch with work that is not
  on main stays.
- **Anything to add?** with these buttons stays on the card and in the task's history. It also goes to the agent that
  started the crewmate, which decides whether your words need anything done. With a merge after which the work goes
  on, it goes to the crewmate instead. What you picked in the card goes the same way, also when you write nothing. In Pomade's terminals,
  if you neither write nor pick anything with a merge or with **Done**, no agent is told.
- **Not merged yet.** (or **Not discarded yet.**, **The task is not closed yet.**), in Pomade's terminals, says what Crew waits for, such as
  the crewmate's turn, its question or your unsent text in its terminal, or an agent at work in the project or the
  worktree. It goes on by itself. When it names a tab, close that tab.
- **Merge is gone and a line says why** (Pomade's terminals): the branch has a newer commit or changes that are not committed, or it is
  gone. The crewmate is told, and Merge is back when the card shows the branch as it is.
- **The card is open again after your press** (Pomade's terminals): it could not be done, and main is as it was. The reason is in the
  card's conversation, and the crewmate is back to put it right.
- **It does not fit main** (own sessions): the card says that the merge waits. The crewmate repairs the work, and then it merges by itself. If it has become
  another work by then, you are asked again.

A [team lead](team-leads.md#your-test-at-the-end) stays after its merge and asks you to test the work. A [specialist](team-leads.md#specialists) that the Group Leader started shows its result on a card with
**Accept** and **Ask for changes**. A task that has reached its cost limit [asks whether it goes on](own-sessions.md#at-a-cost-limit).

### A card with a pull request

In a project that delivers through pull requests, the crewmate's work is on GitHub when its card comes up. The end of
the card links to the pull request.

- **Merge the pull request** merges it on GitHub as one commit, then removes the branch and the
  worktree here, and closes the task. In Pomade's terminals the branch on GitHub goes too; in Crew's own sessions it stays there, unless
  GitHub is set to delete merged branches. The card then says **Merged on GitHub as** with the commit. Your own main branch is not
  changed: pull when you want the work here. Work that goes on gets its branch again from GitHub's main, and its next
  card a new pull request.
- **Not merged yet.**, or **The merge waits.** in Crew's own sessions, can also mean that checks on GitHub still run, that GitHub cannot be reached, or that `gh` is
  missing or signed out.
- **The card is open again** (Pomade's terminals) when a check failed, a review is missing, the work conflicts with GitHub's main or has
  to be brought up to date with it, or the pull request was closed there. The reason is in the conversation.
- **Discard** (Pomade's terminals) also closes the pull request and deletes its branch on GitHub. If GitHub does not let Crew close it, the
  card says that it is still open. In Crew's own sessions such a card has **Not now** in its place; to drop the work, tell the Group Leader.
- **A note in place of the merge card** means your GitHub account may not merge there. The maintainer decides on
  GitHub. **Done** closes the task and leaves the pull request open. A note on work that goes on has **Got it**.

Crew uses GitHub's own command, `gh`, with the account you signed in with `gh auth login`.

### Files left out of a merge

Private files do not land. Before a crewmate's merge card goes up, Crew compares each file its branch adds or
changes with the files in the project's `private` folder, in the workspace's `Knowledge` folder and in the folder
where Crew keeps cards and tasks, `Apps/pomade-crew`. A file that is the same as one of those, or nearly the same,
is taken out of the branch. The card then has a line **LEFT OUT** that says how many private files will not land.

- **Show** opens their names, each with the private file it is a copy of.
- **Put back** lets a file land after all, and **Leave out** takes that back.
  - In Pomade's terminals nothing happens until you press the merge button; the other buttons leave your choice unused.
  - In Crew's own sessions your choice goes to the crewmate at once, and Merge is off until the card's next version, so that you see what lands.
- Crew does not ask again about a file you put back, unless its content changes.
- After the merge the line says what did not land and what landed on your word.

Crew does not see private text that was pasted into another file, a picture that was saved again, or a private file
of a line or so. Read the change yourself when that matters.

### Questions in a card

A card can ask questions in its body. Pick an option, or pick **Something else** and write your own.

| Mark | What it means |
|---|---|
| **Recommended** | the agent advises it, and you still have to pick |
| **Default**, with a blue ring | this is what the agent gets if you leave the question alone |
| **As built** | how it works today |

Where the agent weighed the options, they stand on a chart, and you pick one by a press on it. With two qualities the best
option for both is in the upper right corner. With more, each option has a figure of its own, or bars on a narrow card: the bigger,
the better. **Why, as a table** opens the reasons, and so does the pointer over an option.

Under **Anything to add?** the card counts its questions, such as **1 of 3 picked · 2 defaults**: you answered one, and the
other two go with their default. **‹** and **›** beside it take you from question to question, and a press on the count takes you to the next
one you have not picked.

While a question that needs an answer has none, the card's main button is pale, and the count ends in
**1 to answer** (or how many). Press the button anyway, and the card takes you to the first such
question. The other buttons work without the answers.

### A plan

In Crew's own sessions a plan with several parts shows **When each part and step starts**: a row for each part, and one with
**You** for each step only you can do. A bar shows the order in which they start, not how long they take. A dashed line leads
to what a part waits for, and a dashed bar is a part that comes only with one of your choices.

- **Careful review**, under a part, has a second crewmate read that part's change before you merge it. Where the agent advises
  it, the box is ticked already and says **Recommended**.
- **Critique** has another agent read the plan and say what is weak in it. Words in **Anything to add?** go to it. The card
  stays open, and what you picked stays. A line over the parts says how far it is, and in the end how much it found. The agent that wrote the plan
  gets the findings and may change the plan; then the button says **Critique again**. If the critique did not run, the line
  says why, and you can press **Critique** once more.

### After you answer

The card shows **You chose** with your button and the time, your picks and your words. You cannot change them.
On a press Crew carries out, the line below says what Crew is doing or did.

For any other answer to an agent in a terminal it says whether the agent has it. In Crew's own sessions an answer goes to the agent by itself; one that waits for you
says [**Your answer waits.**](#when-a-card-changes-or-ends)

In Crew's own sessions a card can have a button that opens nothing, such as a sign-in to GitHub. The card says so, sends your press as your
answer and stays open until the reply.

- **Delivered to the agent**, with the time: it was typed into the agent's session.
- **Not delivered yet.**, then the reason. Crew keeps the answer and tries again by itself; you do not have to
  answer again.

| The reason | What it means, and what you can do |
|---|---|
| **It is being sent.** | wait a moment |
| **Crew is not connected to Pomade.** | it goes once Crew is connected |
| **Pomade is still opening its tabs.** | it goes once Pomade has opened them |
| **Crew does not know which agent wrote this card.** | Crew cannot send it; tell the agent yourself |
| **The agent's session is not open in any tab.** | open the session: **Open agent** |
| **The agent is not running. It is sent when its session is resumed.** | resume the session in its tab |
| **The agent waits for you in its terminal.** | answer the prompt in its terminal |
| **The agent's tab is on another session now.** | resume the agent's own session |
| **The agent's input box holds text you have not sent.** | send or clear that text |
| **The crewmate is paused or stopped. It is sent once the crewmate goes on.** | nothing to do, or press **Continue** |
| **Pomade refused it. Crew tries again.** | nothing to do; Crew retries |

An answer too long for one message arrives shortened, and tells the agent where to read it whole.

## The agent, pictures and files

- **A file you sent** is under your message. Press it to see it. Crew keeps its own copy, outside your projects, so it never gets into a branch.
- **Open session**, at the top of a card from Crew's own sessions, opens [the session](own-sessions.md#read-a-session-and-write-to-it) of the agent behind it.
- **Open agent**, at the top of any other card, brings up the agent's terminal. If its tab is closed, Crew opens a new
  one and resumes the session. The card of a crewmate leads to that crewmate, also after `/clear` in its terminal. When Crew cannot do that, the button is grey: point at it to read why. It follows the
  agent's tab as that opens and closes.
- Click a picture to see it large, and step through the card's other pictures. Right-click it for **Open in a
  new tab**.
- A card file that lists an attached file shows its name and size. **View** is grey: Crew keeps no copy of it.

## Find words in a card

Press **⌘F** while a card is open. The field takes the place of the card's head and says how many matches there are, in the text and in
the conversation. Enter or **↓** goes to the next, Shift+Enter or **↑** to the one before, Escape closes the search. In a session or a
terminal beside the card, ⌘F searches there.

## Keys

| Keys | What they do |
|---|---|
| Enter, in **Anything to add?** | send, as **Chat** does |
| Cmd+F | find words in the card |
| Shift+Enter, in **Anything to add?** or a comment's box | a new line |
| Escape, while a comment's box is open or **Comment** is on | close the box, then stop commenting; the card stays |
| Enter, in a comment's box | add the comment |
| Cmd+Enter, in a comment's box | send all comments at once |
| Enter or Space, on a picture in a card | see it large |
| Up and Down arrows, in a picture's menu | move in the menu |
| Escape or Tab, in a picture's menu | close the menu |

## A card file Crew cannot read

Such a file has a row, **Unreadable card file** or **Written by a newer Crew**, with a warning sign and the
file's name. Click it for the file's path and the reason; **Show in files** shows the file in Pomade. Crew
leaves the file as it is. If a newer Crew wrote it, update Crew.

## Settings

The gear at the top of the panel (**Crew settings**) opens the settings, and so does the one in the top row of a Group Leader's screen. They are for every project, and a change
is saved at once. At the right of their title is the version of Crew you have. Two of them have pages of their own: [how the crew runs](group-leader.md#terminals-or-crews-own-sessions), and
[what is there only in Crew's own sessions](own-sessions.md): the crew's sign-in, runbooks, limits, your general instructions and keeping the Mac awake.

### Models by difficulty

A task is **Simple**, **Normal**, **Hard** or **On demand**. For each, choose the model and how much it reasons.
Who says how hard it is depends on [how the crew runs](group-leader.md#terminals-or-crews-own-sessions):

- **In Pomade's terminals,** the agent that starts the crewmate says it. A task with no word on it is Normal.
- **In Crew's own sessions,** the Group Leader says it. If it does not, a change is Normal, a plan, research or a review
  is Hard, and a quick look or a chore is Simple. A task that is hard to place is Normal. The section is called
  **Models** there, and the Group Leaders have a row of their own.

In Crew's own sessions, Group Leaders run on Normal's model when their own is used up.

At the right, **A start right now** shows what a crewmate would get at this moment:

- **Opus on claude**, *62% left*: the model, the agent, and how much of its limit is left. In Crew's own sessions no agent is named.
- **Sonnet on claude**, *Opus is used up until 6:40 PM*: the level's own model is used up, so another level's is taken.
  Hard takes Normal's; Normal takes Simple's; Simple takes Normal's, then Hard's. On demand takes no other.
- **No start**, in red: nothing can start, with the reason and, when it is known, the time from which it can.

A model or a reasoning marked **(missing)** is one your agents no longer have. Crew keeps it until you choose another.

### Agents for crewmates

This part is there with Pomade's terminals. Tick the agents that may work as crewmates. Crew starts the ticked one with the most left. With none ticked, no
crewmate starts. An agent marked *missing* is gone from Pomade; untick it to take it off the list.

The models, the agents and their limits come from the Agents app. While it is off, you see the models you chose and
cannot change them.

### Card width

A card is **Regular, 560 px** or **Wide, 800 px**. A card that needs more room, for a wide table or a large picture, is
wider: 800 or 1040 px. No card is wider than the tab.

### Skill for agents

This part is there with Pomade's terminals. Under **Skill for agents** the settings name the skill that teaches an agent to write cards and the folder it is
in. Copy or link that folder into an agent's skills folder.
