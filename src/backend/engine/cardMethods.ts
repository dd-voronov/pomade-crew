// The `cards.*` methods while the crew works in its own sessions: one list of the engines' cards and of those other
// agents put up in Crew's card files. A call that names a card goes to the side that has it, and neither side ever
// writes into the other.

import { existsSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

import { type CardAnswered, type CardOwner, mergeEffectOf } from "pomade-kit/cards";
import type { ApiHandler } from "pomade-kit/sdk";
import { isPomadeFolderPath, type JsonValue } from "pomade-kit/protocol";

import { type AnswerAnswer, CARD_METHODS, type CardDelivery, type CardLanding, type CardFileLink, type CardLine, type CardList, type CommentAnswer, type FileAnswer, type OpenAgentAnswer, type OpenPageAnswer, type PictureAnswer, type ReadAnswer, type ReviewAnswer, type SentAnswer } from "../../cards/api.ts";
import { type CardNote, COMMENT_MAX, notesText } from "../../cards/notes.ts";
import { decodeEntities } from "../../cards/htmlTags.ts";
import { groupOfScope } from "../../cards/ofCrew.ts";
import { LEFT_OUT } from "../../engine/leftOut.ts";
import type { SessionFile } from "../../engine/sessionApi.ts";
import { answersOf, notesOf, revisionOf as revisionAsked } from "../cardService.ts";
import { bodyText } from "../cardIndex.ts";
import { asJson, invalid, limitOf, neededText, type Params, paramsOf, textOf } from "../params.ts";
import { type AccountCards, SIGNED_OUT, USED_UP } from "./accountCards.ts";
import { type CardPresses, withField } from "./cardPresses.ts";
import { type EngineMessage, GROUP_LEADER, linesOf, type OwnShown, pictureFile, picturesOf } from "./cardShapes.ts";
import { type GroupCards, inOrder } from "./groupCards.ts";
import type { RunningGroup } from "./engines.ts";
import { sessionFilesOf, type SessionFiles } from "./sessionFiles.ts";

export type CardMethodsOptions = {
  /** `cards.*` over Crew's card files (`cardService.ts`), for the agents that are not of the crew. */
  ordinary: Record<string, ApiHandler>;
  cards: Pick<GroupCards, "all" | "one" | "look">;
  presses: Pick<CardPresses, "press">;
  /** The files that wait for their words. */
  files: Pick<SessionFiles, "of" | "drop">;
  /** The cards about the account of every group. */
  account: Pick<AccountCards, "shown" | "press">;
  /** The workspace's folder, with no symlink in it. */
  workspace: string;
  now?: () => number;
};

/** The same words again within this time are one send. */
const SENT_AGAIN_MS = 60_000;
type Answers = NonNullable<CardAnswered["answers"]>;
/** How long a quote may be, until the whole fits in a message. */
const QUOTES = [2000, 600, 200, 60, 0];

const answer = (value: CardList | ReadAnswer | AnswerAnswer | CommentAnswer | PictureAnswer | OpenAgentAnswer | OpenPageAnswer | ReviewAnswer | SentAnswer): JsonValue => asJson(value);
const reasonOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** The Owner's words and notes as one message; undefined when it is longer than the engine takes. */
function messageOf(words: string, notes: readonly CardNote[]): string | undefined {
  if (notes.length === 0) return words.length > COMMENT_MAX ? undefined : words;
  return QUOTES.map((quoteMax) => notesText(words, notes, { quoteMax })).find((text) => text.length <= COMMENT_MAX);
}
const TOO_LONG = `Your words and comments are over ${COMMENT_MAX} characters together. Send some of them first with Chat.`;

/** One send again: the same words, files and answers. */
const isSame = (last: CardLine | undefined, words: string, files: readonly { name: string }[], picks: Answers): boolean => {
  const said = (names: readonly { name: string }[], answers: Answers): string => JSON.stringify([names.map(({ name }) => name).sort(), answers.map(({ name, values, written = "" }) => [name, values, written])]);
  return last?.who === "captain" && last.text === words && said(last.files ?? [], last.picks ?? []) === said(files, picks);
};

/** A merge of the version from before the Owner chose would not do what they chose. */
const NOT_THIS_VERSION = "Your choice of private files holds from the card’s next version on. Press Merge on that one, or take the choice back.";

const isOf = (scope: string, { groupId, row }: OwnShown): boolean => {
  const group = groupOfScope(scope);
  const owner = row.owner as CardOwner;
  return group === undefined ? owner.kind === "project" && owner.id === scope : owner.kind === "group" && groupId === group;
};

/** What the card is now, for the Owner who pressed on what it was. */
function changedWords({ own: { news } }: OwnShown): string {
  if (news?.is === "ended") return "The card ended meanwhile.";
  if (news?.is !== "changed" || news.rewritten) return "The card was rewritten while you looked at it. Read it, then press again.";
  const parts = [...(news.added > 0 ? [`${news.added} new`] : []), ...(news.removed > 0 ? [`${news.removed} removed`] : [])].join(", ");
  return `The card changed while you looked at it${parts === "" ? "" : ` (parts: ${parts})`}. Read what is marked, then press again.`;
}

const isFile = (path: string): boolean => statSync(path, { throwIfNoEntry: false })?.isFile() === true;

/** The documents a team lead's closing work changes, by the names its merge card has for them (the engine's `documentsStrip`): from the project's folder. */
function documentsOf({ card: { body } }: OwnShown["saved"]): string[] {
  // The strip stands after what the card's author wrote.
  const at = body.lastIndexOf("<section data-crew-documents>");
  return at < 0 ? [] : [...body.slice(at).matchAll(/<code>([^<]*)<\/code>/g)].map(([, name = ""]) => decodeEntities(name));
}

/** `pullRequest`: of the card's task, when it has one; its work landed on GitHub and not on the Owner's main. */
const landingOf = ({ saved }: OwnShown, closed: { merge?: { is: string; sha?: string } } | undefined, pullRequest: number | undefined): CardLanding | null =>
  saved.state === "answered" && closed?.merge?.is === "merged" ? { ...(pullRequest === undefined ? {} : { pullRequest }), status: "done", kind: "merge", at: saved.answered.at, commit: closed.merge.sha ?? null } : null;

export function cardMethods({ ordinary, cards, presses, files, account, workspace, now = Date.now }: CardMethodsOptions): Record<string, ApiHandler> {
  const pass = (method: string): ApiHandler => ordinary[method] as ApiHandler;

  const listed = async (params: Params, method: string, raw: JsonValue, context: Parameters<ApiHandler>[1], has: (shown: OwnShown) => boolean): Promise<CardList> => {
    const projectId = textOf(params, "projectId");
    const groupId = textOf(params, "groupId");
    const state = textOf(params, "state");
    const { limit = Infinity } = limitOf(params);
    // The files know no group's own cards here, so a call for one group's is the engine's alone.
    const files: CardList = groupId === undefined ? ((await pass(method)(raw, context)) as unknown as CardList) : { count: 0, cards: [] };
    if (params.caller !== undefined && projectId === undefined && groupId === undefined) return files;
    // Under the group or the project that asks; a list of everything has it once.
    const scope = groupId ?? projectId ?? "";
    const asked = groupId !== undefined ? undefined : groupOfScope(scope);
    const everywhere = account.shown(groupId === undefined && projectId !== undefined && asked === undefined ? { kind: "project", id: projectId } : { kind: "group", id: asked ?? scope });
    const own = (await cards.all()).filter((each) => (groupId === undefined || each.groupId === groupId) && (projectId === undefined || isOf(projectId, each)) && (state === undefined || each.row.state === state) && has(each));
    // Its owner is made for this call, so only what was asked of the card itself is left to look at.
    if (everywhere && (state === undefined || state === "open") && has(everywhere)) own.unshift(everywhere);
    const isOpen = (row: { status: string; state?: string }): boolean => row.status !== "ok" || row.state === "open";
    const open = inOrder(files.cards.filter(isOpen), own.filter(({ row }) => row.state === "open"));
    const closed = [...files.cards.filter((row) => !isOpen(row)), ...own.map(({ row }) => row).filter((row) => row.state !== "open")].sort((a, b) => (b.status === "ok" ? (b.closedAt ?? 0) : 0) - (a.status === "ok" ? (a.closedAt ?? 0) : 0));
    return { count: files.count + own.length, cards: [...open, ...closed].slice(0, limit), own: true };
  };

  const ofAccount = (method: string, params: Params, cardId: string): ReadAnswer | AnswerAnswer | CommentAnswer | ReviewAnswer | PictureAnswer | OpenAgentAnswer => {
    const projectId = textOf(params, "projectId") ?? "";
    const group = groupOfScope(projectId);
    const shown = account.shown(group === undefined ? { kind: "project", id: projectId } : { kind: "group", id: group });
    if (shown?.row.cardId !== cardId) return method === CARD_METHODS.review ? { status: "kept" } : method === CARD_METHODS.read ? { status: "missing", over: true } : { status: "missing" };
    const { saved, own } = shown;
    switch (method) {
      case CARD_METHODS.read:
        return { status: "ok", saved, thread: [], agent: null, pictures: [], links: [], delivery: null, landing: null, leftOut: [], pullRequest: null, openAgent: { possible: false, reason: "No session is behind this card." }, agentWorks: false, times: { raisedAt: saved.card.createdAt, firstShownAt: null, answeredAt: null, reviewing: null, whole: false }, own };
      case CARD_METHODS.answer:
        return account.press(cardId);
      case CARD_METHODS.review:
        return { status: "kept" };
      case CARD_METHODS.comment:
        return { status: "refused", reason: "Nobody reads words under this card. Use its button." };
      default:
        return { status: "missing" };
    }
  };

  /** `own` for a card of an engine's, wherever the call looks for it, since ids are never given twice; else the files' own method. */
  const either =
    (method: string, own: (params: Params, found: { group: RunningGroup; shown: OwnShown }) => Promise<JsonValue>): ApiHandler =>
    async (raw, context) => {
      const params = paramsOf(raw);
      const cardId = neededText(params, "cardId");
      if (cardId === SIGNED_OUT || cardId === USED_UP) return answer(ofAccount(method, params, cardId));
      const found = await cards.one(cardId);
      return found ? own(params, found) : pass(method)(raw, context);
    };

  const threadOf = async ({ engine }: RunningGroup, cardId: string): Promise<EngineMessage[]> => ((await engine.ask("inf:cards:thread", [cardId])) as { messages: EngineMessage[] }).messages;
  const worksOf = async ({ engine }: RunningGroup, { own: { lane } }: OwnShown): Promise<boolean> => {
    if (!lane) return false;
    if (lane.lane === GROUP_LEADER) return ((await engine.ask("inf:conversation:state", [])) as { busy?: boolean } | null)?.busy === true;
    return engine.cards.taskOf(lane.lane)?.works === true;
  };
  const pressed = async (group: RunningGroup, shown: OwnShown, button: string, answers: Answers, text: string, sent: readonly SessionFile[]): Promise<AnswerAnswer> => {
    const { offerId, lifecycleId, ended = false } = shown.offer ?? {};
    const offer = { groupId: group.group.id, cardId: shown.row.cardId, ...(offerId === undefined ? {} : { offerId }), ...(lifecycleId === undefined ? {} : { lifecycleId }) };
    const isNote = ended || shown.saved.card.actions.length === 0;
    const given = withField(answers, text);
    const along = sent.length > 0 ? { files: files.of(sent, shown.mateReads) } : {};
    const said = (await presses.press(group.engine, isNote ? { ...offer, does: "note", answers: given, ...along } : { ...offer, does: "choose", action: button, answers: given, ...along })) as { effect?: { kind: string; target?: string }; refusal?: string } | null;
    if (said?.refusal !== undefined) return { status: "refused", reason: said.refusal };
    files.drop(sent);
    void cards.look();
    const after = await cards.one(shown.row.cardId);
    const leads = said?.effect?.kind === "open" && (said.effect.target === "settings" || said.effect.target === "subscriptions");
    const { saved } = after?.shown ?? shown;
    const action = shown.saved.card.actions.find(({ id }) => id === button);
    const effect = action?.effect;
    const asWords = effect?.kind === "open" && LEFT_OUT.opens.includes(effect.target) && saved.state === "open";
    return { status: "answered", saved, ...(leads ? { opens: "settings" } : {}), ...(asWords ? { asWords } : {}), ...(action?.critique ? { critique: true } : {}) };
  };

  /** Where a document is: in the lead's own copy while there is one, since it is not in the project's folder before the merge. Undefined for one outside the workspace. */
  const placeOf = (group: RunningGroup, { row }: OwnShown, name: string): { path: string; there: boolean } | undefined => {
    const { worktreeDir, repoDir } = (row.taskId === null ? undefined : group.engine.records.task(row.taskId)) ?? {};
    const inside = (folder: string | undefined): string[] => {
      const path = folder === undefined ? undefined : relative(workspace, join(folder, name));
      return path === undefined || path === ".." || path.startsWith(`..${sep}`) ? [] : [path];
    };
    // Pomade opens nothing in the workspace's own `.pomade`.
    const places = [...inside(worktreeDir).filter((path) => !isPomadeFolderPath(path)), ...inside(repoDir)];
    const there = places.find((path) => isFile(join(workspace, path)));
    const path = there ?? places.at(-1);
    return path === undefined ? undefined : { path, there: there !== undefined };
  };
  const linksOf = (group: RunningGroup, shown: OwnShown): CardFileLink[] =>
    documentsOf(shown.saved).map((name) => ({ name, paths: [placeOf(group, shown, name)?.path ?? name] }));

  return {
    ...ordinary,
    [CARD_METHODS.list]: async (raw, context) => answer(await listed(paramsOf(raw), CARD_METHODS.list, raw, context, () => true)),

    [CARD_METHODS.search]: async (raw, context) => {
      const params = paramsOf(raw);
      const words = neededText(params, "words").toLowerCase().split(/\s+/).filter((word) => word !== "");
      const has = ({ saved: { card } }: OwnShown): boolean => {
        const text = `${card.title} ${bodyText(card.body)}`.toLowerCase();
        return words.length > 0 && words.every((word) => text.includes(word));
      };
      return answer(await listed(params, CARD_METHODS.search, raw, context, has));
    },

    [CARD_METHODS.read]: either(CARD_METHODS.read, async (_params, { group, shown }) => {
      const { saved, own, row } = shown;
      const [messages, works] = await Promise.all([threadOf(group, row.cardId), worksOf(group, shown)]);
      const thread = linesOf(messages);
      const last = thread.at(-1);
      const closed = saved.state === "open" ? undefined : group.engine.cards.closed(200).find(({ id }) => id === row.cardId);
      let delivery: CardDelivery | null = null;
      if (saved.state === "open" && last?.who === "captain") delivery = { status: "delivered", at: last.at };
      else if (shown.unheard && own.news?.is !== "waits") delivery = { status: "waiting", why: "sending", reason: "It goes with the next turn." };
      return answer({
        status: "ok",
        saved,
        thread,
        agent: null,
        pictures: picturesOf(saved.card, group.data),
        links: linksOf(group, shown),
        delivery,
        landing: landingOf(shown, closed, row.taskId === null ? undefined : group.engine.records.task(row.taskId)?.pullRequest?.number),
        leftOut: shown.leftOut,
        pullRequest: null,
        openAgent: own.lane ? { possible: true } : { possible: false, reason: "No session is behind this card." },
        agentWorks: works,
        times: { raisedAt: saved.card.createdAt, firstShownAt: null, answeredAt: saved.state === "answered" ? saved.answered.at : null, reviewing: null, whole: false },
        own,
      });
    }),

    [CARD_METHODS.answer]: either(CARD_METHODS.answer, async (params, { group, shown }) => {
      const revision = revisionAsked(params);
      const button = neededText(params, "button");
      const text = messageOf((textOf(params, "words") ?? "").trim(), notesOf(params));
      if (shown.saved.state !== "open") return answer({ status: "refused", reason: shown.saved.state === "answered" ? "The card is already answered." : "The card was withdrawn." });
      if (text === undefined) return answer({ status: "refused", reason: TOO_LONG });
      if (revision !== shown.row.revision) return answer({ status: "refused", reason: changedWords(shown) });
      const merges = shown.saved.card.actions.some((action) => action.id === button && mergeEffectOf(action) !== undefined);
      if (merges && shown.leftOut.some(({ waits }) => waits)) return answer({ status: "refused", reason: NOT_THIS_VERSION });
      try {
        return answer(await pressed(group, shown, button, answersOf(params) ?? [], text, sessionFilesOf(params.files as JsonValue)));
      } catch (error) {
        return answer({ status: "refused", reason: reasonOf(error) });
      }
    }),

    [CARD_METHODS.comment]: either(CARD_METHODS.comment, async (params, { group, shown }) => {
      revisionAsked(params);
      const words = (textOf(params, "words") ?? "").trim();
      const notes = notesOf(params);
      const [chosen, answers] = [sessionFilesOf(params.files as JsonValue), answersOf(params) ?? []];
      if (words === "" && notes.length === 0 && chosen.length === 0) invalid("There is nothing to send.");
      if (shown.saved.state !== "open") return answer({ status: "refused", reason: shown.saved.state === "answered" ? "The card is already answered." : "The card was withdrawn." });
      if (!shown.own.replies) return answer({ status: "refused", reason: "Nobody reads words under this card. Use its button." });
      const text = messageOf(words, notes);
      if (text === undefined) return answer({ status: "refused", reason: TOO_LONG });
      const last = linesOf(await threadOf(group, shown.row.cardId)).at(-1);
      // The same again at once is a send whose answer was lost.
      if (last && isSame(last, text, chosen, answers) && now() - last.at < SENT_AGAIN_MS) return answer({ status: "sent", number: last.number });
      try {
        const { offerId, lifecycleId } = shown.offer ?? {};
        const { messages } = (await presses.press(group.engine, { groupId: group.group.id, cardId: shown.row.cardId, ...(offerId === undefined ? {} : { offerId }), ...(lifecycleId === undefined ? {} : { lifecycleId }), does: "reply", text, ...(answers.length > 0 ? { answers } : {}), ...(chosen.length > 0 ? { files: files.of(chosen, shown.mateReads) } : {}) })) as { messages: EngineMessage[] };
        files.drop(chosen);
        return answer({ status: "sent", number: messages.at(-1)?.id ?? 0 });
      } catch (error) {
        return answer({ status: "refused", reason: reasonOf(error) });
      }
    }),

    // The engine compares the next version with the one the Owner saw.
    [CARD_METHODS.review]: either(CARD_METHODS.review, async (_params, { group, shown }) => {
      const { offerId } = shown.offer ?? {};
      if (offerId !== undefined) await group.engine.ask("inf:cards:seen", [shown.row.cardId, offerId]);
      return answer({ status: "kept" });
    }),

    [CARD_METHODS.picture]: either(CARD_METHODS.picture, async (params, { group, shown }) => {
      const src = neededText(params, "src");
      const file = picturesOf(shown.saved.card, group.data).some((picture) => picture.src === src) ? pictureFile(src) : undefined;
      if (!file) return answer({ status: "missing" });
      const { contentType, data } = (await group.engine.ask("inf:cards:picture", [file.name])) as { contentType: "image/png" | "image/jpeg" | "image/webp"; data: string };
      return answer({ status: "ok", type: contentType, base64: data });
    }),

    [CARD_METHODS.file]: either(CARD_METHODS.file, ({ link, at }, { group, shown }) => {
      const name = typeof link === "number" && at === 0 ? documentsOf(shown.saved)[link] : undefined;
      const place = name === undefined ? undefined : placeOf(group, shown, name);
      const { owner } = shown.row;
      const found: FileAnswer = place?.there && owner?.kind === "project" ? { status: "ok", path: place.path, projectId: owner.id } : { status: "missing" };
      return Promise.resolve(asJson(found));
    }),

    [CARD_METHODS.sent]: either(CARD_METHODS.sent, (params, { group, shown }) => {
      const { line } = params;
      if (typeof line !== "number") return invalid("line is not a number.");
      const paths = group.engine.cards.sent(shown.row.cardId, line === 0 ? undefined : line).map((file) => {
        const path = relative(workspace, file);
        return path === ".." || path.startsWith(`..${sep}`) || !existsSync(file) ? null : path;
      });
      return Promise.resolve(answer({ status: "ok", paths }));
    }),

    // Only an engine's card has such a button.
    [CARD_METHODS.openPage]: async (raw) => {
      const found = await cards.one(neededText(paramsOf(raw), "cardId"));
      if (!found) return answer({ status: "missing" });
      const { group, shown } = found;
      try {
        const { refusal, file, browser } = (await group.engine.ask("inf:cards:open-page", [shown.row.cardId])) as { refusal?: string; file?: string; browser?: object };
        if (refusal !== undefined) return answer({ status: "refused", reason: refusal });
        if (file === undefined) return answer(browser ? { status: "page" } : { status: "refused", reason: "This card has no page to open." });
        const path = relative(workspace, file);
        if (path === ".." || path.startsWith(`..${sep}`)) return answer({ status: "refused", reason: "The page is outside the workspace, so Pomade cannot show it." });
        const owner = shown.row.owner;
        return answer(owner?.kind === "project" ? { status: "file", path, projectId: owner.id } : { status: "refused", reason: "The page’s project is not here any more." });
      } catch (error) {
        return answer({ status: "refused", reason: reasonOf(error) });
      }
    },

    // A session of Crew's own is a view of Crew's, which the page opens itself.
    [CARD_METHODS.openAgent]: either(CARD_METHODS.openAgent, () => Promise.resolve(answer({ status: "unavailable", reason: "The crew works in its own sessions, not in a tab." }))),
  };
}

