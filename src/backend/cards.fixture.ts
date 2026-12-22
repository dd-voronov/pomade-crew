// A cards folder, an index and a writer for the backend's unit tests, in a temp folder of the test's own.

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { type CardOwner, createCard, type EmitCardParams, type SavedCard } from "pomade-kit/cards";
import { createFakeHost, type FakeAgentTabSeed, type FakeHost } from "pomade-kit/fake-host";
import { connect, type HostClient } from "pomade-kit/sdk";
import { onTestFinished } from "vitest";

import manifest from "../../app/manifest.json" with { type: "json" };
import type { CardAgent } from "../cards/api.ts";
import { cardAgents } from "./cardAgents.ts";
import { cardFiles } from "./cardFiles.ts";
import { cardReviews } from "./cardReviews.ts";
import { openCardIndex } from "./cardIndex.ts";
import type { CardStore } from "./emitCard.ts";
import type { FileLinks } from "./fileLinks.ts";

export const NOW = 1_800_000_000_000;
export const QUIZLAB: CardOwner = { kind: "project", id: "quizlab" };
export const BAKERY: CardOwner = { kind: "project", id: "bakery" };

/** The agent of the tests, as Crew keeps it. */
export const AGENT: CardAgent = { tabId: "tab-1", sessionId: "s-1", agentId: "claude", cwd: "/Users/me/ws/quizlab" };

/** A whole PNG of this size, as far as its structure goes; `fill` makes two of one size differ. */
export function png(width: number, height: number, fill = 0): Buffer {
  const chunk = (type: string, data: Buffer): Buffer => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    return Buffer.concat([length, Buffer.from(type, "ascii"), data, Buffer.alloc(4)]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", header), chunk("IDAT", Buffer.from([fill])), chunk("IEND", Buffer.alloc(0))]);
}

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
  const reviews = cardReviews({ files, state: join(tmp, "state") });
  const open: CardStore["index"][] = [];
  const reopen = (): CardStore["index"] => {
    open.pop()?.close();
    const index = openCardIndex(join(tmp, "index.sqlite"), files);
    open.push(index);
    return index;
  };
  onTestFinished(() => {
    reviews.stop();
    open.pop()?.close();
    rmSync(tmp, { recursive: true, force: true });
  });
  return {
    tmp,
    files,
    index: reopen(),
    agents: cardAgents(join(tmp, "state")),
    reviews,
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

/** For a test in which no card names a file. */
export const NO_LINKS: FileLinks = { find: () => Promise.resolve(undefined), shown: () => Promise.resolve([]), fileAt: () => Promise.resolve({ status: "missing" }) };

/** The folder the fake Pomade's workspace stands for. */
export const WORKSPACE = "/Users/me/ws";

/** The kit's fake Pomade with the tests' agent in a tab, and a client of it. */
export async function testPomade(options: { startId?: string; agentTabs?: FakeAgentTabSeed[] } = {}): Promise<{ fake: FakeHost; host: HostClient }> {
  const fake = createFakeHost({
    manifest,
    workspaceRoot: WORKSPACE,
    projects: [
      { id: "quizlab", name: "QuizLab", root: "quizlab" },
      { id: "bakery", name: "Bakery", root: "bakery" },
    ],
    agentTabs: [{ tabId: "tab-1", projectId: "quizlab", agentId: "claude", sessionId: "s-1", title: "Count the shelf", cwd: `${WORKSPACE}/quizlab` }],
    files: { "quizlab/recipe.md": "" },
    sessions: [{ agentId: "claude", sessionId: "s-1", cwd: "quizlab" }],
    ...options,
  });
  const connected = await connect({ transport: fake.transport });
  if (connected.status !== "connected") throw new Error(connected.status);
  onTestFinished(() => connected.host.close());
  return { fake, host: connected.host };
}
