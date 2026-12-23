// What Crew's screens and its command ask while the crew works in its own sessions: the same methods, answers and
// events as with terminals, joined from the engines and from the card files of other agents.

import { basename, dirname, join } from "node:path";

import type { ApiHandler, HostClient } from "pomade-kit/sdk";

import { APP_ID } from "../../app.ts";
import { CARD_METHODS, type CardRow, CARDS_CHANGED, type CardsChanged } from "../../cards/api.ts";
import { SCREEN_EVENT, SCREEN_METHODS } from "../../tasks/onScreen.ts";
import { DIRECTIONS_CHANGED } from "../../directions/api.ts";
import { type GroupList, GROUPS_CHANGED } from "../../groups/api.ts";
import { MATES_CHANGED } from "../../mates/api.ts";
import { PROJECT_METHODS } from "../../projects/api.ts";
import type { CrewmateAnswer } from "../../tasks/api.ts";
import { cardNotices } from "../cardNotices.ts";
import { closedToOthers } from "../closedToOthers.ts";
import { DIRECTIONS_FILE, directionLists } from "../directionLists.ts";
import { directionService } from "../directionService.ts";
import type { Git } from "../git.ts";
import { groupDocuments, groupsFolderOf } from "../groupDocuments.ts";
import { groupRowCounts } from "../groupRowCounts.ts";
import { groupService } from "../groupService.ts";
import { asJson } from "../params.ts";
import { accessFolderOf } from "../projectAccess.ts";
import { watchFolder } from "../watchFolder.ts";
import { accountCards, SIGNED_OUT, USED_UP, type AccountCardsOptions } from "./accountCards.ts";
import { cardMethods } from "./cardMethods.ts";
import { cardPresses } from "./cardPresses.ts";
import { type RunningGroup, STARTED_NEWS } from "./engines.ts";
import { groupCards } from "./groupCards.ts";
import { mateMethods } from "./mateMethods.ts";
import type { OwnShown } from "./cardShapes.ts";
import { taskMethods } from "./taskMethods.ts";
import { ordinaryCards } from "./ordinaryCards.ts";

const PRESSES_FILE = "engine-card-presses.json";
/** The methods that change nothing, open to every app. */
const READS: readonly string[] = [CARD_METHODS.list, CARD_METHODS.search, CARD_METHODS.read, CARD_METHODS.picture];
/** What an engine tells when a task, a first mate or what waits is another. */
const CREW_NEWS: readonly string[] = ["inf:tasks", "inf:tasks:delta", "inf:event"];
/** An engine tells of one step in several parts. */
const SETTLES_MS = 150;
const REFUSED_HERE = "The crew works in Crew’s own sessions, so no first mate works in a terminal. Its own tools do this.";
const TASK_READS: readonly string[] = [SCREEN_METHODS.list, SCREEN_METHODS.read];

export type CrewScreensOptions = {
  /** The workspace's folder, with no symlink in it. */
  workspace: string;
  /** The app's machine-local state. */
  state: string;
  git: Git;
  host: () => HostClient | undefined;
  running: () => readonly RunningGroup[];
  /** Pomade's groups now. */
  list: () => Promise<GroupList>;
  /** The one account of every group. */
  account: Pick<AccountCardsOptions, "read" | "tryAgain">;
  say: (words: string) => void;
};

export type CrewScreens = {
  handlers: Record<string, ApiHandler>;
  /** What an engine told (`EnginesOptions.news`). */
  heard: (groupId: string, channel: string, payload: unknown) => void;
  /** The account is another one than it was, or its limits are. */
  accountChanged: () => void;
  /** Every group's engine was started, or could not be: what is open is known now. */
  started: () => void;
  connected: (host: HostClient) => Promise<void>;
  away: () => void;
  stop: () => void;
};

