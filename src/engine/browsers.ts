// A crewmate's web pages, as Crew gives them to the engine: the engine has the command, the rules and the wakes, Pomade
// the pages. In the engine's own words: the Owner is `captain`, a moment is in milliseconds.

/** The task a step is of. Paths are absolute. */
export type EngineBrowserTask = {
  id: string;
  title: string;
  /** Its project's folder; none for a task without a project. */
  project?: string;
  /** Pictures go here, downloads into `downloads/` below. */
  saveTo: string;
  /** Its working copy, the one place it uploads from. */
  uploadFrom?: string;
};

/** Which browser of a task: the run of Pomade it was opened in, and its number there. */
export type EngineBrowserHandle = { session: string; generation: number };

export type EngineBrowserOp = "navigate" | "inspect" | "act" | "capture" | "close" | "pages";

/** What a step answers: words for the crewmate, and the same facts typed. */
export type EngineBrowserAnswer = {
  text: string;
  refused?: "refused" | "invalid";
  held?: "waiting" | "captain";
  page?: { title: string; url: string; refs: string; controls?: number; page?: { place: number; of: number }; errors: number; did: string; signedIn?: true };
  body?: string;
  next?: string[];
  picture?: { path: string; width: number; height: number; what: string };
  diagnostics?:
    | { show: "console"; total: number; counts: Record<string, number>; rows?: { level: string; text: string }[] }
    | { show: "network"; total: number; rows: { method: string; url: string; type: string; result: string }[] };
  pages?: { place: number; title: string; url: string; current: boolean }[];
};

/** A task's browser as it is now: the line on the task, and what a card's buttons go by. */
export type EngineBrowserFact = EngineBrowserHandle & { site: string; url: string } & (
    | {
        state: "open";
        title: string;
        /** Only with two pages; `page` is the place of the current one, from 1. */
        pages?: { site: string; title: string }[];
        page?: number;
        /** The crewmate's last step in a few words. */
        did?: string;
        /** Who has it instead of the crewmate. */
        control?: "waiting" | "taking" | "captain";
        request?: { reason: string; after: string; signIn?: true };
        /** A sign-in the Owner keeps that fits the page. For their card alone: no crewmate hears of it. */
        offer?: { site: string; savedAt: number; failedAt?: number };
      }
    | { state: "stopped"; stopped: "captain" | "crewmate" | "idle" | "gone"; at: number; quit?: true }
  );

/** What a crewmate asks the Owner for on its page. */
export type EngineBrowserAsk = {
  site: string;
  reason: string;
  after: string;
  signIn?: true;
  /** The kept sign-in its page was given did not sign it in. */
  savedFailed?: true;
};

/** What the engine hears of the pages. A wake comes once for each `once`, and may come before anyone asked. */
export type EngineBrowserNews = {
  /** `before` is what the engine could read until now; the same as `now` when only the reading is new. */
  changed: (task: string, now: EngineBrowserFact | undefined, before: EngineBrowserFact | undefined) => void;
  /** `cancelled`: that browser ended while the crewmate waited or the Owner had it. */
  returned: (task: string, back: { site: string; after?: string; saved?: true; kept?: string; cancelled?: EngineBrowserHandle; once: string }) => void;
  slotFree: (task: string, free: { once: string }) => void;
  unanswered: (task: string, page: { site: string; url: string; once: string }) => void;
  /** Whether the task is still open; the pages of any other go. */
  isOpen: (task: string) => boolean;
};

/** The pages of one group's crewmates. Nothing here rejects or waits without an end. */
export type EngineBrowsers = {
  run: (task: EngineBrowserTask, op: EngineBrowserOp, input: object) => Promise<EngineBrowserAnswer>;
  /** Pauses the browser for the Owner. `marked`, only with `savedFailed`: whether there was a kept sign-in to mark. */
  request: (task: string, ask: EngineBrowserAsk) => Promise<{ ok: true; handle: EngineBrowserHandle; marked?: boolean } | { ok: false; text: string }>;
  fact: (task: string) => EngineBrowserFact | undefined;
  /** Whether exactly this browser is open, by Pomade's word now. */
  stands: (task: string, handle: EngineBrowserHandle) => Promise<boolean>;
  /** It was refused a browser for want of room, and will hear of a free place. */
  waits: (task: string) => boolean;
  /** The crewmate's turn began or ended. */
  turn: (task: string, running: boolean) => void;
  /** Its address stays, so that it can be opened again. */
  stop: (task: string) => void;
  /** The task is over: nothing of its browser stays. */
  close: (task: string) => void;
  /** The engine is up and hears from now on, what came before included. */
  attach: (news: EngineBrowserNews) => void;
};
