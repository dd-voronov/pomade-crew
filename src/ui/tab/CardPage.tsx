// One card, in the tab or in a popup of the Group Leader's screen: what it shows comes from Crew's backend, what it does goes there or to Pomade.

import type { AgentTabChangedPayload, PopupItem } from "pomade-kit/protocol";
import type { HostClient, ProjectRef } from "pomade-kit/sdk";
import { type ReactElement, type ReactNode, useCallback, useRef } from "react";

import type { CardLeftOut, CardRow, CardsChanged, MissingAnswer, ReadAnswer } from "../../cards/api";
import type { CardPictures } from "../cards/body/document";
import { type CardPlace, type CardPopup, CardView, type GivenAnswer, type GivenComment, type Pressed } from "../cards/CardView";
import { useCardWidth } from "../cards/cardWidth";
import { useDraft } from "../cards/notes/useDraft";
import { useMarkSeen } from "../cards/seen";
import { cardPageLine, pageButton, pageItem, type PagePress, pressPage, type TaskPage } from "../cards/taskPage";
import { usePage } from "../cards/usePage";
import { useReview } from "../cards/useReview";
import { answerCard, continueLane, commentOnCard, findFile, findSent, isSilent, listCards, openAgent, openCardPage, readCard, readPicture, turnLeftOut, useLoaded } from "../core/backend";
import { inBackground } from "../core/log";
import { CARD_OVER, notHereWords } from "../core/offWords";
import { SETTINGS_TAB } from "../core/routes";
import { useArrival } from "../core/presses";
import { StatePage } from "../core/StatePage";
import { useNow } from "../core/useNow";
import { handOver as handFilesOver } from "../session/chosenFiles";
import { openSessionTab } from "../session/openSession";
import { withAnswer } from "../cards/answerLine";
import styles from "./CardPage.module.css";

type OkCard = Extract<ReadAnswer, { status: "ok" }>;
type UnreadableRow = Exclude<CardRow, { status: "ok" }>;
type Shown = { status: "ok"; card: OkCard; pictures: CardPictures } | MissingAnswer | UnreadableRow;

/**
 * The bytes of a card's pictures as `data:` addresses. A kept picture never changes, so one that is in `had` is
 * not asked for again. One that cannot be read is left out: the body shows its words.
 */
async function loadPictures(host: HostClient, projectId: string, { saved, pictures }: OkCard, had: CardPictures): Promise<CardPictures> {
  const loaded = await Promise.all(
    [...new Set(pictures.map(({ src }) => src))].map(async (src): Promise<[string, string][]> => {
      if (had[src] !== undefined) return [[src, had[src]]];
      const picture = await readPicture(host, projectId, saved.card.id, src).catch((error: unknown) => {
        console.error("Crew: a picture could not be read", error);
        return { status: "missing" as const };
      });
      return picture.status === "ok" ? [[src, `data:${picture.type};base64,${picture.base64}`]] : [];
    }),
  );
  return Object.fromEntries(loaded.flat());
}

/** How far each card was scrolled, kept while the tab shows another card: project and card id → place. */
const places = new Map<string, CardPlace>();
const placeOf = (key: string): CardPlace => {
  const kept = places.get(key) ?? { top: 0 };
  places.set(key, kept);
  return kept;
};

const SILENT = "Crew’s background part does not answer.";
const PAGE_WAS_GONE = "The page had stopped. The crewmate is told to open it again and to ask you anew.";

/** Whether an agent can be opened follows from which tabs there are and the session in each, whether it works from its tab's state. */
const movesAgent = ({ changes }: AgentTabChangedPayload): boolean => changes.some((change) => change === "opened" || change === "closed" || change === "session" || change === "state");

/** Where the cards folder is in the workspace. */
const CARDS_FOLDER = "Apps/pomade-crew/cards";

export type CardPageProps = {
  host: HostClient;
  project: Pick<ProjectRef, "id" | "name">;
  cardId: string;
  popup?: CardPopup;
  /** Something else covers the card: the Owner does not see it. */
  covered?: boolean;
  /** It opened with no press of the Owner's on it. */
  cameByItself?: boolean;
  /** Shows a file or a crewmate's page beside the card, and throws when Pomade refuses; without it each opens in its project. */
  onOpenBeside?: (item: PopupItem) => Promise<void>;
  /** An answer of the Owner's was taken, with this many comments. */
  onAnswered?: (comments: number) => void;
};

