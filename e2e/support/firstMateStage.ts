// The First Mate's screen over a scripted Crew: a made-up workspace of eight groups, and what was said to the First Mate
// before. A message the Owner sends waits to be sorted until the spec says what becomes of it. It answers in the types of
// Crew's API, so a change of a shape breaks the build here.

import { expect, type FrameLocator, type Page } from "@playwright/test";
import { createFakeHost, type FakeHost } from "pomade-kit/fake-host";
import { serveFrameRelay } from "pomade-kit/fake-host/node";
import type { ProjectIcon } from "pomade-kit/protocol";
import { type ApiHandler, connect, type JsonValue } from "pomade-kit/sdk";

import manifest from "../../app/manifest.json" with { type: "json" };
import {
  type AddFilesRequest,
  type CallBackAnswer,
  type CallBackRequest,
  type ConversationAnswer,
  type ConversationWhole,
  type CrewUpdate,
  type DeleteFileRequest,
  type DoneAnswer,
  type FileAnswer,
  type FilePartRequest,
  type FilesAnswer,
  type FindAnswer,
  FIRST_MATE_CHANGED,
  FIRST_MATE_METHODS,
  type FirstMateAnswer,
  type FolderFile,
  type GroupLine,
  type MateDocument,
  type MateDocumentAnswer,
  type MateFile,
  type MateSettings,
  type PickAnswer,
  type PickRequest,
  type RequestAnswer,
  type RequestWhole,
  type SendAnswer,
  type SendDraftAnswer,
  type SendDraftRequest,
  type SendRequest,
  type SetMateSettingsAnswer,
  type SetMateSettingsRequest,
  type SortingLine,
  type SwitchAnswer,
  type SwitchRequest,
  type WriteMateDocumentRequest,
} from "../../src/firstMate/api";
import { stageClock } from "./clock";
import { APP_PORT } from "./ports";
import { type ScreenPlace, screenPlace } from "./screenPlace";
import { PICTURE } from "./session";

const MINUTE = 60_000;
export const ago = (minutes: number): number => Date.now() - minutes * MINUTE;

type Card = GroupLine["cards"][number];
type Work = GroupLine["working"][number];
const emoji = (text: string): ProjectIcon => ({ kind: "emoji", text });
const group = (id: string, icon: string, name: string, projects: Record<string, string>): GroupLine => ({
  id,
  name,
  icon: emoji(icon),
  about: null,
  projects: Object.entries(projects).map(([key, each]) => ({ id: key, name: each, icon: null, about: null })),
  engine: "running",
  leader: false,
  cards: [],
  working: [],
  finished: [],
});
const GROUPS = (): GroupLine[] => [
  group("store", "🛍️", "Storefront", { shop: "Shop", courier: "Courier", help: "Help pages", stock: "Warehouse", mails: "Order emails" }),
  group("office", "🗂️", "Office", { invoice: "Invoices", pay: "Payroll", contract: "Contracts", desk: "Desk plan" }),
  group("paper", "🗞️", "Neighbourhood newspaper", { pages: "Pages", photos: "Photos", letters: "Letters to the editor", adverts: "Adverts" }),
  group("music", "🎵", "Music", { library: "Library", player: "Player", concerts: "Concert dates", lyrics: "Lyrics" }),
  group("tools", "🧰", "Own tools", { clip: "Clipboard", shots: "Screenshots", backup: "Backup", rename: "Rename many" }),
  group("home", "🏡", "Home", { heat: "Heating", garden: "Garden", recipes: "Recipes", chores: "Chores" }),
  group("travel", "🧭", "Travel", { trips: "Trip planner", maps: "Offline maps", pack: "Packing lists" }),
  group("school", "✏️", "School", { timer: "Homework timer", spell: "Spelling cards", maths: "Mental arithmetic" }),
];

