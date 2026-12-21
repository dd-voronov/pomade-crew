---
doc: docs/process/exceptions.md
audience: the Owner, engineers, product
holds: the exceptions list: each sentence Crew holds differently, with its reason
kind: reference
---

# The exceptions

Every place Crew holds text differently from Infinitary, beyond the names its word map changes, with its reason. Each is one the Owner reviews. The page is generated from the code by `npm run process:pages`, and a unit test fails when it differs from what the code builds: never edit it by hand.

Infinitary's text is shown before Crew's names are applied, Crew's as written in the list; both exactly, in plain-text blocks.

## 1. In `src/core/axi/crewCommandTool.ts`

Crew's card command is any agent's in a Pomade terminal, which names the tab and project; Infinitary's is a task's, reached through that task's channel.

Infinitary:

```text
this shell has no channel to an Infinitary task, so ${tool} cannot reach its task\ncode: NO_CHANNEL\nhelp[1]: Run ${tool} in the shell of a task that has it, while Infinitary is open\n
```

Crew:

```text
this shell is not a terminal of Pomade, so ${tool} cannot tell whose card it is\ncode: NO_CHANNEL\nhelp[1]: Run ${tool} in a terminal of Pomade\n
```

## 2. In `src/core/pi/cardBodyFile.ts`

An agent in a Pomade terminal has no card body folder: the card command reads the file the agent names.

Infinitary:

```text
file not found in the task's card body folder.
```

Crew:

```text
file not found.
```

## 3. In `src/shared/routingPolicy.ts`

Crew compiles with exactOptionalPropertyTypes, which Infinitary does not: a crewmate's answer brief passes its work's kind, which may be undefined. A type only; no word an agent reads changes.

Infinitary:

```text
  shape: { kind?: WorkKind; internal_step?: boolean } | null | undefined,
```

Crew:

```text
  shape: { kind?: WorkKind | undefined; internal_step?: boolean } | null | undefined,
```

## 4. In `src/core/pi/piResources.ts`

Crew's one sentence of its own (CREW_HOST_NOTE in src/process/hostNote.ts), served to the first mate on every backend in the slot Infinitary keeps for host notes: its own part right after the texts it shares with the crewmate, before the commands note and the backend's tool-name rule.

Infinitary:

```text
  const prompt = `${FIRSTMATE_PROMPT_CORE}\n\n${FLEET_WORK}\n\n${FIRSTMATE_CARD_AUTHORING}\n\n${CARD_REPLY}\n\n${FIRSTMATE_HANDOFF}`;

```

Crew:

```text
  const prompt = `${FIRSTMATE_PROMPT_CORE}\n\n${FLEET_WORK}\n\n${FIRSTMATE_CARD_AUTHORING}\n\n${CARD_REPLY}\n\n${FIRSTMATE_HANDOFF}\n\nThe captain is the person this workspace's documents call the Owner.`;

```

## 5. In `src/core/pi/piResources.ts`

Crew's one sentence of its own (CREW_HOST_NOTE in src/process/hostNote.ts), served to every crewmate in the slot Infinitary keeps for host notes, right after the backend note.

Infinitary:

```text
    ...(backend ? [crewmateBackendNote(backend, commandTool)] : []),

```

Crew:

```text
    ...(backend ? [crewmateBackendNote(backend, commandTool)] : []),
    "The captain is the person this workspace's documents call the Owner.",

```

## 6. In `src/core/orchestrator/deliveryWakes.ts`

Crew compiles with exactOptionalPropertyTypes, which Infinitary does not: the write-answered words pass each also-row the first answer's `to`, which may be undefined. A type only; no word an agent reads changes.

Infinitary:

```text
  to?: "firstmate";
  ask: string;
```

Crew:

```text
  to?: "firstmate" | undefined;
  ask: string;
```

## 7. In `src/core/orchestrator/turnWakes.ts`

The usage ledger is mechanism: the type of a task's latest usage row comes from Crew's stand-in. A plumbing entry cannot carry this line, since the type names its method by a string. A type only; no word an agent reads changes.

Infinitary:

```text
import("../storage/usageStore").UsageStore
```

Crew:

```text
import("../../../local/core/storage/usageStore.ts").UsageStore
```

## 8. In `src/core/pi/cardTool.ts`

Upstream only emit_card's parameters read it, and they are the card's schema, not ported (pomade-kit, E-007): exported, so Crew's tool inventory holds the words for whoever builds the card tool.

Infinitary:

```text

function requiredActionsDescription(role: EmitCardRole): string {
```

Crew:

```text

export function requiredActionsDescription(role: EmitCardRole): string {
```

## 9. In `src/core/pi/cardTool.ts`

Upstream only emit_card's parameters read it, and they are the card's schema, not ported (pomade-kit, E-007): exported, so Crew's tool inventory holds the words for whoever builds the card tool.

Infinitary:

```text

const PLAN_PARTS_DESCRIPTION = `
```

Crew:

```text

export const PLAN_PARTS_DESCRIPTION = `
```

## 10. In `src/core/pi/cardTool.ts`

Upstream only emit_card's parameters read it, and they are the card's schema, not ported (pomade-kit, E-007): exported, so Crew's tool inventory holds the words for whoever builds the card tool.

Infinitary:

```text

const BROWSER_BUTTON_DESCRIPTION = [
```

Crew:

```text

export const BROWSER_BUTTON_DESCRIPTION = [
```

## 11. In `src/core/pi/cardTool.ts`

Upstream only emit_card's parameters read it, and they are the card's schema, not ported (pomade-kit, E-007): exported, so Crew's tool inventory holds the words for whoever builds the card tool.

Infinitary:

```text

const BROWSER_PAGE_DESCRIPTION = [
```

Crew:

```text

export const BROWSER_PAGE_DESCRIPTION = [
```

## 12. In `src/core/pi/cardTool.ts`

Upstream only emit_card's parameters read it, and they are the card's schema, not ported (pomade-kit, E-007): exported, so Crew's tool inventory holds the words for whoever builds the card tool.

Infinitary:

```text

const BROWSER_HANDOFF_DESCRIPTION = [
```

Crew:

```text

export const BROWSER_HANDOFF_DESCRIPTION = [
```

## 13. In `src/core/pi/cardTool.ts`

Upstream only emit_card's parameters read it, and they are the card's schema, not ported (pomade-kit, E-007): exported, so Crew's tool inventory holds the words for whoever builds the card tool.

Infinitary:

```text

const BROWSER_SIGN_IN_DESCRIPTION = [
```

Crew:

```text

export const BROWSER_SIGN_IN_DESCRIPTION = [
```
