/**
 * A choice on the first mate's card which the host carries out
 * (`HostCardChoices`), with Crew's own hand in it: a group's `GROUP.md`
 * changes to the wording the captain saw, and to nothing else.
 */

import { mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { beforeAll, expect, it, vi } from "vitest";
import { fakeCrewmate, fakeCrewTimersEachTest, setup } from "../../../tests/helpers/crewHarness";
import {
  drained,
  notifyProse,
  setup as setupFirstmate,
  toolsOf,
} from "../../../tests/helpers/firstmateHarness";
import { scratchDir } from "../../../tests/helpers/scratchDirs";
import type { HostCardChoices } from "./hostCardChoices";

fakeCrewTimersEachTest();

const YES = "change-group-document";
type Card = {
  refusal(groupId: string, actionIds: readonly string[], body: string): string | undefined;
  change(groupId: string, body: string): string;
};

// Read by Node itself: Crew's code is no part of the engine's type check or bundle.
let documentCard: (options: { documents: object; changed: () => void }) => Card;
let documentsOf: (workspace: string) => object;
beforeAll(async () => {
  const load = (name: string) =>
    import(
      /* @vite-ignore */ pathToFileURL(join(import.meta.dirname, "../../../../src/backend", name))
        .href
    );
  documentCard = (
    (await load("groupDocumentCard.ts")) as { groupDocumentCard: typeof documentCard }
  ).groupDocumentCard;
  documentsOf = ((await load("groupDocuments.ts")) as { groupDocuments: typeof documentsOf })
    .groupDocuments;
});

function group(text: string) {
  const workspace = realpathSync(scratchDir("crew-group-card-"));
  const path = join(workspace, "Apps/pomade-crew/groups/g-quiz/GROUP.md");
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
  const card = documentCard({ documents: documentsOf(workspace), changed: vi.fn() });
  const cardChoices: HostCardChoices = {
    refusal: (ids, body) => card.refusal("g-quiz", ids, body),
    chosen: (id, body) => (id === YES ? card.change("g-quiz", body) : undefined),
  };
  return { cardChoices, read: () => readFileSync(path, "utf8"), write: (to: string) => writeFileSync(path, to) };
}

const change = (before: string, after: string) =>
  `<p>Every crewmate reads this.</p><figure data-inf-wording><blockquote data-inf-before>${before}</blockquote><blockquote data-inf-after>${after}</blockquote></figure>`;
const ACTIONS = [
  { id: YES, label: "Change it", default: true },
  { id: "keep", label: "Keep it" },
];

function shown(at: ReturnType<typeof group>, body: string) {
  const h = setup(fakeCrewmate(), { cardChoices: at.cardChoices });
  const id = h.supervisor.cards.addFirstmateCard({
    id: "fm-ship-day",
    title: "Change the day we ship",
    body,
    actions: ACTIONS,
  });
  h.supervisor.cards.closeOut({ kind: "firstmate" }, "turn-end");
  const press = (action: string, source: "chrome" | "frame" = "chrome") => {
    const before = h.ops.length;
    h.supervisor.cardActions.act(id, action, source);
    return h.ops.slice(before).join("\n");
  };
  return { press };
}

it("puts the wording the captain saw into the document on their press, and says so", () => {
  const at = group("# Quiz\n\nShip on Fridays &amp; never late.\n");
  const said = shown(at, change("Ship on Fridays", "Ship on Mondays")).press(YES);
  expect(at.read()).toBe("# Quiz\n\nShip on Mondays &amp; never late.\n");
  expect(said).toContain("Crew put the wording the card shows into the group's document.");
});

it("changes nothing on another choice, on a script's, and when the wording is not there any more", () => {
  const text = "# Quiz\n\nShip on Fridays.\n";
  const at = group(text);
  const body = change("Ship on Fridays", "Ship on Mondays");
  expect(shown(at, body).press("keep")).not.toContain("Crew");
  expect(shown(at, body).press(YES, "frame")).not.toContain("Crew");
  expect(at.read()).toBe(text);

  const late = shown(at, body);
  at.write("# Quiz\n\nShip when ready.\n");
  expect(late.press(YES)).toContain("Crew did not change the group's document.");
  expect(at.read()).toBe("# Quiz\n\nShip when ready.\n");
});

it("refuses the first mate a card whose change cannot be made, before anybody sees it", async () => {
  const at = group("# Quiz\n\nShip on Fridays.\n");
  const f = setupFirstmate({ silent: true, cardChoices: at.cardChoices });
  notifyProse(f.db, f.agent, "[fm-op] the crew is quiet.", "agent");
  await drained(f.session, 1);
  const emit = async (body: string) => {
    try {
      const card = { id: "ship-day", title: "Change the day we ship", body, actions: ACTIONS };
      const result = await toolsOf(f.specs).get("emit_card")?.execute("emit_card", card);
      return result?.content[0]?.text ?? "";
    } catch (error) {
      return (error as Error).message;
    }
  };
  expect(await emit(change("Ship on Sundays", "Ship on Mondays"))).toContain(
    'The wording in force "Ship on Sundays" is in the document nowhere.',
  );
  expect(f.supervisor.cards.snapshot()).toEqual([]);
  expect(await emit(change("Ship on Fridays", "Ship on Mondays"))).not.toContain("refused");
  expect(f.supervisor.cards.snapshot()).toHaveLength(1);
});
