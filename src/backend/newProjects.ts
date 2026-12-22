// A project that a group's first mate asks for and the Owner confirms. `prepare` checks what was asked for and puts up a
// card of Crew's own words; `press` creates what that card showed, with `project.create` of Pomade, in that group and
// nowhere else.
//
// What a press creates is kept in the app's machine-local state, `new-projects/<card>.json`, with the version of the card
// it goes with and a mark of all the card showed. It is never read from the card, a file of the workspace that any agent
// can write: a card Crew keeps nothing of, or one that is not as Crew put it up, creates nothing.
//
// A press is written down before the card takes it, and again after each step, so a stop in between loses nothing:
//
//   offered   the card asks
//   pressed   the press is noted, and the card is about to take it
//   calling   Pomade is asked, or is about to be
//   made      the project is there
//   done      the first mate knows of it
//   refused   Pomade said no; the card is about to ask again
//
// Whether Pomade did what nobody heard the answer to is told by looking: it has one project of a name and of a folder.

import { createHash, randomBytes } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { type CardPlace, cardPaths, type CardWriter, namedCardId, type SavedCard } from "pomade-kit/cards";
import { AGENT_PROMPT_MAX, type AgentTabInfo, checkProjectCreateParams, projectCreateRefusal, sameProjectKey } from "pomade-kit/protocol";
import { type ApiHandler, type HostClient, HostError } from "pomade-kit/sdk";

import type { CardsChanged } from "../cards/api.ts";
import { answerText } from "../cards/answerText.ts";
import { saidWithPress } from "../cards/commentText.ts";
import type { Group, GroupList, GroupProject, ProjectAccess } from "../groups/api.ts";
import { type FolderKind, NEW_PROJECT_BUTTON, type PrepareProject, PROJECT_METHODS } from "../projects/api.ts";
import { EMIT_REFUSALS, newProjectCard, type NewProject, outcomeTexts, pomadeRefused, PREPARE_REFUSALS, preparedText, PRESS_REFUSALS, PROBLEMS } from "../projects/texts.ts";
import type { CrewmateAnswer } from "../tasks/api.ts";
import { writerOf } from "./caller.ts";
import { closedToOthers } from "./closedToOthers.ts";
import { type CardStore, emitCard } from "./emitCard.ts";
import type { Git } from "./git.ts";
import type { MateCards } from "./mates/mateCards.ts";
import type { Mates } from "./mates/mates.ts";
import { asJson, callerOf, invalid, neededText, type Params, paramsOf } from "./params.ts";
import { projectFolderProblem } from "./projectFolder.ts";
import { refuse, Refused } from "./taskEdits.ts";
import { whenThere, writeWhole } from "./taskFiles.ts";
import type { WhoCalls } from "./whoCalls.ts";

type Step = "offered" | "pressed" | "calling" | "made" | "done" | "refused";
type Kept = {
  format: 1;
  cardId: string;
  /** The group whose card it is and where the project goes. */
  groupId: string;
  /** The version of the card whose press counts. */
  revision: number;
  /** A mark of all that version shows. */
  shown: string;
  project: NewProject;
  step: Step;
  /** The Owner's answer in the words the first mate gets. */
  answer?: string;
  /** The project there is now. */
  made?: { id: string; name: string };
  gitProblem?: string;
  why?: string;
};

/** Something passes by itself: the step is tried again. */
type Waits = { waits: true };

export type NewProjects = {
  /** The API of the first mate's command. */
  methods: Record<string, ApiHandler>;
  /** The button is the one that creates a project, on whosever card it is. */
  isPress(button: string): boolean;
  /**
   * Has the card take the press, and creates in the background what it showed. A `string` says why nothing happens, for
   * the Owner.
   */
  press<Taken extends { ok: boolean }>(press: { place: CardPlace; saved: SavedCard; revision: number }, take: () => Taken): Taken | string;
  /** Why an agent's card may not go up. */
  emitRefusal(writer: CardWriter, card: { id?: string | undefined; actions?: readonly { id: string }[] | undefined }): string | undefined;
  /** Goes on with what was cut short. */
  tryAll(): void;
  stop(): void;
};

