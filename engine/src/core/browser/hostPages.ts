import type {
  TaskBrowserCommandResult,
  TaskBrowserFact,
  TaskBrowserHandle,
  TaskBrowserRequest,
} from "@shared/taskBrowser";
import type { BrowserOp, BrowserOpInput } from "../axi/protocol";
import { type BrowserAnswer, invalid } from "./crewmateCommands";
import type {
  BrowserReturned,
  BrowserSlotFree,
  CrewmateBrowser,
  PageUnanswered,
} from "./taskBrowserOptions";
import type { TaskBrowsers } from "./taskBrowsers";

/** The task a step on a page is of. */
export type BrowserTask = {
  id: string;
  title: string;
  /** Its project's folder. */
  project?: string;
  /** Its evidence folder. */
  saveTo: string;
  /** Its working copy, the one place an upload comes from. */
  uploadFrom?: string;
};

/** What the core hears of the pages the host keeps. */
export type BrowserPagesNews = {
  /** `before` is what `fact` gave until now; the same as `now` when only the reading is new. */
  changed: (
    taskId: string,
    now: TaskBrowserFact | undefined,
    before: TaskBrowserFact | undefined,
  ) => void;
  returned: (taskId: string, returned: BrowserReturned) => void;
  slotFree: (taskId: string, free: BrowserSlotFree) => void;
  unanswered: (taskId: string, page: PageUnanswered) => void;
  /** Whether the task is still open; a browser of any other goes. */
  isOpen: (taskId: string) => boolean;
};

/**
 * The tasks' browsers, kept by the host: it opens the pages, keeps the rules
 * for addresses, room and sign-ins, and shows a page to the captain, who takes
 * it over there. The core keeps the crewmate's command, its cards and its wakes.
 */
export type HostBrowserPages = {
  run: <Op extends BrowserOp>(
    task: BrowserTask,
    op: Op,
    input: BrowserOpInput[Op],
  ) => Promise<BrowserAnswer>;
  request: (taskId: string, ask: BrowserAsk) => Promise<BrowserAsked>;
  fact: (taskId: string) => TaskBrowserFact | undefined;
  /** Whether exactly this browser is open now. */
  stands: (taskId: string, handle: TaskBrowserHandle) => Promise<boolean>;
  /** It was refused a browser for want of room. */
  waits: (taskId: string) => boolean;
  turn: (taskId: string, running: boolean) => void;
  stop: (taskId: string) => void;
  close: (taskId: string) => void;
  attach: (news: BrowserPagesNews) => void;
};

type BrowserAsk = TaskBrowserRequest & { site: string; savedFailed?: true };
type BrowserAsked =
  /** `marked`: with `savedFailed`, whether there was a kept sign-in to mark. */
  { ok: true; handle: TaskBrowserHandle; marked?: boolean } | { ok: false; text: string };

/** What `HomeBrowsers` asks of the browsers on this computer. */
export type LocalBrowsers = Pick<
  TaskBrowsers,
  | "isOpen"
  | "fact"
  | "lifecycleFact"
  | "waits"
  | "forgetWait"
  | "withCaptain"
  | "watch"
  | "sizeView"
  | "stopByCaptain"
  | "reopen"
  | "unstarted"
  | "turn"
  | "captainAt"
  | "forTask"
  | "takeControl"
  | "returnControl"
  | "captainInput"
  | "places"
  | "answerAsk"
  | "savedSignIns"
  | "savedSignInFor"
  | "markSavedSignInFailed"
  | "grantSavedSignIn"
  | "allowAutomaticSignIn"
  | "removeSavedSignIn"
  | "removeAllSavedSignIns"
  | "closeTask"
  | "policyChanged"
  | "privateSitesChanged"
  | "closeAll"
> & {
  openPage: (...page: Parameters<TaskBrowsers["openPage"]>) => Promise<OpenedPage>;
  requestHelp: (taskId: string, ask: BrowserAsk) => Promise<BrowserAsked>;
};

