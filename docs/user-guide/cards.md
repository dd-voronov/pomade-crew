---
doc: docs/user-guide/cards.md
audience: users
holds: the list of cards in the side panel, a card in the tab, its thread and how to answer it, how the answer reaches the agent, a card with a pull request, the files left out of a merge, and the width setting
kind: reference
---

# Your cards

A card is a question or a note an agent put up for you. Press Crew's icon in Pomade to see the cards of the
project you are in. A new card also comes as a Pomade notice; click it to open the card. The notice goes away
once the card is answered.

## Waiting on you

The side panel lists the open cards, the newest first. Each row shows what the card is (**Decision**,
**Note** or **Merge**), its title, the agent that wrote it and the time.

- A blue dot marks a card you have not opened, or one the agent has changed since.
- The number beside the heading, and the red one on Crew's icon, count what waits in this project.
- **Answered** at the bottom unfolds the cards you answered, and any withdrawn ones.
- Switch the project, and the list follows.
- With nothing open, the panel says **No cards are waiting on you.**

## One card

Click a row to open its card in Crew's tab. The next card opens in the same tab.

- The head names the agent and the project.
- The body scrolls; it fades out at the bottom while there is more to read.
- A merge card has a risk chart. Point at a dot to read what it is about and why.
- What you need to do yourself after a merge is at the end of the body.
- An answered card says what you chose and when; a withdrawn one says why, if a reason was given.
- A link in the body opens where Pomade opens web links.

### What the agent says on a card

When the agent changes a card it can also say something about it, such as what it changed. Its lines are the
card's **Thread**, at the right of the card, the oldest first, each with its time. The thread stays there after
you answer.

In a narrow tab there is no room for both. **Card** and **Thread**, at the top of the card, then switch between
them; the number beside **Thread** counts its lines. A line that comes while the card is open shows the thread.

## Answering

Press a button at the bottom of the card. Your answer is saved with the card, and Crew types it into the session
of the agent that wrote it. Nothing is sent before you press. On the card of an ordinary
agent Crew does nothing else with the button: a **Merge** or **Discard** is carried out by the agent.

- **Anything to add?** takes your own words. They go with whichever button you press, on a note with **Got it**.
- **Decline** is there on a decision that has no button for saying no. A note has **Got it**.
- If the agent changed the card while you were reading, your answer is not taken. The card shows its new state
  and a line that says why.
- What you picked and wrote stays while you look at other cards. It is lost when Crew's tab closes.

### A crewmate's merge card

A crewmate's card names its task, such as `QUIZ-1 Add a timer`. Here Crew does what you press:

- **Merge** ends the crewmate, puts the version the card shows on main as one commit, removes the branch and its
  worktree, and closes the task. The card then says **Merged into main as** with the commit.
- **Discard** deletes the branch and its worktree. It asks once more: press it again to do it.
- **Done**, on a note that answers a task, closes the task.
- **Not merged yet** says what Crew waits for: the crewmate's turn, or an agent at work in the project's folder. It
  goes on by itself. When it names a tab, close that tab.
- **Merge is gone and a line says why:** the branch has a newer commit, or changes that are not committed. The
  crewmate is told, and Merge is back when the card shows the branch as it is.
- **The card is open again after your press:** the merge could not be done, and main is as it was. The reason is in
  the card's thread, and the crewmate is back to put it right.

### A card with a pull request

In a project that delivers through pull requests, the crewmate's work is on GitHub when its card comes up. The end of
the card links to the pull request.

- **Merge the pull request** merges it on GitHub as one commit, then removes the branch, here and there, and the
  worktree. The card says **Merged on GitHub as** with the commit. Your own main branch is not changed: pull when you
  want the work here.
- **Not merged yet** can also mean that checks on GitHub still run, or that GitHub cannot be reached or you are
  signed out of it. It goes on by itself.
- **The card is open again** when a check failed, a review is missing, or the work conflicts with GitHub's main. The
  reason is in the thread, and the crewmate is back to put it right.
- **Discard** also closes the pull request and deletes its branch on GitHub.
- **A note in place of the merge card** means your GitHub account may not merge there. The maintainer decides on
  GitHub. **Done** closes the task and leaves the pull request open.

Crew uses GitHub's own command, `gh`, with the account you signed in with `gh auth login`.

### Files left out of a merge

Private files do not land. Before a crewmate's merge card goes up, Crew compares each file of its branch with the
files in the project's `private` folder, in the workspace's `Knowledge` folder and in Crew's own folder. A file that
is the same as one of those, or nearly the same, is taken out of the branch. The card then has a line **LEFT OUT**
that says how many private files will not land.

- **Show** opens their names, each with the private file it is a copy of.
- **Put back** lets a file land after all, and **Leave out** takes that back. Nothing happens until you press
  **Merge**; the other buttons leave your choice unused.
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

While a question that needs an answer has none, the card's main button is pale, and the line beside the buttons
says **1 question to answer** (or how many). Press the button anyway, and the card takes you to the first such
question. The other buttons work without the answers.

### After you answer

The card shows **You chose** with your button and the time, your picks and your words. You cannot change them.
The line below says whether the agent has the answer:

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
| **The agent is not running. The answer is sent when its session is resumed.** | resume the session in its tab |
| **The agent waits for you in its terminal.** | answer the prompt in its terminal |
| **The agent's tab is on another session now.** | resume the agent's own session |
| **The agent's input box holds text you have not sent.** | send or clear that text |
| **Pomade refused the answer. Crew tries again.** | nothing to do; Crew retries |

An answer too long for one message arrives shortened, and tells the agent where to read it whole.

## The agent, pictures and files

- **Open agent**, at the top of the card, brings up the agent's terminal. If its tab is closed, Crew opens a new
  one and resumes the session. When Crew cannot do that, the button is grey: point at it to read why. It follows the
  agent's tab as that opens and closes.
- Click a picture to see it large, and step through the card's other pictures. Right-click it for **Open in a
  new tab**.
- A card file that lists an attached file shows its name and size. **View** is grey: Crew keeps no copy of it.

## Keys

| Keys | What they do |
|---|---|
| Enter or Space, on a picture in a card | see it large |
| Up and Down arrows, in a picture's menu | move in the menu |
| Escape or Tab, in a picture's menu | close the menu |

## A card file Crew cannot read

Such a file has a row, **Unreadable card file** or **Written by a newer Crew**, with a warning sign and the
file's name. Click it for the file's path and the reason; **Show in files** shows the file in Pomade. Crew
leaves the file as it is. If a newer Crew wrote it, update Crew.

## Card width

The gear at the top of the panel (**Crew settings**) opens the settings. Under **Card width**, a card is
**Regular, 560 px** or **Wide, 800 px**. A card that needs more room, for a wide table or a large picture, is
wider: 800 or 1040 px. No card is wider than the tab.

Under **Skill for agents** the settings name the skill that teaches an agent to write cards and the folder it is
in. Copy or link that folder into an agent's skills folder.