export type NewProjectsOptions = {
  /** The app's machine-local state. */
  state: string;
  /** The workspace's folder, with no symlink in it. */
  workspace: string;
  store: CardStore;
  git: Pick<Git, "repoProblem" | "trackedBy">;
  who: WhoCalls["of"];
  tabs: () => Promise<readonly AgentTabInfo[]>;
  groups: { list(): Promise<GroupList>; follow(): Promise<void> };
  /** Pomade; undefined while it is away. */
  host: () => { project: Pick<HostClient["project"], "create"> } | undefined;
  accessOf: (project: GroupProject) => Promise<ProjectAccess>;
  writerOfMate: MateCards["writerOf"];
  mates: Pick<Mates, "answer">;
  changed: (change: CardsChanged) => void;
  say: (words: string) => void;
  now: () => number;
  retryMs?: number;
};

const NAME_MAX = 80;
const WHY_MAX = 300;
/** A line break, or a character that would make what the card shows differ from what is created. */
const HIDDEN = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;
/** Leaves room beside the answer for the notes that came with it and for what became of the press. */
const ANSWER_MAX = AGENT_PROMPT_MAX - 7000;
const RETRY_MS = 10_000;
/** How often Crew looks for a project whose folder is there after an answer it did not hear: Pomade may still be at it. */
const LOOKS = 3;

const markOf = ({ card }: SavedCard): string => createHash("sha256").update(JSON.stringify(card)).digest("hex");
const wordsOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

function askedIn(raw: unknown): PrepareProject {
  const params = paramsOf(raw as Parameters<typeof paramsOf>[0]);
  const kind: FolderKind = params.kind === "new" || params.kind === "existing" ? params.kind : invalid("kind is one of new, existing.");
  const text = (name: string): string => neededText(params, name).trim();
  return { kind, name: text("name"), folder: text("folder"), git: typeof params.git === "boolean" ? params.git : invalid("git is not true or false."), why: text("why") };
}

