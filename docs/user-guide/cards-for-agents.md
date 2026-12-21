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

1. Find the skill's folder. Crew's tab, while no card is open in it, names the folder in a notice until you
   press **Got it**. Installing Crew with `pomade apps install` prints it too. It is
   `skills/pomade-crew-cards` inside the installed app, in Pomade's data folder:
   `~/Library/Application Support/pomade/apps/pomade-crew/skills/pomade-crew-cards`.
2. Link or copy that folder into the agent's skills folder. A link follows Crew's updates; a copy does not.
3. Start a new session of the agent.

## What the agent does

Ask for a card in plain words ("put the choice on a card"), or let the agent decide: the skill tells it to
write one when it needs your choice or has a result you should see, and never for progress.

- The agent writes the card with `pomade-crew-card emit`. Crew checks it first; a card that breaks a rule
  is refused with the reason, and the agent corrects it.
- The agent ends its turn and waits for nothing. When you answer, Crew types your answer into its session.
- With `pomade-crew-card show`, `list` and `search` the agent reads the cards there are, so it does not ask you
  twice. `list` and `search` cover its project unless it asks for all.
- Crew merges nothing and deletes nothing when you press a button: your choice goes to the agent, which
  carries it out.
- A card's buttons and questions are all you can answer with: a reply the agent writes on a card is not shown in
  Crew.

The command works only in a terminal of Pomade, with Pomade open.
