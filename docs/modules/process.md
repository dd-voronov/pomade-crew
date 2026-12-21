---
doc: docs/modules/process.md
audience: engineers, product
holds: the ported process — what it is, what it holds, where it lives in code, its checks and its known limits
kind: reference
---

# The ported process

Crew's agents are to be told what Infinitary tells its own. Crew holds that text as files copied from
Infinitary at one pinned commit, changed only where Crew's names differ (the word map) and in a few
reviewed places (the exceptions). A check in every unit test run proves each ported file differs from
its upstream copy only that way, so a later pull of upstream changes is a plain diff. No agent runs
on it yet: each step of the plan that builds a feature serves the text that feature needs.

How a file is ported, the manifest's fields, the word map, tool data and lifted words:
[ARCHITECTURE](../ARCHITECTURE.md), "Ported process".

## What it holds

The [inventory](../process/inventory.md) counts it, generated from the code:

- **Prompts and briefs** — the first mate's and the crewmate's system prompts, the first mate's eleven
  guides, the briefs a crewmate starts from, the questions to decision models.
- **Runbooks** — all 18 of Infinitary's built-in runbooks in a catalog, each on, off, waiting for a
  feature or not ported (`src/process/runbooks/catalog.ts`).
- **Tools** — every tool's name, description and parameters as an agent is served them, and the tool
  inventory: each tool the text names, who is served it and the plan step that builds it
  (`src/process/tools/`). Crew builds no tool yet; what a tool answers when called is ported with the
  tool, in its step.
- **Messages** — what the app tells an agent between its actions (wakes, notes, refusals, report
  intake), indexed with who reads each, what occasions it and the step that sends it
  (`src/process/messages/`).
- **Waiting texts** — ported text no feature reads yet: the live voice call and the personal
  workspace's skills (`src/process/waiting/waiting.ts`).

## The pages

`docs/process/` shows what each agent is told, assembled by the ported code from made-up inputs, and
what Crew holds: start at its [index](../process/index.md). The first mate's page is its system prompt;
its guides, sequences and summary words are on a page of their own. The pages are generated
(`npm run process:pages`) and a unit test fails when one differs from what the code builds, so a change
to the ported text shows up as a diff of the page.

## The skill for ordinary agents

`app/skills/pomade-crew-cards/SKILL.md` teaches an agent the user runs in a Pomade terminal to write a
card with the command `pomade-crew-card`. The manifest's `skills` names it, so it ships with Crew; Crew gives
it to no agent, and its empty tab shows the folder to copy or link (`src/ui/SkillNotice.tsx`).

Crew's own part is in `src/process/pages/cards-skill.template.md`: when to write a card, the command, an
example, and how an agent that is not a crewmate reads the rules. `cardsSkill.ts` beside it puts the ported
card contract in the template's slots, in the words of the command: `crew-card-axi emit` becomes
`pomade-crew-card emit`, the one name it changes. `npm run process:pages` writes the file with the pages.
A sentence of the contract that names something Crew has not built stays as it is; what Crew does not do with
a card is in [cards](cards.md), "Known limits".

## Checks

| Test | Fails when |
|---|---|
| `src/process/portedProcess.test.ts` | a ported file differs from its upstream copy other than by the map, cuts, plumbing, tool data, lifted words and exceptions |
| `src/process/standIns.test.ts` | a stand-in under `src/process/local/` has no manifest row for the module it stands for |
| `src/process/pages/pages.test.ts` | a page of `docs/process/` differs from what the code builds, or the inventory's counts do not add up to the manifest's rows |
| `src/process/pages/cardsSkill.test.ts` | the skill differs from what the code builds, misses a sentence of the contract, or shows an example the card checks refuse |
| `crewmate.test.ts`, `firstmate.test.ts`, `messages/`, `tools/`, `runbooks/`, `waiting/` tests | a text fails to render, or carries Infinitary's name outside a kept web address |

`npm run process:pin` checks the upstream copies against the pinned commit; it needs Infinitary's
checkout, so it is not in the gate.

## Known limits

- A crewmate's brief on the pages joins the parts Infinitary's brief assembly writes; the assembly
  itself (`CrewBrief`) is not ported.
- The first mate's per-turn context block, the commands list a session served commands reads, and the
  wrapper every decision-model question is served in are not ported yet.
- The texts that name each tool on the inventory are found by name: a one-word tool name counts only
  where it reads as a tool (quoted, "`x` tool", or as its command).

Tickets: E-001.
