// What Crew's backend answers about cards (the manifest's `api`) and the event it publishes: the names
// and shapes its command and its UI share. Types and names only, so any side may read it.

import type { CardAnswered, CardMessageWho, CardOwner, CardState, EmitCardParams, SavedCard } from "pomade-kit/cards";

import type { Sessions } from "../engine/api.ts";
import type { SessionFile } from "../engine/sessionApi.ts";
import type { CardNote } from "./notes.ts";
import type { CardTimes } from "./times.ts";

export const CARD_METHODS = {
  /** `EmitRequest` → `EmitAnswer`: an agent puts a card up, or revises its own. */
  emit: "cards.emit",
  /** `ListRequest` → `CardList`: a project's cards from the index. */
  list: "cards.list",
  /** `SearchRequest` → `CardList`: the cards whose title or body has the words, best match first. */
  search: "cards.search",
  /** `ReadRequest` → `ReadAnswer`: one card whole, from its file, with its thread. */
  read: "cards.read",
  /** `AnswerRequest` → `AnswerAnswer`: the Owner's answer to an open card, written into its file and taken to its agent. */
  answer: "cards.answer",
  /** `CommentRequest` → `CommentAnswer`: the Owner's words under an open card and their notes on its parts, written into its thread and taken to its agent. */
  comment: "cards.comment",
  /** `CardCallRequest` → `CardCallAnswer`: an agent takes back an open card of its own. */
  close: "cards.close",
  /** `CardCallRequest` → `CardCallAnswer`: an agent writes under a card of its own. */
  reply: "cards.reply",
  /** `CardCallRequest` → `CardCallAnswer`: an agent corrects a required action's words. */
  reviseAction: "cards.reviseAction",
  /** `PictureRequest` → `PictureAnswer`: the bytes of a picture in a card's body, for a frame to draw. */
  picture: "cards.picture",
  /** `OpenAgentRequest` → `OpenAgentAnswer`: brings the terminal of the agent that wrote a card to the front. */
  openAgent: "cards.openAgent",
  /** `ReviewRequest` → `ReviewAnswer`: a card's frame tells how long the card has been in front of the Owner. */
  review: "cards.review",
  /** `FileRequest` → `FileAnswer`: where a file named on a card is now, for a frame to open. */
  file: "cards.file",
  /** `OpenPageRequest` → `OpenPageAnswer`: what a card's button for a page of its project leads to now. It answers nothing on the card. */
  openPage: "cards.openPage",
  /** `SentRequest` → `SentAnswer`: where the copies lie of the files the Owner sent with a line, for a frame to open. */
  sent: "cards.sent",
} as const;

/** Published when cards change, whoever changed them, or an answer's delivery does; its payload is `CardsChanged`. */
export const CARDS_CHANGED = "cards.changed";
export type CardsChanged = { cards: { cardId: string; owner: CardOwner | null }[] };

/** A pull request on GitHub: its number, and its page's address. */
export type PullRequestName = { number: number; url: string };

/** Where a command runs: the terminal tab and the project it was opened in. */
export type Caller = { tabId: string; projectId: string };

export type EmitRequest = {
  caller: Caller;
  /** The call's fields, `body_file` left out: its text is `bodyFile`. */
  params: EmitCardParams;
  /** The text of the call's `body_file`, read where the agent runs. */
  bodyFile?: string;
  /** The folder the agent made the call in, absolute: a picture's relative path starts there. */
  cwd?: string;
};
export type EmitAnswer =
  /**
   * `pictures`: how many Crew keeps a copy of for this version. `leftOut`: the copies of private files that Crew took
   * out of the branch, each with its original's absolute path, and the commit the branch is at now. `pullRequest`:
   * the one that shows this version; with a `maintainer`, the repository's, the card is a note and they merge.
   */
  | {
      status: "shown";
      cardId: string;
      title: string;
      revision: number;
      pictures: number;
      leftOut?: { head: string; files: { path: string; original: string }[] };
      pullRequest?: PullRequestName & { maintainer?: string };
      /** Paths written on the card that no file has. */
      notThere?: string[];
    }
  /** The checks refused the card; nothing was written. The words are for the agent. */
  | { status: "refused"; refusal: string }
  /** The call does not have the shape of an `emit_card` call. */
  | { status: "invalid"; message: string };