export function CardPage({ host, project, cardId, popup, covered = false, cameByItself = false, onOpenBeside, onAnswered }: CardPageProps): ReactElement | null {
  const pictures = useRef<CardPictures>({});
  // The card, or the row of its file when Crew cannot read it: the row knows the file's path.
  const load = useCallback(async (): Promise<Shown> => {
    const read = await readCard(host, project.id, cardId);
    if (read.status === "ok") {
      pictures.current = await loadPictures(host, project.id, read, pictures.current);
      return { status: "ok", card: read, pictures: pictures.current };
    }
    const { cards } = await listCards(host, project.id);
    return cards.find((row): row is UnreadableRow => row.cardId === cardId && row.status !== "ok") ?? (read.status === "missing" ? read : { status: "missing" });
  }, [host, project.id, cardId]);
  const concerns = useCallback(({ cards }: CardsChanged) => cards.some((changed) => changed.cardId === cardId), [cardId]);
  const { loaded, reload } = useLoaded(host, load, concerns, movesAgent);
  const [width] = useCardWidth(host);
  const now = useNow();
  const shown = loaded.status === "ready" ? loaded.value : undefined;
  const holder = useRef<HTMLDivElement>(null);
  useMarkSeen(host, project.id, holder, shown?.status === "ok" && shown.card.saved.state === "open" ? { cardId, revision: shown.card.saved.revision } : undefined);
  useArrival(holder, shown?.status === "ok" && shown.card.saved.state === "open" ? shown.card.saved.revision : undefined, cameByItself);
  const acted = useReview(host, project.id, holder, shown?.status === "ok" && !covered ? cardId : undefined);
  const { kept, keep } = useDraft(host, project.id, cardId);
  const webPage = shown?.status === "ok" ? shown.card.own?.page : undefined;
  const pageNow = usePage(host, webPage?.of === "task" ? webPage.page : undefined);
  const placeKey = `${project.id}/${cardId}`;

  /** What stands in the card's place; a popup keeps its frame and its buttons. */
  const instead = (words: ReactNode): ReactElement =>
    popup ? (
      <section className={styles.popup} data-popup="">
        <header>{popup.tools}</header>
        <div>{words}</div>
      </section>
    ) : (
      <>{words}</>
    );
  if (loaded.status === "silent") return instead(<StatePage tone="warning" title={SILENT.slice(0, -1)}>Asking again…</StatePage>);
  if (!shown || !kept) return instead(null);
  if (shown.status === "missing") {
    const { title, text } = shown.over ? CARD_OVER : notHereWords("card", shown.off);
    return instead(<StatePage title={title}>{text}</StatePage>);
  }
  if (shown.status !== "ok") {
    const path = `${CARDS_FOLDER}/${shown.path}`;
    return instead(
      <StatePage
        tone="warning"
        title={shown.status === "broken" ? "This card file can’t be read" : "This card was written by a newer Crew"}
        path={path}
        action={{ label: "Show in files", run: () => inBackground(host.files.reveal({ path }), "the file was not shown") }}
      >
        {shown.reason.replace(/[^.]$/, "$&.")} The file is left as it is.
      </StatePage>,
    );
  }

  const { card } = shown;
  const send = async (given: GivenAnswer): Promise<string | Pressed | undefined> => {
    try {
      const said = await answerCard(host, { projectId: project.id, cardId, ...given });
      if (said.status === "refused") return `Your answer was not taken. ${said.reason}`;
      if (said.status === "missing") return "Your answer was not taken. The card’s file is gone.";
      if (said.opens === "settings") {
        inBackground(host.tabs.openApp({ ...SETTINGS_TAB, ...(popup ? {} : { projectId: project.id }) }), "the settings were not opened");
        // The card stays until what it tells of is over.
        if (said.saved.state === "open") return { stays: true };
      }
      // What was picked stays for the plan's own answer.
      if (said.critique) return { stays: true, sent: true, critique: true };
      places.delete(placeKey);
      keep(undefined);
      return said.asWords ? { stays: true, sent: true, words: "Crew can’t open anything from this button. Your choice was sent to the agent, and the card stays here until it replies." } : undefined;
    } catch (error) {
      if (!isSilent(error)) console.error("Crew: the answer was not taken", error);
      return isSilent(error) ? `${SILENT} Your answer may not be saved.` : "Your answer was not taken. Something went wrong in Crew.";
    } finally {
      // The card as it is now, whether or not its change is heard.
      reload();
    }
  };
  const answer = async (given: GivenAnswer): Promise<string | Pressed | undefined> => {
    const action = card.saved.card.actions.find(({ id }) => id === given.button);
    const button = action && pageButton(action);
    if (button && webPage?.of === "task" && webPage.asks) return handOver(given, button, webPage);
    const said = await send(given);
    if (said === undefined) onAnswered?.(given.notes.length);
    return said;
  };
  /** The press on a card that asks the Owner to take its page. What they wrote goes first: the card may leave with the press. */
  const handOver = async (given: GivenAnswer, button: PagePress["button"], { page, handle }: { page: TaskPage; handle: PagePress["handle"] }): Promise<string | Pressed> => {
    const sent = given.words !== "" || given.notes.length > 0 || given.files.length > 0;
    if (sent) {
      const refused = await comment({ ...given, answers: [] });
      if (refused !== undefined) return refused;
    }
    let untold: string | Pressed | undefined;
    try {
      const pressed = await pressPage(host, { page, handle, button, act: async () => (untold = await send({ ...given, words: "", notes: [], files: [] })) });
      if (pressed.done === "refused") return { stays: true, words: pressed.words, sent };
      if (pressed.done === "told") return untold === undefined ? { stays: false, words: PAGE_WAS_GONE, sent } : { stays: true, words: `The page had stopped. ${typeof untold === "string" ? untold : ""}`.trim(), sent };
    } catch (error) {
      console.error("Crew: the page was not handed over", error);
      return { stays: true, words: "Pomade could not hand you the page. Press again.", sent };
    }
    // Pomade shows it already; the screen makes room for it.
    if (onOpenBeside) inBackground(onOpenBeside(pageItem(page)), "the page was not brought to the front");
    return { stays: button === "take", sent };
  };
  const showPage = async (page: TaskPage): Promise<string | undefined> => {
    const { key } = pageItem(page);
    if ((await host.browsers.get(key)) === null) return "The page is not there any more.";
    if (onOpenBeside) await onOpenBeside(pageItem(page));
    else await host.tabs.openBrowser({ key });
    return undefined;
  };
  const showFile = async (path: string, projectId: string): Promise<void> => {
    if (onOpenBeside) await onOpenBeside({ kind: "file", path });
    else await host.tabs.openFile({ path, projectId });
  };
  /** The button of the card's page, which answers nothing. */
  const openPage = async (): Promise<string | undefined> => {
    if (!webPage) return undefined;
    try {
      if (webPage.of === "task") return await showPage(webPage.page);
      const said = await openCardPage(host, project.id, cardId);
      if (said.status === "refused") return said.reason;
      if (said.status === "missing") return "The card is gone.";
      if (said.status === "file") await showFile(said.path, said.projectId);
      else if (card.own?.lane) return await showPage({ groupId: card.own.lane.groupId, task: card.own.lane.lane });
      return undefined;
    } catch (error) {
      if (!isSilent(error)) console.error("Crew: a card's page was not opened", error);
      return isSilent(error) ? SILENT : "Pomade could not open the page.";
    }
  };
  const comment = async (given: GivenComment): Promise<string | undefined> => {
    try {
      const said = await commentOnCard(host, { projectId: project.id, cardId, ...given });
      if (said.status === "refused") return `Nothing was sent. ${said.reason}`;
      return said.status === "missing" ? "Nothing was sent. The card’s file is gone." : undefined;
    } catch (error) {
      if (!isSilent(error)) console.error("Crew: a comment was not sent", error);
      return isSilent(error) ? `${SILENT} It may not be sent: look in the conversation.` : "Nothing was sent. Something went wrong in Crew.";
    } finally {
      reload();
    }
  };
  const goOn = async (): Promise<string | undefined> => {
    const lane = card.own?.lane;
    if (!lane) return undefined;
    try {
      await continueLane(host, lane);
      return undefined;
    } catch (error) {
      if (!isSilent(error)) console.error("Crew: the session was not sent on", error);
      return isSilent(error) ? SILENT : "It was not sent on. Something went wrong in Crew.";
    } finally {
      reload();
    }
  };
  const turnFile = async (file: CardLeftOut): Promise<string | undefined> => {
    const lane = card.own?.lane;
    if (!lane) return undefined;
    try {
      return await turnLeftOut(host, lane, file);
    } catch (error) {
      if (!isSilent(error)) console.error("Crew: the file was not chosen", error);
      return isSilent(error) ? `${SILENT} Your choice may not be saved.` : "Your choice was not saved. Something went wrong in Crew.";
    } finally {
      reload();
    }
  };
  const goToAgent = async (): Promise<string | undefined> => {
    const lane = card.own?.lane;
    if (lane)
      try {
        await openSessionTab(host, lane);
        return undefined;
      } catch (error) {
        console.error("Crew: the session was not opened", error);
        return "Pomade could not open its session.";
      }
    try {
      const said = await openAgent(host, project.id, cardId);
      return said.status === "unavailable" ? said.reason : undefined;
    } catch (error) {
      if (!isSilent(error)) console.error("Crew: the agent was not opened", error);
      return isSilent(error) ? SILENT : "The agent could not be opened. Something went wrong in Crew.";
    }
  };
  const openFile = async ({ link, at, apart }: { link: number; at: number; apart: boolean }): Promise<string | undefined> => {
    const named = card.links[link]?.paths[at] ?? "";
    try {
      const file = await findFile(host, project.id, cardId, link, at);
      if (file.status === "missing") return `File not found: ${named} was moved or deleted.`;
      const { path, projectId } = file;
      if (onOpenBeside && !apart) await onOpenBeside({ kind: "file", path });
      else await host.tabs.openFile({ path, projectId });
      return undefined;
    } catch (error) {
      if (!isSilent(error)) console.error("Crew: the file was not opened", error);
      return isSilent(error) ? SILENT : `Pomade could not open ${named}.`;
    }
  };
  /** The Owner's own file, from the copy the engine keeps. */
  const openSent = async (line: number, at: number): Promise<string | undefined> => {
    const files = withAnswer(card.thread, card.saved, card.own).find(({ number }) => number === line)?.files ?? [];
    const { name = "", picture } = files[at] ?? {};
    try {
      const said = await findSent(host, project.id, cardId, line);
      const paths = said.status === "ok" ? said.paths : [];
      const path = paths[at];
      if (path == null) return `The copy of ${name} is not there any more.`;
      if (picture) {
        const shown = paths.filter((each, place) => files[place]?.picture && each !== null) as string[];
        await host.pictures.show({ paths: shown, start: shown.indexOf(path) });
      } else await showFile(path, project.id);
      return undefined;
    } catch (error) {
      if (!isSilent(error)) console.error("Crew: a file that was sent was not opened", error);
      return isSilent(error) ? SILENT : `Pomade could not open ${name}.`;
    }
  };
  const lane = card.own?.replies ? card.own.lane : null;
  const pictureAt = (src: string): number => card.pictures.findIndex((picture) => picture.src === src);
  return (
    <div ref={holder} className={styles.holder}>
      <CardView
        key={kept.version}
        saved={card.saved}
        projectName={project.name}
        now={now}
        width={width}
        thread={card.thread}
        pictures={shown.pictures}
        links={card.links}
        delivery={card.delivery}
        landing={card.landing}
        leftOut={card.leftOut}
        onTurnFile={card.own ? turnFile : undefined}
        pullRequest={card.pullRequest}
        own={card.own}
        page={webPage && { line: webPage.of === "file" ? webPage.path : cardPageLine(webPage, pageNow), ...(webPage.of === "task" && webPage.asks ? {} : { button: { label: webPage.label, onPress: openPage } }) }}
        onContinue={goOn}
        draft={kept.draft}
        onDraft={keep}
        onAnswer={answer}
        onComment={comment}
        onHandOver={lane ? (files) => handFilesOver(host, lane, files) : undefined}
        onOpenSent={openSent}
        agent={card.openAgent}
        agentWorks={card.agentWorks}
        onOpenAgent={goToAgent}
        onActed={acted}
        place={placeOf(placeKey)}
        popup={popup}
        onOpenLink={(url) => inBackground(host.tabs.openLink({ url, projectId: project.id }), "the link was not opened")}
        onOpenFile={openFile}
        onOpenPicture={(src) => {
          const start = pictureAt(src);
          if (start >= 0) inBackground(host.pictures.show({ paths: card.pictures.map(({ path }) => path), start }), "the picture was not shown");
        }}
        onOpenPictureInTab={(src) => {
          const picture = card.pictures[pictureAt(src)];
          if (picture) inBackground(host.tabs.openFile({ path: picture.path, projectId: project.id }), "the picture was not opened in a tab");
        }}
      />
    </div>
  );
}