const card = (id: string, kind: Card["kind"], title: string, projectId: string, minutes: number): Card => ({ id, kind, title, projectId, when: ago(minutes) });
export const CARDS = (): Record<string, Card[]> => ({
  store: [card("c1", "decision", "Which tax applies to gift cards sold abroad?", "shop", 180), card("c2", "merge", "Pay with one press", "shop", 48)],
  paper: [card("c4", "merge", "Photos get smaller before they are printed", "photos", 32), card("c5", "decision", "Two pages of adverts, or one?", "adverts", 14)],
  office: [card("c3", "decision", "Invoices in two languages: one page or two?", "invoice", 75), card("c6", "merge", "Contracts remind you before they end", "contract", 25)],
  music: [card("m1", "decision", "Delete the 212 songs that are there twice?", "library", 138), card("m2", "merge", "Play the next album by itself", "player", 21), card("m3", "note", "Two concerts were moved to another day", "concerts", 16)],
  tools: [card("m4", "merge", "Backups skip what did not change", "backup", 245)],
  home: [card("m5", "decision", "Water the garden when it may rain in the evening?", "garden", 308)],
  travel: [card("m6", "decision", "Which countries should the maps have from the start?", "maps", 60), card("m7", "merge", "Packing lists for the winter", "pack", 9)],
});

const work = (key: string, title: string, projectId: string): Work => ({ task: `t-${key}`, key, title, projectId });
const WORK: Record<string, Work[]> = {
  store: [work("SHOP-41", "A dark theme for the whole shop", "shop"), work("COUR-8", "Couriers see their next three stops", "courier"), work("STOC-3", "The count is wrong after a return", "stock")],
  office: [work("OFFI-12", "The year on the invoices of December", "invoice")],
  music: [work("MUSI-19", "Find the same song twice", "library"), work("MUSI-20", "Concerts within an hour by train", "concerts")],
  tools: [work("TOOL-6", "A shorter name for every screenshot", "shots")],
};

const DAY = 24 * 60;
const with_ = (to: string, name: string, minutes: number): RequestWhole["way"][number] => ({ to, name, by: "first-mate", at: ago(minutes), is: "with" });
const requestsOf = (waits: boolean): RequestWhole[] => [
  { id: "r14", number: 14, words: "Put the opening hours of the holidays on the help pages.", at: ago(4), state: "on-its-way", to: { id: "store", name: "Storefront" }, way: [with_("store", "Storefront", 4)], asked: [], tasks: [] },
  {
    id: "r13",
    number: 13,
    words: "The invoices of December show the year 2025. Please correct them, also the ones that went out already, and tell me how many there were.",
    at: ago(39),
    state: "in-work",
    to: { id: "office", name: "Office" },
    task: { id: "t-OFFI-12", key: "OFFI-12" },
    way: [with_("office", "Office", 39)],
    asked: [],
    tasks: [{ id: "t-OFFI-12", key: "OFFI-12", title: "The year on the invoices of December", groupId: "office", status: "active" }],
  },
  {
    id: "r12",
    number: 12,
    words: "The email after an order says “Dear customer” even when we know the name.",
    at: ago(252),
    state: "done",
    to: { id: "store", name: "Storefront" },
    task: { id: "t-SHOP-34", key: "SHOP-34" },
    from: { id: "c4", number: 4 },
    way: [{ to: "office", name: "Office", by: "owner", at: ago(252), endedAt: ago(251), is: "sent-back", said: "We only write invoices. The emails after an order are the shop’s." }, { to: "store", name: "Storefront", by: "owner", at: ago(248), is: "with" }],
    asked: [{ why: "Office sent it back.", at: ago(251), answer: { at: ago(248), to: "Storefront" } }],
    tasks: [{ id: "t-SHOP-34", key: "SHOP-34", title: "Emails greet by name", groupId: "store", status: "done", outcome: "Emails greet by name, or with “Hello”." }],
  },
  {
    id: "r11",
    number: 11,
    words: "Photos should get smaller before they are printed.",
    at: ago(DAY + 290),
    state: waits ? "needs-you" : "done",
    to: { id: "paper", name: "Neighbourhood newspaper" },
    task: { id: "t-PAPE-7", key: "PAPE-7" },
    way: [with_("paper", "Neighbourhood newspaper", DAY + 290)],
    asked: [],
    tasks: [{ id: "t-PAPE-7", key: "PAPE-7", title: "Photos get smaller", groupId: "paper", status: waits ? "active" : "done", ...(waits ? {} : { outcome: "Pages with photos weigh 4 MB instead of 60." }) }],
  },
  {
    id: "r10",
    number: 10,
    words: "Make the concert calendar start on Monday.",
    at: ago(2 * DAY),
    state: "called-back",
    way: [{ ...with_("music", "Music", 2 * DAY), is: "called-back", endedAt: ago(2 * DAY - 3) }],
    asked: [],
    tasks: [],
  },
];

