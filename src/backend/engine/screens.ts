// What Crew's screens and its command ask while the crew works in its own sessions: the same methods, answers and
// events as with terminals, joined from the engines and from the card files of other agents.

import { dirname, join } from "node:path";

import type { ApiHandler, HostClient } from "pomade-kit/sdk";

import { APP_ID } from "../../app.ts";
import { CARD_METHODS, type CardRow, CARDS_CHANGED, type CardsChanged } from "../../cards/api.ts";
import { SCREEN_EVENT, SCREEN_METHODS } from "../../tasks/onScreen.ts";
import { DIRECTION_METHODS } from "../../directions/api.ts";
import { GROUPS_CHANGED } from "../../groups/api.ts";
import { MATES_CHANGED } from "../../mates/api.ts";
import { PROJECT_METHODS } from "../../projects/api.ts";
import type { CrewmateAnswer } from "../../tasks/api.ts";
import { cardNotices } from "../cardNotices.ts";
import { closedToOthers } from "../closedToOthers.ts";
import type { Git } from "../git.ts";
import { groupRowCounts } from "../groupRowCounts.ts";
import { asJson } from "../params.ts";
import { accountCards, SIGNED_OUT, USED_UP, type AccountCardsOptions } from "./accountCards.ts";
import { cardMethods, type CardMethodsOptions } from "./cardMethods.ts";
import { cardPresses } from "./cardPresses.ts";
import { type RunningGroup, STARTED_NEWS } from "./engines.ts";
import { groupCards } from "./groupCards.ts";
import { mateMethods, type MateMethodsOptions } from "./mateMethods.ts";
import { type OffWay, tellingOffWay } from "./offWay.ts";
import type { OwnShown } from "./cardShapes.ts";
import { taskMethods } from "./taskMethods.ts";
import { ordinaryCards } from "./ordinaryCards.ts";
import { terminalsCalls } from "./terminalsCalls.ts";
import type { TerminalsCrew } from "./terminalsCrew.ts";

const PRESSES_FILE = "engine-card-presses.json";
/** The methods that change nothing, open to every app. */
const READS: readonly string[] = [CARD_METHODS.list, CARD_METHODS.search, CARD_METHODS.read, CARD_METHODS.picture];
/** What an engine tells when a task, a Group Leader or what waits is another. */
const CREW_NEWS: readonly string[] = ["inf:tasks", "inf:tasks:delta", "inf:event"];
/** An engine tells of one step in several parts. */
const SETTLES_MS = 150;
const REFUSED_HERE = "The crew works in Crew’s own sessions, so no Group Leader works in a terminal. Its own tools do this.";
const TASK_READS: readonly string[] = [SCREEN_METHODS.list, SCREEN_METHODS.read];

export type CrewScreensOptions = {
  /** The workspace's folder, with no symlink in it. */
  workspace: string;
  /** The app's machine-local state. */
  state: string;
  git: Git;
  host: () => HostClient | undefined;
  running: () => readonly RunningGroup[];
  /** What the crew of Pomade's terminals left. */
  terminals: Pick<TerminalsCrew, "caller" | "task" | "hasClosed">;
  endedAt: MateMethodsOptions["endedAt"];
  isPassed?: MateMethodsOptions["isPassed"];
  /** The files that wait for the Owner's words. */
  files: CardMethodsOptions["files"];
  /** The one account of every group. */
  account: Pick<AccountCardsOptions, "read" | "tryAgain">;
  /** The cards, the tasks, a Group Leader or what waits is another than it was. */
  changed?: () => void;
  say: (words: string) => void;
};

export type CrewScreens = {
  handlers: Record<string, ApiHandler>;
  /** The groups' cards as they were read last, without those about the account. */
  cards: () => readonly OwnShown[];
  /** What keeps every session from its work, in a few words. */
  hindrance: () => string | undefined;
  /** What an engine told (`EnginesOptions.news`). */
  heard: (groupId: string, channel: string, payload: unknown) => void;
  /** The account is another one than it was, or its limits are. */
  accountChanged: () => void;
  /** Every group's engine was started, or could not be: what is open is known now. */
  started: () => void;
  /** `ready`: Pomade, in the run this id names, has the tabs of its last run open again. One subscription for all, as only the first is told of what was before it. */
  connected: (host: HostClient, ready?: (startId: string) => void) => Promise<void>;
  away: () => void;
  stop: () => void;
};