/** `params` are the fields of the verb's call (`src/cards/cardCall.ts`). */
export type CardCallRequest = { caller: Caller; params: Record<string, unknown> };
/** The words are for the agent. `refused`: nothing changed; `invalid`: the call does not have the verb's shape. */
export type CardCallAnswer = { status: "answered" | "refused" | "invalid"; text: string };

/** Which project's cards: the one named, or the group `groupScope` names in its place, else the one the caller's tab is in now, else every project's. */
type Scope = { projectId?: string; caller?: Caller };
/** A file Crew cannot read is in no state, so it is in every answer, whatever state is asked for. */
export type ListRequest = Scope & { /** The cards of a top-level group: those of its tasks, whichever projects they are in; it goes before the scope. */ groupId?: string; state?: CardState; limit?: number };
export type SearchRequest = ListRequest & { words: string };
/** `cardId` is a card's whole id, or with a `caller` the short one that agent gave its own card. */
export type ReadRequest = Scope & { cardId: string };

/**
 * What a card of the crew's own sessions says beside what is asked on it. `ended`: nothing on it waits any more, and
 * the Owner has not closed it. `changed`: since they saw it last. `waits`: they pressed, and it has not been acted on.
 */
export type CardNews =
  | { is: "ended"; why: string }
  | { is: "changed"; at: number; added: number; removed: number; rewritten: boolean }
  /** `for`: their Continue, a check that runs, its turn to merge, or what `reason` says. */
  | { is: "waits"; for: "continue" | "check" | "turn" | "other"; what: "answer" | "merge"; reason: string };

/** A session of the crew: a crewmate's by its task's id, or `firstmate`. */
export type CardLane = { groupId: string; lane: string };

/** What a row has more while the crew works in its own sessions. */
export type OwnRow = {
  /** Where it stands under "Waiting on you", from 0; null for a card that is closed. */
  order: number | null;
  /** Crew itself put it up, not an agent. */
  byCrew: boolean;
  news: CardNews | null;
  /** It is about every group's crew, so each list has it. */
  everyGroup?: true;
};

/**
 * The page a crewmate's card has a button for. `task`: the one its task has open in Pomade, and which browser of the
 * task's it was then; with `asks` the card's own buttons hand it to the Owner. `file`: an HTML file of the task's
 * project, by its path there.
 */
export type CardWebPage = { label: string } & (
  | { of: "task"; page: { groupId: string; task: string }; handle: { session: string; generation: number }; asks: boolean }
  | { of: "file"; path: string }
);

export type OwnCard = Omit<OwnRow, "order"> & {
  /** Whose session it is about; null when it is about none. */
  lane: CardLane | null;
  /** Somebody reads what the Owner writes under it. */
  replies: boolean;
  /** Where the tag of each part that is new starts in the body; empty for a card that was rewritten. */
  marks: number[];
  /** What went with the answer that closed it. */
  sent?: SentFile[];
  /** Only on an open card. */
  page?: CardWebPage;
  /** What a button does, for the pointer resting on it, by its id. */
  hints?: Record<string, string>;
};

/** A card as the index knows it. A file it cannot read is a row too: `newer` or `broken`. */
export type CardRow = {
  /** The file's path under the cards folder; it names one card, whatever the file holds. */
  path: string;
  cardId: string;
  /** `null` when the file is in a folder that names no owner. */
  owner: CardOwner | null;
} & (
  | {
      status: "ok";
      title: string;
      kind: "note" | "decision" | "merge";
      state: CardState;
      relatedProjects: string[];
      taskId: string | null;
      session: string;
      revision: number;
      createdAt: number;
      revisedAt: number;
      closedAt: number | null;
      answerButton: string | null;
      answerLabel: string | null;
      answerWords: string | null;
      own?: OwnRow;
    }
  /** Why it cannot be read, for a person. */
  | { status: "newer" | "broken"; reason: string }
);

