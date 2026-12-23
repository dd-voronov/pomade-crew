// What Crew's screens and its command ask while the crew works in its own sessions: the same methods, answers and
// events as with terminals, joined from the engines and from the card files of other agents.

import { dirname, join } from "node:path";

import type { ApiHandler, HostClient } from "pomade-kit/sdk";

import { APP_ID } from "../../app.ts";
import { CARD_METHODS, type CardRow, CARDS_CHANGED, type CardsChanged } from "../../cards/api.ts";
import { cardNotices } from "../cardNotices.ts";
import { closedToOthers } from "../closedToOthers.ts";
import type { Git } from "../git.ts";
import { groupRowCounts } from "../groupRowCounts.ts";
import { cardMethods } from "./cardMethods.ts";
import { cardPresses } from "./cardPresses.ts";
import { type RunningGroup, STARTED_NEWS } from "./engines.ts";
import { groupCards } from "./groupCards.ts";
import { ordinaryCards } from "./ordinaryCards.ts";

const PRESSES_FILE = "engine-card-presses.json";
/** The methods that change nothing, open to every app. */
const READS: readonly string[] = [CARD_METHODS.list, CARD_METHODS.search, CARD_METHODS.read, CARD_METHODS.picture];

export type CrewScreensOptions = {
  /** The workspace's folder, with no symlink in it. */
  workspace: string;
  /** The app's machine-local state. */
  state: string;
  git: Git;
  host: () => HostClient | undefined;
  running: () => readonly RunningGroup[];
  say: (words: string) => void;
};

export type CrewScreens = {
  handlers: Record<string, ApiHandler>;
  /** What an engine told (`EnginesOptions.news`). */
  heard: (groupId: string, channel: string, payload: unknown) => void;
  /** Every group's engine was started, or could not be: what is open is known now. */
  started: () => void;
  connected: (host: HostClient) => Promise<void>;
  away: () => void;
  stop: () => void;
};

export function crewScreens({ workspace, state, git, host, running, say }: CrewScreensOptions): CrewScreens {
  const publish = (event: string, payload: object): void => void host()?.events.publish(event, payload as CardsChanged).catch((error: unknown) => say(`${event} was not published: ${String(error)}`));
  let isKnown = false;
  const cardsChanged = (change: CardsChanged): void => {
    publish(CARDS_CHANGED, change);
    notices.follow();
    void rowCounts.follow();
  };
  const ordinary = ordinaryCards({ workspace, state, git, host, changed: (change) => cardsChanged(change), say });
  const cards = groupCards({ running, changed: cardsChanged, say });
  const openOfCrew = (): ReturnType<typeof cards.rows> => cards.rows().filter(({ row }) => row.state === "open");
  const notices = cardNotices({
    state,
    index: ordinary.store.index,
    files: ordinary.store.files,
    others: () => (isKnown ? openOfCrew().map(({ saved }) => saved) : undefined),
    host,
    source: APP_ID,
    // Pomade gives an app's state as `<its data>/app-state/<app id>`.
    userData: dirname(dirname(state)),
    say,
  });
  const groupOf = ({ path }: CardRow): string | null => cards.rows().find(({ row }) => row.path === path)?.groupId ?? null;
  const rowCounts = groupRowCounts({ host, openCards: () => openOfCrew().map(({ row }) => row), groupOf, say });
  const presses = cardPresses({ file: join(state, PRESSES_FILE), say });

  return {
    handlers: closedToOthers(cardMethods({ ordinary: ordinary.handlers, cards, presses }), READS),
    heard(groupId, channel, payload) {
      const group = channel === STARTED_NEWS ? running().find((each) => each.group.id === groupId) : undefined;
      if (group) void presses.resume(groupId, group.engine);
      cards.heard(groupId, channel, payload);
    },
    started: () =>
      void cards.look().then(() => {
        isKnown = true;
        notices.follow();
        void rowCounts.follow();
      }),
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
      cards.stop();
      ordinary.stop();
    },
  };
}