/** `file`: the page is a file for the host to show, and no browser was opened. */
export type OpenedPage =
  | { ok: true; handle: TaskBrowserHandle }
  | { ok: true; file: string }
  | { ok: false; text: string };

/** The captain's own steps on a page, which the host's view of it takes. */
const IN_THE_VIEW = "The page is shown and used in the host's own view of it.";
const GONE = "This browser is no longer running.";

export type HostPagesOptions = {
  pages: HostBrowserPages;
  /** What a step says of its task; none when the task is gone. */
  task: (taskId: string) => BrowserTask | undefined;
  isOpen: (taskId: string) => boolean;
  /** One line on the task's own timeline. */
  note: (taskId: string, text: string) => void;
  onChange: (taskId: string) => void;
  onReturned: (taskId: string, returned: BrowserReturned) => void;
  onUnanswered: (taskId: string, page: PageUnanswered) => void;
  onSlotFree: (taskId: string, free: BrowserSlotFree) => void;
};

/** The browsers of this computer's tasks where the host keeps the pages. */
export class HostPages implements LocalBrowsers {
  constructor(private readonly options: HostPagesOptions) {
    options.pages.attach({
      changed: (taskId, now, before) => {
        for (const line of historyOf(now, before)) options.note(taskId, line);
        options.onChange(taskId);
      },
      returned: (taskId, returned) => {
        if (!returned.cancelled)
          options.note(
            taskId,
            returned.saved
              ? `you let it use your sign-in at ${returned.kept ?? returned.site}`
              : "you returned control of its browser",
          );
        options.onReturned(taskId, returned);
      },
      unanswered: (taskId, page) => options.onUnanswered(taskId, page),
      slotFree: (taskId, free) => options.onSlotFree(taskId, free),
      isOpen: (taskId) => options.isOpen(taskId),
    });
  }

  forTask(taskId: string): CrewmateBrowser {
    const run = async <Op extends BrowserOp>(
      op: Op,
      input: BrowserOpInput[Op],
    ): Promise<BrowserAnswer> => {
      const task = this.options.task(taskId);
      if (!task) return invalid("This task is closed, so it has no browser.");
      return this.options.pages.run(task, op, input);
    };
    return {
      navigate: async (input) =>
        input.start
          ? invalid(
              "A start command cannot be saved with a page here, so nothing was opened. Start the project's server yourself, in the background, then open the address alone.",
            )
          : run("navigate", input),
      inspect: (input) => run("inspect", input),
      act: (input) => run("act", input),
      capture: async (input) => {
        const answer = await run("capture", input);
        const reason = input.reason?.trim();
        if (answer.picture && answer.page?.signedIn && reason)
          this.options.note(
            taskId,
            `photographed its browser's page, which may show your account: ${reason.slice(0, 200)}`,
          );
        return answer;
      },
      close: async (input = {}) => {
        const site = this.fact(taskId)?.site;
        const answer = await run("close", input);
        if (input.withdraw && !answer.refused)
          this.options.note(
            taskId,
            `withdrew its request for you to take over its browser${site ? ` at ${site}` : ""}`,
          );
        return answer;
      },
      pages: () => run("pages", {}),
    };
  }

  fact(taskId: string): TaskBrowserFact | undefined {
    return this.options.pages.fact(taskId);
  }

  lifecycleFact(taskId: string): TaskBrowserFact | undefined {
    return this.fact(taskId);
  }

  isOpen(taskId: string): boolean {
    return this.fact(taskId)?.state === "open";
  }

  withCaptain(taskId: string): boolean {
    const fact = this.fact(taskId);
    return fact?.state === "open" && fact.control !== undefined;
  }

  waits(taskId: string): boolean {
    return this.options.pages.waits(taskId);
  }

  requestHelp(taskId: string, ask: BrowserAsk): Promise<BrowserAsked> {
    return this.options.pages.request(taskId, ask);
  }

