---
doc: docs/user-guide/cards-for-agents.md
audience: users
holds: how to give an agent the skill that teaches it to write cards, and what the agent does with it
kind: reference
---

# Cards for your agents

Any agent you run in a Pomade terminal can put a card in Crew: a question with buttons, or a note with a
result. It uses the command `pomade-crew-card`, and learns it from the skill `pomade-crew-cards`, which
comes with Crew.

## Give the skill to an agent

Crew gives its skill to no agent: which agents write cards is your choice.

1. Find the skill's folder. While your crew works in Pomade's terminals, Crew's settings name it under **Skill for agents**: press the gear at the top of the
   panel. For an installed Crew it is in Pomade's data folder:
   `~/Library/Application Support/pomade/apps/pomade-crew/skills/pomade-crew-cards`.
2. Link or copy that folder into the agent's skills folder. A link follows Crew's updates; a copy does not.
3. Start a new session of the agent.

## What the agent does

Ask for a card in plain words ("put the choice on a card"), or let the agent decide: the skill tells it to
write one when it needs your choice or has a result you should see, and never for progress.

- The agent writes the card with `pomade-crew-card emit`. Crew checks it first; a card that breaks a rule
  is refused with the reason, and the agent corrects it.
- The agent ends its turn and waits for nothing. When you answer, Crew types your answer into its session.
- With `pomade-crew-card close` the agent takes back a card of its own that no longer holds, and with `reply` it
  writes a line in the conversation of one.
- With `pomade-crew-card show`, `list` and `search` the agent reads the cards there are, so it does not ask you
  twice. `list` and `search` cover its project unless it asks for all.
- A button can put a card off to a time ("Not until Monday"), or until a task of Crew's closes. The card closes when you press it, and Crew puts
  the same card up again then, with a notice.
- On these cards Crew merges nothing and deletes nothing when you press a button: your choice goes to the agent,
  which carries it out. A [crewmate's](crewmates.md) cards are another matter:
  [Your cards](cards.md#a-crewmates-merge-card).
- The agent can answer the words you sent with a button: it puts the card up again as a note, with its reply in
  the card's conversation.

The command works only in a terminal of Pomade, with Pomade open.