/** `count` is every match; `cards` stops at the limit. */
/** `own`: the crew works in sessions of Crew's own. */
export type CardList = { count: number; cards: CardRow[]; own?: true };

/**
 * The agent that wrote the card's last version, as Crew on this Mac saw it: its tab, its session, its id in
 * Pomade's roster and the absolute folder it runs in, each null when Pomade did not know it.
 */
export type CardAgent = { tabId: string; sessionId: string | null; agentId: string | null; cwd: string | null };

/** A file the Owner sent with a line; the pictures of one stand first. */
export type SentFile = { name: string; bytes: number; picture?: true };
/** `picks`: how the card's questions stood when the line was sent. A line without words has `files`. */
export type CardLine = { number: number; who: CardMessageWho; text: string; at: number; files?: SentFile[]; picks?: NonNullable<CardAnswered["answers"]> };

/** A picture of a card's body, in the body's order; one the body shows twice is here twice. */
export type CardPictureFile = {
  /** The `src` of its `<img>` in the body, and what `cards.picture` takes. */
  src: string;
  /** Its file, relative to the workspace: what `pictures.show` and `tabs.openFile` take. */
  path: string;
  alt: string;
  width: number;
  height: number;
};

/**
 * A name on the card that files were found for, as `fileNames.ts` reads it there. `paths`: one for each of them,
 * relative to the workspace, as the projects are placed now.
 */
export type CardFileLink = { name: string; paths: string[] };

/** Why an answer, or a comment, has not reached its agent yet; `DELIVERY_WORDS` says each for a person. */
export type DeliveryWait =
  | "sending"
  | "no-pomade"
  | "not-ready"
  | "no-agent"
  | "closed"
  | "exited"
  | "needs-you"
  | "other-session"
  | "draft"
  /** The crewmate is held (`src/tasks/held.ts`). */
  | "held"
  | "failed";

/** Where the last thing the Owner sent from a card, an answer or a comment, is on its way to the agent. */
export type CardDelivery = { status: "delivered"; at: number } | { status: "waiting"; why: DeliveryWait; reason: string };

/**
 * What the press on a card that acts on its task became: a merge, a drop of the branch, or the close of a task
 * whose answer was read. The reason is for a person. `branch`: that branch stays, with work that is not on main.
 * `pullRequest`: the number of the one the work is in; the merge is GitHub's then, and `open` says that a drop did
 * not close it.
 */
export type CardLanding = { pullRequest?: number } & (
  | { status: "running"; kind: "merge" | "discard" | "close" }
  | { status: "waiting"; kind: "merge" | "discard" | "close"; reason: string }
  | { status: "done"; kind: "merge"; at: number; commit: string | null }
  | { status: "done"; kind: "discard"; at: number; tip: string | null; open?: true }
  | { status: "done"; kind: "close"; at: number; branch?: string }
);

/**
 * A copy of a private file that was kept out of what a merge card lands. `original` is the private file, from the
 * project's folder, else from the workspace's; `same`: the two hold the very same, else nearly. `back`: the Owner
 * lets it land. `waits`, for the crew's own sessions: that choice holds from the card's next version on.
 */
export type CardLeftOut = { path: string; hash: string; original: string; same: boolean; back: boolean; waits?: boolean };

/** Whether "Open agent" can do something; `reason` is for a person. */
export type AgentReach = { possible: true } | { possible: false; reason: string };

/** `off`: the way the crew does not work now has it; for sessions of Crew's own, may have it. */
export type MissingAnswer = { status: "missing"; off?: Sessions; /** It stood for as long as something was so, and that is over. */ over?: true };
export type ReadAnswer =
  | {
      status: "ok";
      saved: SavedCard;
      thread: CardLine[];
      agent: CardAgent | null;
      pictures: CardPictureFile[];
      links: CardFileLink[];
      /** `null` while nothing was sent to the agent for this card. */
      delivery: CardDelivery | null;
      /** `null` for a card whose press acts on no task. */
      landing: CardLanding | null;
      leftOut: CardLeftOut[];
      /** The number of the pull request the card's task has open now, which its Discard closes. */
      pullRequest: number | null;
      openAgent: AgentReach;
      /** The agent that wrote the card is in the middle of a turn in its terminal now. */
      agentWorks: boolean;
      times: CardTimes;
      own?: OwnCard;
    }
  | { status: "newer" | "broken"; reason: string }
  | MissingAnswer;