export function crewScreens({ workspace, state, git, host, running, terminals, endedAt, isPassed, files, account, changed = () => {}, say }: CrewScreensOptions): CrewScreens {
  const publish = (event: string, payload: object): void => void host()?.events.publish(event, payload as CardsChanged).catch((error: unknown) => say(`${event} was not published: ${String(error)}`));
  let isKnown = false;
  const cardsChanged = (change: CardsChanged): void => {
    publish(CARDS_CHANGED, change);
    notices.follow();
    void rowCounts.follow();
    changed();
  };
  const ordinary = ordinaryCards({ workspace, state, git, host, crew: terminals, changed: (change) => cardsChanged(change), say });
  const cards = groupCards({ running, changed: cardsChanged, accountSpeaks: () => ofAccount.hindrance() !== undefined, say });
  const crewCount = async (): Promise<{ mates: number; crewmates: number }> => {
    const boards = await Promise.all(running().map(({ engine }) => engine.ask("inf:tasks:board", []) as Promise<{ tasks: { status: string; activity: string | null }[] }>));
    return { mates: Math.max(1, boards.length), crewmates: boards.flatMap(({ tasks }) => tasks).filter(({ status, activity }) => status === "active" && activity !== null).length };
  };
  const ofAccount = accountCards({ ...account, crew: crewCount, changed: () => accountCardChanged(), say });
  /** The account's card, once for each group's list. */
  const accountRows = (): OwnShown[] => running().flatMap(({ group }) => ofAccount.shown({ kind: "group", id: group.id }) ?? []);
  const openOfCrew = (): ReturnType<typeof cards.rows> => cards.rows().filter(({ row }) => row.state === "open");
  const notices = cardNotices({
    state,
    index: ordinary.store.index,
    files: ordinary.store.files,
    others: () => (isKnown ? [...accountRows().slice(0, 1), ...openOfCrew()].map(({ saved }) => saved) : undefined),
    host,
    source: APP_ID,
    // Pomade gives an app's state as `<its data>/app-state/<app id>`.
    userData: dirname(dirname(state)),
    say,
  });
  const groupOf = ({ path }: CardRow): string | null => [...accountRows(), ...cards.rows()].find(({ row }) => row.path === path)?.groupId ?? null;
  const rowCounts = groupRowCounts({ host, openCards: () => [...accountRows(), ...openOfCrew()].map(({ row }) => row), groupOf, say });
  const accountCardChanged = (): void => {
    // One with no owner is of every list.
    cardsChanged({ cards: [SIGNED_OUT, USED_UP].map((cardId) => ({ cardId, owner: null })) });
    void cards.look();
    crewChanged();
  };
  let settling: NodeJS.Timeout | undefined;
  const crewChanged = (): void => {
    changed();
    settling ??= setTimeout(() => {
      settling = undefined;
      publish(SCREEN_EVENT, { tasks: [] });
      publish(MATES_CHANGED, {});
    }, SETTLES_MS);
  };
  const refused = (): ReturnType<ApiHandler> => asJson({ status: "refused", refusal: REFUSED_HERE } satisfies CrewmateAnswer);
  const presses = cardPresses({ file: join(state, PRESSES_FILE), say });

  const off: OffWay = { card: (cardId) => (ordinary.isTerminals(cardId) ? "terminals" : undefined), task: (task) => (terminals.task(task) ? "terminals" : undefined) };
  const tabs = async (): ReturnType<HostClient["agentTabs"]["list"]> => (await host()?.agentTabs.list()) ?? [];
  const cardsAndTasks = terminalsCalls(tellingOffWay({ ...cardMethods({ ordinary: ordinary.handlers, cards, presses, files, account: ofAccount, workspace }), ...taskMethods({ running }) }, off), { crew: terminals, tabs });

  return {
    cards: cards.rows,
    hindrance: ofAccount.hindrance,
    handlers: {
      ...closedToOthers(cardsAndTasks, [...READS, ...TASK_READS]),
      ...mateMethods({ running, hindrance: ofAccount.hindrance, endedAt, ...(isPassed ? { isPassed } : {}) }),
      ...closedToOthers({ [PROJECT_METHODS.prepare]: refused, [DIRECTION_METHODS.change]: refused, [DIRECTION_METHODS.read]: refused }, []),
    },
    heard(groupId, channel, payload) {
      const group = channel === STARTED_NEWS ? running().find((each) => each.group.id === groupId) : undefined;
      if (group) void presses.resume(groupId, group.engine);
      cards.heard(groupId, channel, payload);
      if (CREW_NEWS.includes(channel) || channel.startsWith("crew:")) crewChanged();
    },
    accountChanged: () => void ofAccount.follow(),
    started: () => {
      publish(GROUPS_CHANGED, {});
      void rowCounts.setAll();
      void ofAccount.follow();
      void cards.look().then(() => {
        isKnown = true;
        notices.follow();
        void rowCounts.follow();
      });
    },
    async connected(pomade, ready = () => {}) {
      await pomade.events.subscribe("agentTab.changed", ({ tab }) => ordinary.tabChanged(tab));
      await pomade.events.subscribe("pomade.ready", ({ startId }) => {
        notices.ready(startId);
        ready(startId);
        ordinary.tryAll();
        void rowCounts.setAll();
      });
      ordinary.tryAll();
      void rowCounts.setAll();
    },
    away: notices.away,
    stop() {
      clearTimeout(settling);
      ofAccount.stop();
      cards.stop();
      ordinary.stop();
    },
  };
}
