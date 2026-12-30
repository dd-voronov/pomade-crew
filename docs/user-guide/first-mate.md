---
doc: docs/user-guide/first-mate.md
audience: users
holds: the First Mate of the workspace — switching it on, its row, sending a request to the right group, requests and conversations, drafts, files, calling a request back, what needs you, the panels, what an update of Crew brought, its settings and its two documents, what it answers itself, and what works while it is off
kind: reference
---

# The First Mate

The First Mate stands above all groups. Tell it what you want, and it passes your words to the [Group Leader](group-leader.md) they belong to. You can also
talk an idea over with it, and see on one screen which groups need you. It does no work itself, and you can go on writing to each Group Leader directly.

It is there while your crew works in [Crew's own sessions](group-leader.md#terminals-or-crews-own-sessions), on [the crew's
sign-in](own-sessions.md#sign-the-crew-in). With a crew in terminals its screen says so.

## Switch it on

It is off until you want it. Click **First Mate** under **Workspace** in the Projects panel and press **Turn on**. To turn it off, press the gear on its
screen and use the switch **First Mate**.

**While it is off** it reads and sends nothing, and the groups go on without it. Its screen still shows how the groups stand, your requests and conversations,
its documents and its settings, and you can still call a request back. [What an update of Crew brought](#after-an-update-of-crew) comes too. A message that was
not sorted yet waits until it is on again.

**Its row** shows a number: the groups that need you, the questions of its own, and one for an update of Crew. While it is off only the update counts.

- Click the icon of Workspace to fold its lines away, and again to bring them back. A dot on the icon says that something waits.
- Right-click Workspace and choose **Hide First Mate completely**, or **Show First Mate**. While it is hidden, its questions and an update of Crew
  come as notices, and a click on one opens its screen.

## Send a request

Write in the field at the foot of its screen and press Enter; Shift+Enter makes a new line. A line above the field says where your words went, such as "→ Shop
on its way", and then the task they became.

- **Your words go as you wrote them.** When a message holds work for several groups, each gets its own part.
- **When it cannot tell the group,** it asks **Which group is this for?** and names the likely ones. **Another group** shows all of them. **Don’t send** puts
  the words back into the field.
- **When a group sends it back** as not its own, the First Mate tries the next one. After two groups it asks you.
- **To name an earlier request or conversation,** type `@` and pick it. The First Mate and the group then know which one you mean.
- **To see what you wrote before,** press the up arrow in the empty field.

**Files:** press the paper clip, paste, or drop them on the screen, up to 25 MB in a message. They go along with every request made of that message. Files
without words go nowhere until you say which group they are for.

**The files you sent** are kept in `Apps/pomade-crew/first-mate/files`. The folder button at the top of the screen shows what is there, with the requests and
conversations each file belongs to. Click a file to open it in the Workspace project. **Delete** asks once, and says if something still needs the file. A file
goes by itself with the last request or conversation it belongs to. One that you changed or put there yourself stays until you delete it.

**When a file is gone** before its request reached the group, the First Mate asks you. **Add it again** sends the request on with the file you choose, and
**Send without it** sends the rest.

## Requests and conversations

What you write becomes one of two things, each with a number:

- **A request,** such as `R-12`, goes to a group and is worked on there.
- **A conversation,** such as `C-5`, stays with the First Mate. "What do you think" and "maybe we should" always begin one.

If it cannot tell, it asks. If it chose wrong, press **Request** or **Conversation** on that line: the one switch changes one into the other. A request that
becomes a conversation is called back from its group first. A conversation can become a request this way while you have written only one message in it.

**Click a conversation** to go on with it: what you write then goes there. It opens the files you add, pictures too. If
one is gone, it says so.

**From a conversation to a request.** Press **Make a request**, or ask for it in your words. The First Mate writes a draft. Change its text, take files away,
choose the group under **To**, and press **Send**. Nothing goes out before that, and **Not now** puts the draft away. The group can read the conversation too.

## Call a request back, or send it elsewhere

Click a request to open it; **Call back** also stands on the line above the field right after you sent it.

- **Call back** takes it from its group, however far it has got, and puts your words back into the field if that is empty.
- **Send elsewhere** takes it from its group and gives it to the one you choose.

If the group has begun, you are asked first, with the tasks that would be closed. **Leave it** changes nothing. Closed tasks keep their changes under
[Discarded work that is kept](group-leader.md#discarded-work-that-is-kept). Only work that this request alone began is closed: a task that is finished, was
there before, serves another message too or has something on main stays, and the opened request says why.

**Click a request** to see what came of it, its messages and its way from group to group.

## What needs you

The button with the number of cards, such as **3 cards**, shows the cards of all groups that wait for you around the middle, the oldest first, up to 8. Click
one: the group's screen opens with that card, and you answer it there. A line above the field tells you when another group needs you, and what happened while
you were away.

**The panels** lie at the side: **Groups**, with what each does and its cards, and **Requests** and **Conversations**. Each folds to one line, such as "Groups
· 2 need you · 3 working", and can take the whole side. In a narrow window one is open at a time. Esc closes what is in front.

What is open stays in the lists. What is over goes after 30 days.

## After an update of Crew

One card above the field says which version you have now, which one you had, and the first changes. **All 14 changes**, with the number there are, opens the
whole list. **Got it** closes the card in every window, for good. An update that comes before you press it adds its changes to the same card. The groups
have no card about it.

## What it answers itself

- **Itself:** ideas, whether something should become a group of its own, which group does what, how all groups stand, what lies in which folder, general
  questions, and what became of `R-12`.
- **A Group Leader answers** whatever is about one group: its projects, its work, its cost. The First Mate passes the question on.

It reads the files of your workspace, but not the groups' projects, `Agents`, Crew's own data and files with keys (`.env`). It changes nothing but its two
documents, and those only when you ask.

## Its two documents

**Documents**, at the top of its screen, opens them:

- **WORKSPACE.md** says what the workspace and its main folders are for.
- **CAPTAIN.md** is a short text on you.

Neither is there until you press **Write it** or ask the First Mate to. **Edit** changes one. In a conversation you can say "add to CAPTAIN.md that I test on
a phone", and the reply says what was changed. They lie in `Apps/pomade-crew/first-mate`.

## Its settings

The gear at the top of its screen:

- **First Mate** turns it on and off.
- **Model:** Haiku until you change it, the cheapest and enough for passing on; or Sonnet or Opus. If the one you chose is used up, it takes another and says
  so.
- **Reads the workspace’s CLAUDE.md** is off until you turn it on. Off, it knows less and costs less.

It does not count among the [agents at work](own-sessions.md#limits).

**After Pomade restarts,** a request that has not reached its Group Leader waits until you press **Continue** in that group or write to it.