export type PictureRequest = Scope & { cardId: string; src: string };
export type PictureAnswer = { status: "ok"; type: "image/png" | "image/jpeg" | "image/webp"; base64: string } | { status: "missing" };

/** `link` is the number of one of the card's `links`, `at` that of one of its paths. */
export type FileRequest = Scope & { cardId: string; link: number; at: number };
export type FileAnswer =
  /** `path` is relative to the workspace: what `tabs.openFile` takes, with the project that owns the file. */
  | { status: "ok"; path: string; projectId: string }
  | { status: "missing" };

/** `line` is the number of a line of the thread; 0 for the answer that closed the card. */
export type SentRequest = Scope & { cardId: string; line: number };
export type SentAnswer =
  /** One for each of the line's files, relative to the workspace; null for a copy that is gone. */
  | { status: "ok"; paths: (string | null)[] }
  | { status: "missing" };

export type OpenPageRequest = Scope & { cardId: string };
export type OpenPageAnswer =
  /** `path` is relative to the workspace. */
  | { status: "file"; path: string; projectId: string }
  /** The engine opened it as the task's page. */
  | { status: "page" }
  /** The reason is for a person. */
  | { status: "refused"; reason: string }
  | { status: "missing" };

export type OpenAgentRequest = Scope & { cardId: string };
export type OpenAgentAnswer =
  | { status: "opened"; tabId: string }
  /** There is no session to go to, or Pomade refused; the reason is for a person. */
  | { status: "unavailable"; reason: string };

/**
 * One span in which the card was in front of the Owner without a break. The frame names it by `view` and tells of it
 * again while it goes on, each time whole, then once with `over`.
 */
export type ReviewRequest = Scope & { cardId: string; view: string; from: number; to: number; over: boolean };
export type ReviewAnswer = { status: "kept" | "missing" };

/**
 * The Owner's answer: a button of the card's own, the app's Decline or a note's button, with the words of
 * "Anything to add?" and the answers to the body's questions, given on the revision the Owner saw. `putBack`, with
 * the button that merges alone: those of the card's `leftOut` that are to land. `notes` go into the card's thread.
 * `files`, for the crew's own sessions: handed over before with `sessions.file`.
 */
export type AnswerRequest = Scope & { cardId: string; revision: number; button: string; words?: string; answers?: CardAnswered["answers"]; putBack?: { path: string; hash: string }[]; notes?: CardNote[]; files?: SessionFile[] };
export type AnswerAnswer =
  /**
   * `opens`: the button leads to this page of Crew's, whether or not the card stays. `asWords`: Crew has no page the
   * button could open, so the press went to the agent as the Owner's words and the card stays. `critique`: another agent
   * reads the plan with those words, and the card stays.
   */
  | { status: "answered"; saved: SavedCard; opens?: "settings"; asWords?: true; critique?: true }
  /** The card is not open any more, was revised since, or the button is not one of its own; the reason is for a person. */
  | { status: "refused"; reason: string }
  | { status: "missing" };

/**
 * `revision` is the one the Owner was looking at. One of `words`, `notes` and `files` holds something. `files` and
 * `answers`, how the card's questions stand now, are for the crew's own sessions.
 */
export type CommentRequest = Scope & { cardId: string; revision: number; words?: string; notes?: CardNote[]; files?: SessionFile[]; answers?: CardAnswered["answers"] };
export type CommentAnswer =
  /** `number` is the message's in the thread. */
  | { status: "sent"; number: number }
  /** The card is not open any more; the reason is for a person. */
  | { status: "refused"; reason: string }
  | { status: "missing" };
