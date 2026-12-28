// What the engine's build puts in the Owner's words: every text it changes is counted here by its file, so that those a
// newer Infinitary brings are looked at, and what the agents read stays.

import { readdirSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";

import { ALSO, FOR_AGENTS, leaderWords } from "../../scripts/engine/leaderWords.ts";
import { inOwnersWords } from "./leaderWords.ts";

const engine = new URL("../../engine/", import.meta.url).pathname;
const read = (file: string): string => readFileSync(engine + file, "utf8");
const filesOf = (folder: string, name: RegExp): string[] =>
  readdirSync(engine + folder, { recursive: true, encoding: "utf8" })
    .map((path) => `${folder}/${path}`)
    .filter((path) => name.test(path))
    .sort();
const code = ["src/core", "src/shared", "src/crewHost"].flatMap((folder) => filesOf(folder, /\.ts$/)).filter((path) => !/\.test\.ts$|\.d\.ts$|\.generated\.ts$/.test(path));

/** How many lines of code differ, without those that are comments. */
function changed(path: string): number {
  const text = read(path);
  const said = leaderWords(path, text).split("\n");
  return text.split("\n").filter((line, at) => line !== said[at] && !/^\s*(\/\/|\/?\*)/.test(line)).length;
}

it("leaves no message for the Owner with the process's word", () => {
  const texts = filesOf("src/shared/i18n/messages/en", /\.json$/).map((path) => [path.replace(/^.*\//, "").replace(".json", ""), Object.values(JSON.parse(read(path)) as Record<string, unknown>).map((value) => JSON.stringify(value))] as const);
  const said = texts.map(([name, values]) => [name, values.filter((value) => /first[ -]mate/i.test(value)).length] as const).filter(([, count]) => count > 0);
  expect(Object.fromEntries(said)).toMatchInlineSnapshot(`
    {
      "accounts": 8,
      "automation": 3,
      "batches": 1,
      "card": 43,
      "close": 1,
      "command": 19,
      "correction": 3,
      "crew": 2,
      "crewmate": 7,
      "devices": 69,
      "feed": 29,
      "integrations": 7,
      "kept": 1,
      "knowledge": 4,
      "local": 1,
      "merge": 3,
      "merged": 1,
      "now": 2,
      "panel": 8,
      "past": 1,
      "phone": 30,
      "policy": 1,
      "project": 1,
      "projects": 3,
      "record": 4,
      "refuse": 1,
      "secrets": 9,
      "settings": 165,
      "settle": 1,
      "shell": 13,
      "task": 18,
      "timeline": 1,
      "ui": 2,
      "view": 7,
    }
  `);
  const generated = texts.flatMap(([, values]) => values).join("\n");
  expect(leaderWords("src/shared/i18n/messages.generated.ts", generated)).not.toMatch(/first[ -]mate/i);
});

it("changes these texts in the code, and no other", () => {
  expect(Object.fromEntries(code.map((path) => [path, changed(path)] as const).filter(([, count]) => count > 0))).toMatchInlineSnapshot(`
    {
      "src/core/bootRecovery.ts": 1,
      "src/core/decisions/eventScreenOffer.ts": 1,
      "src/core/devices/computerRestart.ts": 1,
      "src/core/devices/computers.ts": 1,
      "src/core/devices/homeDevices.ts": 1,
      "src/core/dispatcher.ts": 4,
      "src/core/forge/homeForges.ts": 1,
      "src/core/helper/words.ts": 2,
      "src/core/homeMove/arriving.ts": 1,
      "src/core/homeMove/words.ts": 24,
      "src/core/integrations/service.ts": 1,
      "src/core/orchestrator/answerDelivery.ts": 1,
      "src/core/orchestrator/doneClose.ts": 2,
      "src/core/orchestrator/firstmateAgent.ts": 6,
      "src/core/orchestrator/firstmateLane.ts": 1,
      "src/core/orchestrator/firstmateQuiet.ts": 2,
      "src/core/orchestrator/firstmateSeat.ts": 17,
      "src/core/orchestrator/flagship.ts": 5,
      "src/core/orchestrator/hostCards.ts": 11,
      "src/core/orchestrator/hostOps.ts": 5,
      "src/core/orchestrator/idleStallCard.ts": 5,
      "src/core/orchestrator/integrationApprovalCard.ts": 2,
      "src/core/orchestrator/localOrchestrator.ts": 2,
      "src/core/orchestrator/nextMove.ts": 1,
      "src/core/orchestrator/requestStrips.ts": 1,
      "src/core/orchestrator/requestedStarts.ts": 1,
      "src/core/orchestrator/requiredActionCard.ts": 1,
      "src/core/orchestrator/seat.ts": 9,
      "src/core/orchestrator/switchLines.ts": 1,
      "src/core/orchestrator/taskPlacement.ts": 1,
      "src/core/pi/ollamaProfile.ts": 7,
      "src/core/pi/ollamaStream.ts": 1,
      "src/core/pi/session.ts": 2,
      "src/core/secrets/protected.ts": 1,
      "src/core/standby/lock.ts": 1,
      "src/core/standby/words.ts": 22,
      "src/core/tasks/ownToolLines.ts": 1,
      "src/core/tasks/queueWait.ts": 1,
      "src/core/workspace/projectChanges.ts": 1,
      "src/core/workspace/projectSetups.ts": 2,
      "src/crewHost/passed.ts": 1,
      "src/shared/actions.ts": 2,
      "src/shared/cards.ts": 1,
      "src/shared/claudeAccess.ts": 1,
      "src/shared/commandNotice.ts": 1,
      "src/shared/createPanelSlot.ts": 1,
      "src/shared/deviceJoined.ts": 3,
      "src/shared/deviceNames.ts": 2,
      "src/shared/devices.ts": 2,
      "src/shared/diagnostics.ts": 5,
      "src/shared/forges.ts": 2,
      "src/shared/integrations.ts": 9,
      "src/shared/joinByAddress.ts": 2,
      "src/shared/localOrchestrator.ts": 1,
      "src/shared/panelChanges.ts": 1,
      "src/shared/plainProblem.ts": 1,
      "src/shared/recordAttention.ts": 3,
      "src/shared/remoteLogin.ts": 4,
      "src/shared/requiredActions.ts": 1,
      "src/shared/sharing.ts": 1,
      "src/shared/signIns.ts": 1,
      "src/shared/taskHold.ts": 5,
      "src/shared/taskMoves.ts": 1,
      "src/shared/taskPin.ts": 1,
      "src/shared/taskPolicies.ts": 1,
      "src/shared/taskQueue.ts": 3,
      "src/shared/threadLines.ts": 2,
      "src/shared/threadWait.ts": 1,
    }
  `);
});

it("changes nothing but the name, and nothing that an agent reads", () => {
  for (const path of code) if (!(path in ALSO)) expect(leaderWords(path, read(path)).replace(/([Yy]our) Group Leader/g, "$1 first mate"), path).toBe(read(path));
  for (const path of Object.keys(FOR_AGENTS)) {
    expect(read(path), `${path} says nothing of it any more`).toMatch(/your first mate/i);
    expect(leaderWords(path, read(path))).toBe(read(path));
  }
  expect(leaderWords("node_modules/some/index.js", "your first mate")).toBe("your first mate");
});

it("stops the build where a text it names is gone", () => {
  for (const [path, texts] of Object.entries(ALSO)) {
    expect(texts.length).toBeGreaterThan(0);
    expect(() => leaderWords(path, "")).toThrow(`${path} has no text`);
  }
});

it("tells the group's leader from the workspace's First Mate", () => {
  expect(inOwnersWords("First mate only. The first mates wait; a FIRST MATE; first-mate guide.")).toBe("Group Leader only. The Group Leaders wait; a GROUP LEADER; Group Leader guide.");
  const kept = "The First Mate, kunchenguid/firstmate, first mated, needs_firstmate";
  expect(inOwnersWords(kept)).toBe(kept);
});
