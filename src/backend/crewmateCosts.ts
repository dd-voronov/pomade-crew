// What the crewmates in Pomade's terminals cost, and the limit of each task. When a turn ends, Crew asks the Agents app
// once what the crewmate's session has cost; nothing is asked between turns. A task counts all the sessions its crewmate
// had. Past the limit the crewmate is stopped, as by Stop, and a card of Crew's own asks the Owner.
//
// The amounts, a task's own limit and the card that counts are kept in the app's machine-local state,
// `crewmate-costs/<task's folder>.json`, and never read from the card, a file of the workspace that any agent can write.
// Without the Agents app, or for a model it has no price for, nothing is known and nothing stops.

import { createHash, randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";

import { type CardPlace, cardPaths, namedCardId, type SavedCard } from "pomade-kit/cards";
import type { HostClient } from "pomade-kit/sdk";

import type { CardsChanged } from "../cards/api.ts";
import { COST_BUTTONS, COST_LIMIT, COST_REFUSALS, costCard, type CostLimit, isCostButton, notSentOn, raisedLimit } from "../tasks/costCard.ts";
import { AGENTS_APP } from "../tasks/projectRoster.ts";
import type { TaskRecord } from "../tasks/record.ts";
import { ownerOfProject } from "./caller.ts";
import type { CrewsOwnCards } from "./cardService.ts";
import { type CardStore, emitCard } from "./emitCard.ts";
import type { OwnTask } from "./ownTasks.ts";
import type { SteerCrewmates } from "./steerCrewmates.ts";
import { type TaskFiles, whenThere, writeWhole } from "./taskFiles.ts";

type Kept = {
  /** What each session had cost when a turn of it last ended. */
  sessions: Record<string, number>;
  /** The Owner's own limit for this task. */
  limit?: CostLimit;
  /** The card that asks: its id as Crew names it, the version whose press counts and a mark of all that shows. */
  asked?: { id: string; cardId: string; revision: number; shown: string; limit: number };
};

export type CrewmateCosts = CrewsOwnCards & {
  /** A crewmate's turn ended. */
  turnEnded(folder: string): Promise<void>;
  /** The task closed. */
  forget(folder: string): void;
};

export type CrewmateCostsOptions = {
  /** The app's machine-local state. */
  state: string;
  files: TaskFiles;
  store: CardStore;
  /** Pomade; undefined while it is away. */
  host: () => Pick<HostClient, "apps"> | undefined;
  steering: Pick<SteerCrewmates, "stop" | "pause" | "sendOn" | "heldOf">;
  isLanding: (folder: string) => boolean;
  /** The task with this id. */
  taskOf: (id: string) => OwnTask | undefined;
  /** What a task may spend unless the Owner said otherwise for it. */
  limit?: () => CostLimit;
  changed: (change: CardsChanged) => void;
  say: (words: string) => void;
  now?: () => number;
};

/** The name all these cards carry, so that no crewmate can change or take back the one about itself. */
const SCOPE = "crew-cost";

const markOf = ({ card }: SavedCard): string => createHash("sha256").update(JSON.stringify(card)).digest("hex");

export function crewmateCosts({ state, files, store, host, steering, isLanding, taskOf, limit = () => COST_LIMIT, changed, say, now = Date.now }: CrewmateCostsOptions): CrewmateCosts {
  const fileOf = (folder: string): string => join(state, "crewmate-costs", `${folder}.json`);
  const read = (folder: string): Kept => {
    try {
      const text = whenThere(() => readFileSync(fileOf(folder), "utf8"));
      return text === undefined ? { sessions: {} } : (JSON.parse(text) as Kept);
    } catch (error) {
      say(`the cost kept of ${folder} cannot be read: ${String(error)}`);
      return { sessions: {} };
    }
  };
  const keep = (folder: string, kept: Kept): void => {
    mkdirSync(dirname(fileOf(folder)), { recursive: true });
    writeWhole(fileOf(folder), `${JSON.stringify(kept)}\n`);
  };
  const spentOf = ({ sessions }: Kept): number => Object.values(sessions).reduce((sum, usd) => sum + usd, 0);
  const atWork = (folder: string): TaskRecord | undefined => {
    const found = files.read(folder);
    return found.status === "ok" && found.task.status === "active" && found.task.crewmate && !isLanding(folder) ? found.task : undefined;
  };

  /** What the session has cost so far, its sub-agents included; undefined when that is not known. */
  const costOf = async (sessionId: string): Promise<number | undefined> => {
    const answer = (await host()?.apps.call(AGENTS_APP, "sessions.get", { id: sessionId })) as { session?: { summary?: { costUsd?: unknown } | null } | null } | undefined;
    const usd = answer?.session?.summary?.costUsd;
    return typeof usd === "number" && Number.isFinite(usd) ? usd : undefined;
  };

  /** Puts up the card, or a new version of the one that is open. */
  const ask = (folder: string, task: TaskRecord, kept: Kept, atMost: number, spent: number): Kept => {
    const owner = ownerOfProject(task.projectId);
    const before = kept.asked && store.files.read({ owner, cardId: kept.asked.cardId });
    const id = kept.asked && before?.status === "ok" && before.saved.state === "open" ? kept.asked.id : randomBytes(4).toString("hex");
    const usual = limit();
    const { tabId, sessionId = null, agentId } = task.crewmate ?? { tabId: "", agentId: "" };
    const made = emitCard(store, {
      params: { id, ...costCard({ title: task.title, spent, limit: atMost, step: usual === "none" ? atMost : usual }) },
      writer: { role: "crewmate", session: sessionId ?? tabId, scope: SCOPE, taskId: task.id, meta: `${task.key} ${task.title}` },
      owner,
      agent: { tabId, sessionId, agentId, cwd: null },
      now: now(),
      newId: id,
    });
    if (made.status !== "shown") throw new Error(made.status === "refused" ? made.refusal : "the card was not shown");
    const place: CardPlace = { owner: made.saved.owner, cardId: made.saved.card.id };
    // As the file gives it, which is how a press will find it.
    const written = store.files.read(place);
    const next = { ...kept, asked: { id, cardId: place.cardId, revision: made.saved.revision, shown: markOf(written.status === "ok" ? written.saved : made.saved), limit: atMost } };
    keep(folder, next);
    changed({ cards: [{ cardId: place.cardId, owner: place.owner }] });
    return next;
  };

  const look = async (folder: string): Promise<void> => {
    const sessionId = atWork(folder)?.crewmate?.sessionId;
    if (sessionId === undefined) return;
    const usd = await costOf(sessionId);
    const task = atWork(folder);
    if (usd === undefined || !task) return;
    const before = read(folder);
    const kept = { ...before, sessions: { ...before.sessions, [sessionId]: usd } };
    keep(folder, kept);
    const atMost = kept.limit ?? limit();
    const spent = spentOf(kept);
    if (atMost === "none" || spent < atMost) return;
    ask(folder, task, kept, atMost, spent);
    // A session that cannot be closed now, such as one with work in the background, is at least paused.
    const stopped = await steering.stop({ folder, task }, null);
    if (stopped.status === "refused" && !stopped.paused) await steering.pause({ folder, task }, null);
  };

  const sendOn = async (own: OwnTask, place: CardPlace): Promise<void> => {
    if (!steering.heldOf(own.folder)) return;
    const answer = await steering.sendOn(own);
    if (answer.status !== "refused") return;
    store.files.addMessage(place, { who: "host", text: notSentOn(answer.refusal), at: now() });
    store.index.follow(cardPaths(place).card);
    changed({ cards: [{ cardId: place.cardId, owner: place.owner }] });
  };

  /** Said last: without the Agents app every turn's end would say the same. */
  let said = "";
  return {
    turnEnded: (folder) =>
      look(folder).catch((error: unknown) => {
        const words = `what a crewmate cost was not learned: ${String(error)}`;
        if (words !== said) say(words);
        said = words;
      }),
    isPress: isCostButton,
    press({ place, saved, revision, button }, take) {
      // The card itself refuses a press on a version that is not the one it has now.
      if (saved.state !== "open" || saved.revision !== revision) return take();
      const own = saved.card.taskId === undefined ? undefined : taskOf(saved.card.taskId);
      const kept = own && read(own.folder);
      if (!own || kept?.asked?.cardId !== place.cardId) return COST_REFUSALS.notCrews;
      const { asked } = kept;
      if (asked.revision !== revision || asked.shown !== markOf(saved)) return COST_REFUSALS.changed;
      const taken = take();
      if (!taken.ok || button === COST_BUTTONS.stop) return taken;
      const usual = limit();
      const raised = raisedLimit(asked.limit, usual === "none" ? asked.limit : usual, spentOf(kept));
      keep(own.folder, { ...kept, limit: button === COST_BUTTONS.none ? "none" : raised });
      void sendOn(own, place).catch((error: unknown) => say(`${own.task.key} was not sent on: ${String(error)}`));
      return taken;
    },
    emitRefusal(writer, { id, actions = [] }) {
      return namedCardId(id, writer)?.startsWith(`card-${SCOPE}-`) || actions.some((action) => isCostButton(action.id)) ? COST_REFUSALS.button : undefined;
    },
    forget: (folder) => rmSync(fileOf(folder), { force: true }),
  };
}
