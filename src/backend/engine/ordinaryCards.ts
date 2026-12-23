// Crew's card files while the crew works in its own sessions: any Claude in a tab of Pomade puts up cards here with
// Crew's command. The cards of the crew of Pomade's terminals are in the same folder and are not read here, so no card
// here has a task of Crew's behind it, and nothing a press does acts on one.

import { mkdirSync } from "node:fs";
import { join } from "node:path";

import type { HostClient } from "pomade-kit/sdk";

import type { CardsChanged } from "../../cards/api.ts";
import { answerDelivery } from "../answerDelivery.ts";
import { cardAgents } from "../cardAgents.ts";
import { cardFiles, cardsFolderOf } from "../cardFiles.ts";
import { openCardIndex } from "../cardIndex.ts";
import { cardReviews } from "../cardReviews.ts";
import { type CardTasks, cardService, changeOf, writerOfCard } from "../cardService.ts";
import type { CardStore } from "../emitCard.ts";
import { fileLinks } from "../fileLinks.ts";
import type { Git } from "../git.ts";
import { hasTerminalsCard, isTerminalsCard, type TerminalsCrew, withoutTerminalsCrew } from "./terminalsCrew.ts";
import { putOffs } from "../putOffs.ts";
import { watchCards } from "../watchCards.ts";

const none = (): undefined => undefined;
const NO_CREW = "The crew works in Crew's own sessions.";
const unreachable = (): never => {
  throw new Error(NO_CREW);
};

/** What the cards know of the crew where no card is one of its: nothing. */
const NO_TASKS: CardTasks = {
  ownTask: none,
  named: none,
  mergeCards: { offer: unreachable, shapeRefusal: none, keep: () => {} },
  groupOf: () => null,
  landings: { kindOf: none, press: unreachable, of: () => null, leftOut: () => [], pullRequestOf: () => null },
  mates: { groupOf: none, writerOf: unreachable, refusalOf: none, withMerges: unreachable, answer: () => {}, of: () => null },
  newProjects: { isPress: () => false, press: unreachable, emitRefusal: none },
  ownerActed: () => {},
  bringBack: () => Promise.resolve({ ok: false, gone: true, reason: NO_CREW }),
  ownersWords: none,
};

export type OrdinaryCards = {
  handlers: ReturnType<typeof cardService>;
  store: CardStore;
  /** Whether the crew of Pomade's terminals has a card with this id. */
  isTerminals: (cardId: string) => boolean;
  /** Pomade's tabs may take what waits for them. */
  tryAll: () => void;
  tabChanged: ReturnType<typeof answerDelivery>["tabChanged"];
  stop: () => void;
};

export function ordinaryCards({ workspace, state, git, host, crew, changed, say }: { workspace: string; state: string; crew: Pick<TerminalsCrew, "hasClosed">; git: Git; host: () => HostClient | undefined; changed: (change: CardsChanged) => void; say: (words: string) => void }): OrdinaryCards {
  const all = cardFiles(cardsFolderOf(workspace));
  const files = withoutTerminalsCrew(all);
  mkdirSync(files.folder, { recursive: true });
  mkdirSync(state, { recursive: true });
  const index = openCardIndex(join(state, "card-index.sqlite"), files);
  const reviews = cardReviews({ files, state });
  const store = { files, index, agents: cardAgents(state), reviews };
  const delivery = answerDelivery({
    state,
    // The answers to that crew's cards are kept in the same place, and wait there until it is on again.
    agentOf: (place) => (isTerminalsCard(all, place) ? undefined : writerOfCard(store, none, place)),
    agentTabs: () => host()?.agentTabs,
    changed: ({ owner, cardId }) => changed({ cards: [{ cardId, owner }] }),
    say,
  });
  const comingBack = putOffs({
    store,
    // The tasks of the crew of Pomade's terminals close when it is on again.
    taskClosed: crew.hasClosed,
    changed,
    say,
  });
  const told = (change: CardsChanged): void => {
    changed(change);
    comingBack.follow();
  };
  const handlers = cardService({ store, workspace, agentTabs: () => host()?.agentTabs, delivery, tasks: NO_TASKS, links: fileLinks({ workspace, git, host, say }), changed: told, say });
  const watching = watchCards(files, index, (paths) => told(changeOf(paths)));
  comingBack.follow();
  return {
    handlers,
    store,
    isTerminals: (cardId) => hasTerminalsCard(all, cardId),
    tryAll: delivery.tryAll,
    tabChanged: delivery.tabChanged,
    stop() {
      watching.stop();
      comingBack.stop();
      reviews.stop();
      delivery.stop();
      index.close();
    },
  };
}