  /** The captain's press took the page in the host's view already, unless that browser is gone. */
  async takeControl(taskId: string, handle?: TaskBrowserHandle): Promise<TaskBrowserCommandResult> {
    const stands = handle ? await this.options.pages.stands(taskId, handle) : this.isOpen(taskId);
    return stands ? { ok: true } : { ok: false, text: GONE };
  }

  grantSavedSignIn(taskId: string, handle: TaskBrowserHandle): Promise<TaskBrowserCommandResult> {
    return this.takeControl(taskId, handle);
  }

  savedSignInFor(taskId: string): ReturnType<TaskBrowsers["savedSignInFor"]> {
    const fact = this.fact(taskId);
    return fact?.state === "open" ? fact.offer : undefined;
  }

  /** The request that follows carries the mark, and its answer says whether there was one to make. */
  markSavedSignInFailed(): boolean {
    return true;
  }

  stopByCaptain(taskId: string): TaskBrowserCommandResult {
    if (!this.isOpen(taskId)) return { ok: false, text: GONE };
    this.options.pages.stop(taskId);
    return { ok: true };
  }

  turn(taskId: string, running: boolean): void {
    this.options.pages.turn(taskId, running);
  }

  closeTask(taskId: string): void {
    this.options.pages.close(taskId);
  }

  async openPage(_taskId: string, page: { folder: string; path: string }): Promise<OpenedPage> {
    return { ok: true, file: `${page.folder}/${page.path}` };
  }

  // The host keeps sign-ins, private sites and its own policy, and its view takes the captain's input.

  async reopen(): Promise<TaskBrowserCommandResult> {
    return { ok: false, text: IN_THE_VIEW };
  }

  async returnControl(): Promise<TaskBrowserCommandResult> {
    return { ok: false, text: IN_THE_VIEW };
  }

  async captainInput(): ReturnType<TaskBrowsers["captainInput"]> {
    return { ok: false, text: IN_THE_VIEW };
  }

  async places(): ReturnType<TaskBrowsers["places"]> {
    return { ok: false };
  }

  async answerAsk(): Promise<TaskBrowserCommandResult> {
    return { ok: false, text: IN_THE_VIEW };
  }

  watch(): () => void {
    return () => {};
  }

  savedSignIns(): ReturnType<TaskBrowsers["savedSignIns"]> {
    return [];
  }

  allowAutomaticSignIn(): TaskBrowserCommandResult {
    return { ok: false, text: IN_THE_VIEW };
  }

  async removeSavedSignIn(): Promise<TaskBrowserCommandResult> {
    return { ok: false, text: IN_THE_VIEW };
  }

  async removeAllSavedSignIns(): Promise<TaskBrowserCommandResult> {
    return { ok: false, text: IN_THE_VIEW };
  }

  unstarted(): boolean {
    return false;
  }

  sizeView(): void {}
  captainAt(): void {}
  forgetWait(): void {}
  policyChanged(): void {}
  privateSitesChanged(): void {}
  /** The pages outlive this process for as long as the host keeps them. */
  closeAll(): void {}
}

/** What a change of the page adds to the task's timeline. */
function historyOf(now: TaskBrowserFact | undefined, before: TaskBrowserFact | undefined): string[] {
  if (!now || now === before) return [];
  const same = before?.session === now.session && before?.generation === now.generation;
  if (now.state === "stopped") {
    if (same && before?.state === "stopped") return [];
    switch (now.stopped) {
      case "captain":
        return ["you stopped its browser"];
      case "idle":
        return ["its browser stopped, unused for a while"];
      case "gone":
        return now.quit ? [] : ["its browser stopped working and was closed"];
      default:
        return [];
    }
  }
  const was = same && before?.state === "open" ? before.control : undefined;
  return [
    ...(same && before?.state === "open" ? [] : [`opened its browser at ${now.site}`]),
    ...(now.control === "waiting" && was === undefined
      ? [`asked you to take over its browser at ${now.site}`]
      : []),
    ...(now.control === "captain" && was !== "captain" ? ["you took control of its browser"] : []),
  ];
}