export function newProjects({ state, workspace, store, git, who, tabs, groups, host, accessOf, writerOfMate, mates, changed, say, now, retryMs = RETRY_MS }: NewProjectsOptions): NewProjects {
  const folder = join(state, "new-projects");
  const fileOf = (cardId: string): string => join(folder, `${cardId}.json`);
  const placeOf = ({ cardId, groupId }: Kept): CardPlace => ({ owner: { kind: "group", id: groupId }, cardId });
  const kept = new Map<string, Kept>();
  /** The presses this process has not seen from their start: whether Pomade was asked is not known. */
  const unsure = new Set<string>();
  const running = new Set<string>();
  const looks = new Map<string, number>();
  let retry: NodeJS.Timeout | undefined;
  let stopped = false;
  const hasStopped = (): boolean => stopped;

  const keep = (next: Kept): Kept => {
    mkdirSync(folder, { recursive: true });
    writeWhole(fileOf(next.cardId), `${JSON.stringify(next, null, 2)}\n`);
    kept.set(next.cardId, next);
    return next;
  };
  for (const name of (whenThere(() => readdirSync(folder)) ?? []).filter((each) => each.endsWith(".json"))) {
    try {
      const read = JSON.parse(readFileSync(join(folder, name), "utf8")) as Kept;
      kept.set(read.cardId, read);
      if (isUnderWay(read)) unsure.add(read.cardId);
    } catch (error) {
      say(`the new project kept in ${name} cannot be read: ${wordsOf(error)}`);
    }
  }

  const tell = (place: CardPlace): void => {
    store.index.follow(cardPaths(place).card);
    changed({ cards: [{ cardId: place.cardId, owner: place.owner }] });
  };
  const writeUnder = (each: Kept, text: string): void => {
    const added = store.files.addMessage(placeOf(each), { who: "host", text, at: now() });
    if (!added.ok) say(`nothing was written under ${each.cardId}: ${added.message}`);
    tell(placeOf(each));
  };

  // What comes of a press.

  /** The Owner's answer, once the card has it; undefined when the stop came before. */
  const answerOf = (each: Kept): string | undefined => {
    const place = placeOf(each);
    const read = store.files.read(place);
    if (read.status !== "ok" || read.saved.state !== "answered" || read.saved.revision !== each.revision || read.saved.answered.button.id !== NEW_PROJECT_BUTTON) return undefined;
    const { answered } = read.saved;
    // `cards.answer` writes the notes that came with an answer at the answer's own time.
    const notes = store.files.thread(place).flatMap((entry) => (entry.kind === "message" && entry.message.who === "captain" && entry.message.at === answered.at ? [entry.message.text] : [])).at(-1);
    return [answerText(read.saved, answered, ANSWER_MAX), ...(notes === undefined ? [] : [saidWithPress(each.cardId, undefined, notes)])].join("\n");
  };

  /** The project the press asks for, as it is in the group now. */
  const found = async ({ groupId, project }: Kept): Promise<GroupProject | undefined> =>
    (await groups.list()).groups.find(({ id }) => id === groupId)?.projects.find(({ name, root }) => sameProjectKey(name, project.name) && sameProjectKey(root, project.path));

  const create = async (each: Kept): Promise<Kept | Waits> => {
    const { cardId, groupId, project } = each;
    const made = ({ id, name }: { id: string; name: string }, gitProblem?: string): Kept => ({ ...each, step: "made", made: { id, name }, ...(gitProblem !== undefined ? { gitProblem } : {}) });
    const pomade = host();
    if (!pomade) return { waits: true };
    const wasUnsure = unsure.has(cardId);
    if (wasUnsure) {
      const there = await found(each);
      if (there) return made(there);
    }
    try {
      const { path, kind, git: wantsGit } = project;
      const answer = await pomade.project.create({ name: project.name, groupId, folder: kind === "new" ? { new: path, git: wantsGit } : { existing: path, git: wantsGit } });
      return made(answer.project, answer.gitProblem);
    } catch (error) {
      unsure.add(cardId);
      say(`${cardId}: Pomade did not create the project: ${wordsOf(error)}`);
      if (!(error instanceof HostError) || error.code === "not-ready") return { waits: true };
      const there = await found(each);
      if (there) return made(there);
      const looked = (looks.get(cardId) ?? 0) + 1;
      looks.set(cardId, looked);
      if (wasUnsure && error.code === "already-exists" && looked < LOOKS) return { waits: true };
      return { ...each, step: "refused", why: pomadeRefused(error.code, error.message) };
    }
  };

  const tellMade = async (each: Kept): Promise<void> => {
    const { project, made, gitProblem, groupId, answer = "" } = each;
    if (!made) throw new Error(`${each.cardId} names no project that was made`);
    // Its first task is the group's only once Crew has seen the project there.
    await groups.follow();
    const access = await accessOf({ ...made, root: project.path });
    writeUnder(each, outcomeTexts.made(project, gitProblem));
    mates.answer(groupId, cardPaths(placeOf(each)).card, `${answer}\n\n${outcomeTexts.madeForMate(project, { id: made.id, access, gitProblem })}`, !resumed.has(each.cardId));
  };

  const askAgain = (each: Kept): Kept => {
    const { groupId, revision, why = "", answer = "", ...rest } = each;
    const place = placeOf(each);
    const read = store.files.read(place);
    if (read.status === "ok" && read.saved.state === "answered" && read.saved.revision === revision) {
      const { format, owner, relatedProjects, session, card } = read.saved;
      const raised = store.files.put({ format, owner, relatedProjects, session, revision: revision + 1, revisedAt: now(), card, state: "open" });
      if (!raised.ok) throw new Error(raised.message);
      writeUnder(each, outcomeTexts.refused(why));
    }
    mates.answer(groupId, cardPaths(place).card, `${answer}\n\n${outcomeTexts.refusedForMate(why)}`, !resumed.has(each.cardId));
    return { ...rest, groupId, revision: revision + 1, step: "offered" };
  };

  const next = async (each: Kept): Promise<Kept | Waits> => {
    switch (each.step) {
      case "pressed": {
        const answer = answerOf(each);
        return answer === undefined ? { ...each, step: "offered" } : { ...each, step: "calling", answer };
      }
      case "calling":
        return create(each);
      case "made":
        await tellMade(each);
        return { ...each, step: "done" };
      case "refused":
        return askAgain(each);
      case "offered":
      case "done":
        return each;
    }
  };

  /** Those a stop cut short: the Owner may have done nothing in the group since. */
  const resumed = new Set(unsure);
  const waiting = new Set<string>();
  const run = async (cardId: string): Promise<void> => {
    if (running.has(cardId)) return;
    running.add(cardId);
    try {
      for (let each = kept.get(cardId); each && isUnderWay(each) && !hasStopped(); each = kept.get(cardId)) {
        const reached = await next(each);
        if (hasStopped()) return;
        if ("waits" in reached) {
          if (!waiting.has(cardId)) writeUnder(each, outcomeTexts.waits);
          waiting.add(cardId);
          return;
        }
        keep(reached);
      }
      for (const known of [unsure, resumed, waiting, looks]) known.delete(cardId);
    } catch (error) {
      say(`the new project of ${cardId} waits: ${wordsOf(error)}`);
    } finally {
      running.delete(cardId);
      again();
    }
  };
  const tryAll = (): void => {
    for (const each of kept.values()) if (isUnderWay(each)) void run(each.cardId);
  };
  const again = (): void => {
    clearTimeout(retry);
    if (!stopped && [...kept.values()].some((each) => isUnderWay(each) && !running.has(each.cardId))) retry = setTimeout(tryAll, retryMs);
  };

  // What the first mate asks for.

  const checked = async ({ kind, name, folder: named, git: wantsGit, why }: PrepareProject, { id: groupId }: Group, all: GroupList): Promise<NewProject> => {
    const problems = [
      name === "" ? PROBLEMS.noName : name.length > NAME_MAX ? PROBLEMS.longName(NAME_MAX) : HIDDEN.test(name) ? PROBLEMS.hiddenIn("name") : undefined,
      why === "" ? PROBLEMS.noWhy : why.length > WHY_MAX ? PROBLEMS.longWhy(WHY_MAX) : HIDDEN.test(why) ? PROBLEMS.hiddenIn("reason") : undefined,
    ];
    const refuseFor = (more?: string): never => refuse(PREPARE_REFUSALS.because([...problems, more].filter((each) => each !== undefined)));
    if (named === "") return refuseFor(PROBLEMS.noFolder);
    if (HIDDEN.test(named)) return refuseFor(PROBLEMS.hiddenIn("folder's path"));
    if (/^~(\/|$)/.test(named)) return refuseFor(PROBLEMS.home(named));
    // The name has its own problem above, and is nothing the folder's check may trip over.
    const made = checkProjectCreateParams({ name: name === "" || HIDDEN.test(name) ? "-" : name, groupId, folder: { [kind]: named, git: wantsGit } });
    if (!made.ok) {
      const { code, message } = made.error;
      return refuseFor(code === "outside-workspace" ? PROBLEMS.outside(named) : code === "capability-denied" ? PROBLEMS.pomades(named) : code === "already-exists" ? PROBLEMS.root : message);
    }
    const { path } = made.value.folder;
    const taken = projectCreateRefusal(made.value, { projects: [...all.groups.flatMap(({ projects }) => projects), ...all.ungrouped], hasGroup: () => true });
    if (taken) problems.push(PROBLEMS.taken(taken.message));
    problems.push(projectFolderProblem(workspace, kind, path));
    const isThere = kind === "existing" && !problems.some((each) => each !== undefined);
    const tracked = isThere && wantsGit ? await git.trackedBy(join(workspace, path)) : undefined;
    if (tracked !== undefined) problems.push(PROBLEMS.tracked(path, tracked));
    if (problems.some((each) => each !== undefined)) return refuseFor();
    return { kind, name, path, git: wantsGit };
  };

  /** Asked for nothing, a Pomade that knows the call says what is missing, and one that does not says so. Neither creates anything. */
  const knowsCall = async (pomade: { project: Pick<HostClient["project"], "create"> }): Promise<boolean> => {
    try {
      await pomade.project.create({} as Parameters<typeof pomade.project.create>[0]);
      return true;
    } catch (error) {
      if (error instanceof HostError) return error.code !== "unknown-method" && error.code !== "capability-denied";
      return refuse(PREPARE_REFUSALS.noPomade);
    }
  };

  const prepare = async (request: Params): Promise<string> => {
    const caller = callerOf(request) ?? invalid("caller is missing.");
    const asked = askedIn(request.params);
    const pomade = host() ?? refuse(PREPARE_REFUSALS.noPomade);
    const there = await tabs();
    const calls = who(caller, there);
    if (calls.is !== "mate") return refuse(PREPARE_REFUSALS.notTheMate);
    const all = await groups.list();
    const group = all.groups.find(({ id }) => id === calls.groupId) ?? refuse(PREPARE_REFUSALS.noGroup);
    if (!(await knowsCall(pomade))) return refuse(PREPARE_REFUSALS.oldPomade);
    const project = await checked(asked, group, all);
    const at = join(workspace, project.path);
    const isNew = project.kind === "new";
    const folderGit = { own: !isNew && (await git.repoProblem(at)) === undefined, trackedBy: isNew ? undefined : await git.trackedBy(at) };
    // Nothing waits from here to the card, so two calls at once put up one.
    const before = [...kept.values()].find((each) => sameProjectKey(each.project.path, project.path) && (isUnderWay(each) || isAsking(each)));
    if (before) return refuse(PREPARE_REFUSALS.askedAlready(project.path, before.cardId));

    const tab = there.find(({ tabId }) => tabId === caller.tabId);
    const agent = { tabId: caller.tabId, sessionId: tab?.sessionId ?? null, agentId: tab?.agentId ?? null, cwd: tab?.cwd ?? null };
    const code = randomBytes(4).toString("hex");
    const made = emitCard(store, {
      params: { id: `new-project-${code}`, ...newProjectCard(project, { group: group.name, why: asked.why, folderGit }) },
      writer: { ...writerOf(agent, tab?.title), ...writerOfMate(group.id) },
      owner: { kind: "group", id: group.id },
      agent,
      now: now(),
      newId: code,
    });
    if (made.status !== "shown") return refuse(made.status === "refused" ? made.refusal : PREPARE_REFUSALS.because([]));
    const { card, revision } = made.saved;
    const place: CardPlace = { owner: made.saved.owner, cardId: card.id };
    // As the file gives it, which is how a press will find it.
    const written = store.files.read(place);
    keep({ format: 1, cardId: card.id, groupId: group.id, revision, shown: markOf(written.status === "ok" ? written.saved : made.saved), project, step: "offered" });
    tell(place);
    return preparedText(card.id, card.title);
  };

  const isAsking = (each: Kept): boolean => {
    const read = store.files.read(placeOf(each));
    return each.step === "offered" && read.status === "ok" && read.saved.state === "open";
  };

  return {
    methods: closedToOthers(
      {
        async [PROJECT_METHODS.prepare](raw) {
          const answer = (value: CrewmateAnswer) => asJson(value);
          try {
            return answer({ status: "answered", text: await prepare(paramsOf(raw)) });
          } catch (error) {
            if (error instanceof Refused) return answer({ status: "refused", refusal: error.message });
            throw error;
          }
        },
      },
      [],
    ),
    isPress: (button) => button === NEW_PROJECT_BUTTON,
    press({ place, saved, revision }, take) {
      // The card itself refuses a press on a version that is not the one it has now.
      if (saved.state !== "open" || saved.revision !== revision) return take();
      const each = kept.get(place.cardId);
      if (!each || place.owner.kind !== "group" || place.owner.id !== each.groupId) return PRESS_REFUSALS.notCrews;
      if (each.step === "done") return PRESS_REFUSALS.madeAlready(each.project.name);
      if (isUnderWay(each)) return PRESS_REFUSALS.underWay;
      if (each.revision !== revision || each.shown !== markOf(saved)) return PRESS_REFUSALS.changed;
      if (!host()) return PRESS_REFUSALS.noPomade;
      keep({ ...each, step: "pressed" });
      let isTaken = false;
      try {
        const taken = take();
        isTaken = taken.ok;
        return taken;
      } finally {
        if (isTaken) void run(place.cardId);
        else keep(each);
      }
    },
    emitRefusal(writer, { id, actions = [] }) {
      const cardId = namedCardId(id, writer);
      if (cardId !== undefined && kept.has(cardId)) return EMIT_REFUSALS.card(cardId);
      return actions.some((action) => action.id === NEW_PROJECT_BUTTON) ? EMIT_REFUSALS.button : undefined;
    },
    tryAll,
    stop() {
      stopped = true;
      clearTimeout(retry);
    },
  };
}

function isUnderWay({ step }: Kept): boolean {
  return step !== "offered" && step !== "done";
}
