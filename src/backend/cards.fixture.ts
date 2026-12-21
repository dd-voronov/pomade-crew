// A cards folder, an index and a writer for the backend's unit tests, in a temp folder of the test's own.

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { type CardOwner, createCard, type EmitCardParams, type SavedCard } from "pomade-kit/cards";
import { onTestFinished } from "vitest";

import { cardAgents } from "./cardAgents.ts";
import { cardFiles } from "./cardFiles.ts";
import { openCardIndex } from "./cardIndex.ts";
import type { CardStore } from "./emitCard.ts";

export const NOW = 1_800_000_000_000;
export const QUIZLAB: CardOwner = { kind: "project", id: "quizlab" };
export const BAKERY: CardOwner = { kind: "project", id: "bakery" };

export const CHOICES: NonNullable<EmitCardParams["actions"]> = [
  { id: "buy", label: "Buy flour", default: true },
  { id: "wait", label: "Wait" },
];

export type TestStore = CardStore & {
  tmp: string;
  /** Puts a file into the cards folder as something other than Crew would. */
  drop(path: string, text: string): void;
  /** The index as a start makes it, from the files alone. */
  reopen(): CardStore["index"];
};

export function testStore(): TestStore {
  const tmp = mkdtempSync(join(tmpdir(), "crew-cards-"));
  const files = cardFiles(join(tmp, "cards"));
  mkdirSync(files.folder);
  const open: CardStore["index"][] = [];
  const reopen = (): CardStore["index"] => {
    open.pop()?.close();
    const index = openCardIndex(join(tmp, "index.sqlite"), files);
    open.push(index);
    return index;
  };
  onTestFinished(() => {
    open.pop()?.close();
    rmSync(tmp, { recursive: true, force: true });
  });
  return {
    tmp,
    files,
    index: reopen(),
    agents: cardAgents(join(tmp, "state")),
    drop(path, text) {
      mkdirSync(dirname(join(files.folder, path)), { recursive: true });
      writeFileSync(join(files.folder, path), text);
    },
    reopen,
  };
}

/** A card as its file holds it. */
export function savedCard(id: string, params: Partial<EmitCardParams> = {}, over: { owner?: CardOwner; now?: number } = {}): SavedCard {
  const made = createCard({
    params: { title: "Flour is low", body: "<p>One bag left.</p>", ...params, id },
    writer: { role: "crewmate", session: "s-1", scope: "shelf", meta: "Count the shelf" },
    owner: over.owner ?? QUIZLAB,
    now: over.now ?? NOW,
    newId: "a1",
  });
  if (!made.ok) throw new Error(made.refusal);
  if (made.kind !== "card") throw new Error("A reply, not a card.");
  return made.saved;
}