const conversationsOf = (): ConversationWhole[] => [
  {
    id: "c5",
    number: 5,
    title: "A group for podcasts",
    at: ago(8),
    requests: [],
    messages: [
      { id: "m51", at: ago(11), text: "What do you think about a group for podcasts? I want to follow a few, and maybe record one with the neighbours.", reply: "Following them fits into Music: its Player can already keep your place in a long recording.\n\nRecording one is new. No group does that today." },
      { id: "m52", at: ago(8), text: "Would Music not get too big?", reply: "Music has four projects, Storefront has five. I would start it in Music as a fifth project, and make a group of it once there is a second one about podcasts." },
    ],
  },
  {
    id: "c4",
    number: 4,
    title: "Emails that greet by name",
    at: ago(258),
    requests: [{ id: "r12", number: 12 }],
    messages: [{ id: "m41", at: ago(258), text: "Should emails from the shop use the first name?", reply: "It is common for shops. Some of your buyers gave no name, so it needs a greeting without one." }],
  },
  {
    id: "c3",
    number: 3,
    title: "A page for children in the newspaper",
    at: ago(6 * DAY),
    requests: [],
    messages: [{ id: "m31", at: ago(6 * DAY), text: "Maybe we should have a page for children in the newspaper.", reply: "It would be the ninth page, and eight go on two sheets. One of the two pages of adverts could make room." }],
  },
];

const DOCUMENTS = (): Record<MateDocument, string | null> => ({
  "WORKSPACE.md": `# The workspace

Eight groups with 31 projects. Everything lives in one folder on this Mac.

## Main folders

- Groups: one folder for each group, its projects inside
- Library: books, manuals and notes that several groups use
- Archive: projects that are finished; nobody changes them

## Good to know

- Letters to customers belong to Storefront, letters to readers to the newspaper.
- What has no group yet stands in the folder "Loose ends".`,
  "CAPTAIN.md": null,
});

export type Scene = "empty" | "day" | "two" | "many" | "start";

/** All the scripted Crew keeps; a spec changes it and tells. */
export type Kept = {
  on: boolean;
  hindrance?: string;
  problem?: string;
  update?: CrewUpdate;
  groups: GroupLine[];
  sorting: SortingLine[];
  requests: RequestWhole[];
  conversations: ConversationWhole[];
  files: MateFile[];
  /** What lies in the folder of the Owner's files. */
  folder: FolderFile[];
  documents: Record<MateDocument, string | null>;
  settings: MateSettings;
  lookedAt: number;
  /** The reason why the next message, deletion or closing of the update card is refused. */
  refuses?: string;
  /** The crew works in Pomade's terminals, whose backend knows no First Mate. */
  inTerminals?: true;
  /** Held back until it is resolved: the answer to a message. */
  holds?: Promise<void>;
};

function keptOf(scene: Scene): Kept {
  const isStart = scene === "start";
  const waits: Record<Scene, string[]> = { empty: [], start: [], day: [], two: ["store", "paper"], many: Object.keys(CARDS()) };
  const works = scene === "empty" || isStart ? [] : scene === "day" ? ["store", "office", "music"] : Object.keys(WORK);
  const cards = CARDS();
  const requests = isStart ? [] : requestsOf(scene === "two" || scene === "many");
  return {
    on: true,
    groups: GROUPS().map((each) => ({
      ...each,
      cards: waits[scene].includes(each.id) ? (cards[each.id] ?? []).slice(0, scene === "two" && each.id === "paper" ? 1 : undefined) : [],
      working: works.includes(each.id) ? (WORK[each.id] ?? []) : [],
    })),
    sorting: [],
    requests: scene === "empty" ? requests.filter(({ state }) => state === "done" || state === "called-back") : requests,
    conversations: isStart ? [] : conversationsOf(),
    files: [],
    folder: [],
    documents: DOCUMENTS(),
    settings: { on: true, model: { model: "haiku", effort: "medium" }, ran: null, instructions: false },
    lookedAt: isStart ? 0 : Date.now(),
  };
}