export function crewScreens({ workspace, state, git, host, running, list, account, say }: CrewScreensOptions): CrewScreens {
  const publish = (event: string, payload: object): void => void host()?.events.publish(event, payload as CardsChanged).catch((error: unknown) => say(`${event} was not published: ${String(error)}`));
  let isKnown = false;
  const cardsChanged = (change: CardsChanged): void => {
    publish(CARDS_CHANGED, change);
    notices.follow();
    void rowCounts.follow();
  };
  const ordinary = ordinaryCards({ workspace, state, git, host, changed: (change) => cardsChanged(change), say });
  const cards = groupCards({ running, changed: cardsChanged, say });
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
    crewChanged();
  };
  let settling: NodeJS.Timeout | undefined;
  const crewChanged = (): void => {
    settling ??= setTimeout(() => {
      settling = undefined;
      publish(SCREEN_EVENT, { tasks: [] });
      publish(MATES_CHANGED, {});
    }, SETTLES_MS);
  };
  const groupsChanged = (): void => {
    publish(GROUPS_CHANGED, {});
    void rowCounts.setAll();
  };
  const directionsChanged = (): void => publish(DIRECTIONS_CHANGED, {});
  const groupHandlers = groupService({ workspace, git, groups: { list }, documents: groupDocuments(workspace), changed: groupsChanged });
  const refused = (): Promise<never> => Promise.resolve({ status: "refused", refusal: REFUSED_HERE } as never);
  const directionHandlers = directionService({
    lists: directionLists({ workspace }),
    group: async (groupId) => (await list()).groups.find(({ id }) => id === groupId),
    firstMate: { change: refused, read: refused },
    tabs: () => Promise.resolve([]),
    changed: directionsChanged,
  });
  /** The lists of directions and the documents are synced, and a person edits them in any editor. */
  const isDirections = (path: string | null): boolean => path !== null && basename(path) === DIRECTIONS_FILE;
  const watching = [
    ...[groupsFolderOf(workspace), accessFolderOf(workspace)].map((folder) => watchFolder(folder, { heard: (path) => !isDirections(path), read: groupsChanged })),
    watchFolder(dirname(groupsFolderOf(workspace)), { heard: isDirections, read: directionsChanged }),
  ];
  const presses = cardPresses({ file: join(state, PRESSES_FILE), say });

  return {
    handlers: {
      ...closedToOthers(cardMethods({ ordinary: ordinary.handlers, cards, presses, account: ofAccount }), READS),
      ...closedToOthers(taskMethods({ running }), TASK_READS),
      ...groupHandlers,
      ...mateMethods({ workspace, running, hindrance: ofAccount.hindrance }),
      ...directionHandlers,
      ...closedToOthers({ [PROJECT_METHODS.prepare]: () => asJson({ status: "refused", refusal: REFUSED_HERE } satisfies CrewmateAnswer) }, []),
    },
    heard(groupId, channel, payload) {
      const group = channel === STARTED_NEWS ? running().find((each) => each.group.id === groupId) : undefined;
      if (group) void presses.resume(groupId, group.engine);
      cards.heard(groupId, channel, payload);
      if (CREW_NEWS.includes(channel) || channel.startsWith("crew:")) crewChanged();
    },
    accountChanged: () => void ofAccount.follow(),
    started: () => {
      groupsChanged();
      void ofAccount.follow();
      void cards.look().then(() => {
        isKnown = true;
        notices.follow();
        void rowCounts.follow();
      });
    },
    async connected(pomade) {
      await pomade.events.subscribe("agentTab.changed", ({ tab }) => ordinary.tabChanged(tab));
      await pomade.events.subscribe("pomade.ready", ({ startId }) => {
        notices.ready(startId);
        ordinary.tryAll();
        void rowCounts.setAll();
      });
      ordinary.tryAll();
      void rowCounts.setAll();
    },
    away: notices.away,
    stop() {
      clearTimeout(settling);
      for (const each of watching) each.stop();
      ofAccount.stop();
      cards.stop();
      ordinary.stop();
    },
  };
}