export type FirstMateStage = {
  page: Page;
  fake: FakeHost;
  screen: FrameLocator;
  place: ScreenPlace;
  kept: Kept;
  /** What was asked for, the reads left out. */
  asked: { method: string; params: unknown }[];
  /** The changes are published. */
  tell: () => Promise<void>;
  /** The message that waits to be sorted, the oldest; it leaves the list and becomes what `sorted` puts in its place. */
  sort: (into: { requests?: { words?: string; to?: string; asks?: RequestWhole["asks"] }[]; conversation?: { title: string; reply?: string }; asks?: string; waits?: string; reply?: string }) => Promise<void>;
  /** A group took a request up. */
  takeUp: (number: number, key: string) => Promise<void>;
};

const READS = new Set<string>([FIRST_MATE_METHODS.read, FIRST_MATE_METHODS.request, FIRST_MATE_METHODS.conversation, FIRST_MATE_METHODS.document, FIRST_MATE_METHODS.settings, FIRST_MATE_METHODS.find, FIRST_MATE_METHODS.file, FIRST_MATE_METHODS.files]);

export async function withFirstMateStage(page: Page, scene: Scene, use: (stage: FirstMateStage) => Promise<void>, state: Record<string, JsonValue> = {}, prepare: (kept: Kept) => void = () => undefined): Promise<void> {
  const kept = keptOf(scene);
  prepare(kept);
  const asked: FirstMateStage["asked"] = [];
  const parts = new Map<string, number>();
  let next = 100;
  const id = (letter: string): string => `${letter}${++next}`;
  const nextRequest = (): number => Math.max(8, ...kept.requests.map(({ number }) => number)) + 1;
  const nextConversation = (): number => Math.max(0, ...kept.conversations.map(({ number }) => number)) + 1;
  const requestOf = (which: string): RequestWhole | undefined => kept.requests.find((each) => each.id === which);
  const conversationOf = (which: string): ConversationWhole | undefined => kept.conversations.find((each) => each.id === which);
  const nameOf = (which: string): string => kept.groups.find((each) => each.id === which)?.name ?? which;
  
  const toGroup = (request: RequestWhole, to: string, by: "first-mate" | "owner"): void => {
    const last = request.way.at(-1);
    if (last?.is === "with") Object.assign(last, { is: "called-back", endedAt: Date.now() });
    request.way.push({ to, name: nameOf(to), by, at: Date.now(), is: "with" });
    delete request.asks;
    delete request.task;
    request.tasks = [];
    Object.assign(request, { to: { id: to, name: nameOf(to) }, state: "on-its-way" });
  };
  const makeRequest = (message: SortingLine, words: string, to?: string, asks?: RequestWhole["asks"]): RequestWhole => {
    const request: RequestWhole = { id: id("r"), number: nextRequest(), message: message.id, at: Date.now(), words, ...(message.files ? { files: message.files } : {}), state: asks ? "needs-you" : "on-its-way", ...(asks ? { asks } : {}), way: [], asked: asks ? [{ why: asks.why, at: Date.now() }] : [], tasks: [] };
    if (to !== undefined) toGroup(request, to, "first-mate");
    kept.requests.unshift(request);
    return request;
  };
  const makeConversation = (message: SortingLine, title: string, reply?: string): ConversationWhole => {
    const made: ConversationWhole = { id: id("c"), number: nextConversation(), message: message.id, title, at: Date.now(), requests: [], messages: [{ id: message.id, at: message.at, text: message.text, ...(message.files ? { files: message.files } : {}), ...(reply === undefined ? {} : { reply }) }], ...(reply === undefined ? { answering: true as const } : {}) };
    kept.conversations.unshift(made);
    return made;
  };
  const endWork = (request: RequestWhole): void => {
    const last = request.way.at(-1);
    if (last?.is === "with") Object.assign(last, { is: "called-back", endedAt: Date.now() });
    for (const task of request.tasks) task.status = "dropped";
    delete request.asks;
    request.state = "called-back";
  };
  /** The tasks that would be closed. */
  const stops = (request: RequestWhole, stopWork: boolean | undefined): { status: "asks"; tasks: { id: string; key: string; title: string }[] } | undefined => {
    const begun = request.tasks.filter(({ status }) => status === "open" || status === "active");
    return begun.length > 0 && !stopWork ? { status: "asks", tasks: begun.map(({ id: task, key, title }) => ({ id: task, key, title })) } : undefined;
  };
  const versionOf = (text: string | null): string | null => (text === null ? null : `v${text.length}-${text.slice(-12)}`);

  const lines = (): FirstMateAnswer => ({
    on: kept.on,
    ...(kept.hindrance === undefined ? {} : { hindrance: kept.hindrance }),
    ...(kept.problem === undefined ? {} : { problem: kept.problem }),
    number: 0,
    ...(kept.update === undefined ? {} : { update: kept.update }),
    groups: kept.groups,
    sorting: kept.sorting,
    requests: kept.requests.map(({ way: _way, asked: _asked, tasks: _tasks, ...line }) => line),
    conversations: kept.conversations.map(({ messages: _messages, draft, drafting: _drafting, ...line }) => ({ ...line, ...(draft ? { draft: true as const } : {}) })),
    lookedAt: kept.lookedAt,
  });

  const refusal = (): { status: "refused"; reason: string } | undefined => {
    if (kept.refuses === undefined) return undefined;
    const reason = kept.refuses;
    delete kept.refuses;
    return { status: "refused", reason };
  };

  const M = FIRST_MATE_METHODS;
  const answers: Record<string, (params: never) => unknown> = {
    [M.read]: lines,
    [M.request]: ({ id: which }: { id: string }): RequestAnswer => {
      const request = requestOf(which);
      return request ? { status: "ok", request } : { status: "missing" };
    },
    [M.conversation]: ({ id: which }: { id: string }): ConversationAnswer => {
      const conversation = conversationOf(which);
      return conversation ? { status: "ok", conversation } : { status: "missing" };
    },
    [M.find]: ({ text }: { text: string }): FindAnswer => {
      const wanted = text.toLowerCase();
      const { requests, conversations } = lines();
      return { requests: requests.filter(({ number, words }) => `r-${number} ${words}`.toLowerCase().includes(wanted)), conversations: conversations.filter(({ number, title }) => `c-${number} ${title}`.toLowerCase().includes(wanted)) };
    },
    [M.filePart]: ({ id: file, at, data }: FilePartRequest): null => {
      parts.set(file, at + Buffer.from(data, "base64").length);
      return null;
    },
    [M.file]: ({ id: file }: { id: string }): FileAnswer => {
      const found = kept.files.find((each) => each.id === file);
      return found ? { status: "ok", file: found, path: `files/${found.name}`, ...(found.kind === "picture" ? { picture: { type: "image/png", data: PICTURE } } : {}) } : { status: "missing" };
    },
    [M.files]: (): FilesAnswer => ({ files: kept.folder }),
    [M.deleteFile]: ({ name }: DeleteFileRequest): DoneAnswer => {
      const refused = refusal();
      if (refused) return refused;
      kept.folder = kept.folder.filter((each) => each.name !== name);
      return { status: "done" };
    },
    [M.addFiles]: ({ request: which, files }: AddFilesRequest): DoneAnswer => {
      const request = requestOf(which);
      const [to] = request?.asks?.likely ?? [];
      if (!request?.asks?.gone || to === undefined) return { status: "refused", reason: "This request waits for no file any more." };
      request.files = [...(request.files ?? []), ...files.map(({ id: file, name }): MateFile => ({ id: file, name, kind: "file", size: parts.get(file) ?? 0 }))];
      toGroup(request, to, "owner");
      return { status: "done" };
    },
    [M.send]: async ({ text, conversation, files = [] }: SendRequest): Promise<SendAnswer> => {
      await kept.holds;
      const refused = refusal();
      if (refused) return refused;
      const sent = files.map(({ id: file, name }): MateFile => ({ id: file, name, kind: name.endsWith(".png") ? "picture" : "file", size: parts.get(file) ?? 0 }));
      kept.files.push(...sent);
      const message: SortingLine = { id: id("m"), at: Date.now(), text, ...(sent.length > 0 ? { files: sent } : {}), stage: "sorting" };
      const talk = conversation === undefined ? undefined : conversationOf(conversation);
      if (talk) {
        talk.messages.push({ id: message.id, at: message.at, text, ...(sent.length > 0 ? { files: sent } : {}) });
        talk.answering = true;
      } else {
        kept.sorting = [message, ...kept.sorting.filter(({ stage }) => stage !== "replied")];
      }
      return { status: "done", message: message.id };
    },
    [M.pick]: ({ request: which, groupId, stopWork }: PickRequest): PickAnswer => {
      const request = requestOf(which);
      if (!request) {
        const message = kept.sorting.find((each) => each.id === which);
        if (!message) return { status: "refused", reason: "It is not there any more." };
        kept.sorting = kept.sorting.filter((each) => each !== message);
        makeRequest(message, message.text, groupId);
        return { status: "done" };
      }
      const asks = stops(request, stopWork);
      if (asks) return asks;
      toGroup(request, groupId, "owner");
      return { status: "done" };
    },
    [M.callBack]: ({ request: which, stopWork }: CallBackRequest): CallBackAnswer => {
      const request = requestOf(which);
      if (!request) {
        kept.sorting = kept.sorting.filter((each) => each.id !== which);
        return { status: "called-back", left: [] };
      }
      const asks = stops(request, stopWork);
      if (asks) return asks;
      endWork(request);
      return { status: "called-back", left: [] };
    },
    [M.switch]: ({ id: which, to, stopWork }: SwitchRequest): SwitchAnswer => {
      const request = requestOf(which);
      const talk = conversationOf(which);
      const message = kept.sorting.find((each) => each.id === which);
      const asks = request && stops(request, stopWork);
      if (asks) return asks;
      const from: SortingLine = message ?? { id: id("m"), at: Date.now(), text: request?.words ?? talk?.messages[0]?.text ?? "", stage: "sorting" };
      kept.sorting = kept.sorting.filter((each) => each !== message);
      if (to === "conversation") {
        const made = makeConversation(from, from.text.slice(0, 40), "Let us talk it over.");
        if (request) {
          endWork(request);
          request.became = { id: made.id, number: made.number };
        }
        return { status: "done", id: made.id };
      }
      kept.conversations = kept.conversations.filter((each) => each !== talk);
      return { status: "done", id: makeRequest(from, from.text, undefined, { likely: ["store", "tools"], why: "Nothing in it names a group." }).id };
    },
    [M.draft]: ({ conversation }: { conversation: string }): DoneAnswer => {
      const talk = conversationOf(conversation);
      if (talk) talk.draft = { id: id("d"), text: "Start a new project for podcasts: follow a few, keep my place in each, and tell me when a new part is out.", groupId: "music" };
      return { status: "done" };
    },
    [M.dropDraft]: ({ conversation }: { conversation: string }): DoneAnswer => {
      delete conversationOf(conversation)?.draft;
      return { status: "done" };
    },
    [M.sendDraft]: ({ conversation, text, groupId }: SendDraftRequest): SendDraftAnswer => {
      const talk = conversationOf(conversation);
      if (!talk) return { status: "refused", reason: "The conversation is not there any more." };
      const request = makeRequest({ id: id("m"), at: Date.now(), text, stage: "sorting" }, text, groupId);
      delete request.message;
      request.from = { id: talk.id, number: talk.number };
      talk.requests.push({ id: request.id, number: request.number });
      delete talk.draft;
      return { status: "done", request: request.id };
    },
    [M.document]: ({ name }: { name: MateDocument }): MateDocumentAnswer => ({ status: "ok", path: name, text: kept.documents[name], version: versionOf(kept.documents[name]) }),
    [M.writeDocument]: ({ name, text, version }: WriteMateDocumentRequest): MateDocumentAnswer => {
      const isSame = versionOf(kept.documents[name]) === version;
      if (isSame) kept.documents[name] = text;
      return { status: isSame ? "ok" : "changed", path: name, text: kept.documents[name], version: versionOf(kept.documents[name]) };
    },
    [M.settings]: (): MateSettings => ({ ...kept.settings, on: kept.on }),
    [M.setSettings]: ({ on, model, instructions }: SetMateSettingsRequest): SetMateSettingsAnswer => {
      if (on !== undefined) kept.on = on;
      if (model) kept.settings.model = model;
      if (instructions !== undefined) kept.settings.instructions = instructions;
      return { status: "ok", settings: { ...kept.settings, on: kept.on } };
    },
    [M.closeUpdate]: (): DoneAnswer => {
      const refused = refusal();
      if (refused) return refused;
      delete kept.update;
      return { status: "done" };
    },
    [M.looked]: (): null => {
      kept.lookedAt = Date.now();
      return null;
    },
  };

  const clock = stageClock();
  const fake = createFakeHost({ manifest: { ...manifest, api: [...new Set([...manifest.api, ...Object.keys(clock.handlers)])] }, projects: [{ id: "shop", name: "Shop", root: "Projects/shop", icon: null }], groups: kept.groups.map(({ id: key, name }) => ({ id: key, name })), state });
  const backend = await connect({ transport: fake.transport });
  if (backend.status !== "connected") throw new Error(backend.status);
  const tell = async (): Promise<void> => void (await backend.host.events.publish(FIRST_MATE_CHANGED, {}));
  const served = Object.entries(answers).map(([method, answer]): [string, ApiHandler] => [
    method,
    async (params) => {
      const isRead = READS.has(method);
      if (!isRead) asked.push({ method, params });
      const said = JSON.parse(JSON.stringify(await answer(params as never))) as JsonValue;
      if (!isRead && method !== M.filePart) await tell();
      return said;
    },
  ]);
  await backend.host.api.serve({ ...clock.handlers, ...(kept.inTerminals ? {} : Object.fromEntries(served)) });
  fake.openAppTab({ route: "settings" });
  const relay = await serveFrameRelay(fake, { app: `http://localhost:${APP_PORT}/` });
  try {
    await page.goto(relay.url);
    const place = await screenPlace(page, fake);
    await use({
      page,
      fake,
      place,
      kept,
      asked,
      tell,
      screen: await place.open({ screen: "workspace" }),
      sort: async ({ requests = [], conversation, asks, waits, reply }) => {
        const waiting = (): SortingLine | undefined => kept.sorting.filter(({ stage }) => stage === "sorting").at(-1);
        await expect.poll(() => waiting() !== undefined, { message: "a message waits to be sorted" }).toBe(true);
        const message = waiting() as SortingLine;
        if (asks !== undefined) Object.assign(message, { stage: "asks", why: asks });
        else if (waits !== undefined) Object.assign(message, { stage: "waits", why: waits });
        else if (reply !== undefined) Object.assign(message, { stage: "replied", reply });
        else kept.sorting = kept.sorting.filter((each) => each !== message);
        for (const { words = message.text, to, asks: which } of requests) makeRequest(message, words, to, which);
        if (conversation) makeConversation(message, conversation.title, conversation.reply);
        await tell();
      },
      takeUp: async (number, key) => {
        const request = kept.requests.find((each) => each.number === number);
        if (!request?.to) throw new Error(`no group has R-${number}`);
        Object.assign(request, { state: "in-work", task: { id: `t-${key}`, key } });
        request.tasks = [{ id: `t-${key}`, key, title: request.words, groupId: request.to.id, status: "active" }];
        await tell();
      },
    });
  } finally {
    backend.host.close();
    await relay.close();
  }
}
