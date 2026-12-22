// How the work of a `direct-pr` task gets to GitHub and on its main: what the GitHub layer (`github/`) does at each
// step of a crewmate's merge card and of its landing. A card that goes up pushes its version and opens or updates
// the pull request; the press merges that version once GitHub lets it; Discard closes the pull request.
//
// Nothing here locks: a task offers one card at a time (`mergeCards.ts`) and has one landing at a time
// (`landings.ts`), and neither begins during the other.

import { basename } from "node:path";

import type { PullRequestName } from "../cards/api.ts";
import type { MainChoice } from "../tasks/api.ts";
import { mainTexts, type MainNames, mayPull } from "../tasks/mainTexts.ts";
import type { MergeOffer, TaskRecord } from "../tasks/record.ts";
import type { Git } from "./git.ts";
import type { GitHub, GitHubProject } from "./github/gitHub.ts";
import type { Refusal } from "./github/refusals.ts";
import { nameOf } from "./github/repository.ts";
import type { Hindrance } from "./landings.ts";
import type { BranchPlace } from "./mergeCards.ts";
import { privateFoldersOf } from "./privateCopies/folders.ts";
import { copiesInHistory } from "./privateCopies/privateCopies.ts";
import type { MergeWay } from "./taskLandings.ts";

/** A version that is on its pull request. */
export type Published = {
  pullRequest: PullRequestName;
  /** The commit Crew pushed. */
  pushed: string;
  message: { subject: string; body: string };
  /** The repository whose maintainer merges, when the account may not. */
  maintainer?: string;
};

export type PullRequests = {
  /**
   * Whether a crewmate can start whose work goes to GitHub: the project delivers there, and the local main it starts
   * from is GitHub's, moved forward first when `main` is `pull`. `pulled` is how many commits that took. The reason
   * is for the agent that asked.
   */
  ready(repo: string, main?: MainChoice): Promise<{ ok: true; pulled?: number } | { ok: false; reason: string }>;
  /**
   * Pushes the version `head` of a task's branch as one commit and has the pull request show it. `message` gives the
   * commit's message and the pull request's words, from the commits that are not in `base`.
   */
  publish(at: BranchPlace & { task: TaskRecord; head: string; message: (base: string) => Promise<Published["message"]> }): Promise<({ ok: true } & Published) | { ok: false; reason: string }>;
  /** Merges the version on GitHub as one commit, once its checks passed. */
  merge: MergeWay;
  /** Takes the branch off GitHub once it is merged there. */
  leave(at: BranchPlace): Promise<{ ok: true } | Hindrance>;
  /** Whether a task's work can be dropped: not when GitHub has merged the version one of its cards shows. */
  mayDrop(at: BranchPlace & { task: TaskRecord }): Promise<{ ok: true } | Hindrance>;
  /** Closes the pull request and takes the branch off GitHub. `open`: GitHub did not let Crew, and it is there still. */
  drop(at: BranchPlace): Promise<{ ok: true; open?: true } | Hindrance>;
  /** Whether GitHub has all of the branch's work. */
  isSent(at: BranchPlace): Promise<boolean>;
  /** Forgets here what was sent, and leaves GitHub as it is. */
  forget(at: BranchPlace): Promise<void>;
  /** Brings a branch made again from the local main up to GitHub's. */
  renew(at: BranchPlace): Promise<{ ok: true } | Hindrance>;
};

export type PullRequestsOptions = {
  gitHub: GitHub;
  git: Pick<Git, "main">;
  /** The workspace's folder, with no symlink in it. */
  workspace: string;
  say: (words: string) => void;
  now?: () => number;
};

/** What stands before the reason when GitHub takes no work now. */
export const NOT_DELIVERED = "This work is delivered as a pull request, and that cannot be done now.";

/** What time alone settles, or the person at the computer: the press stays, and Crew asks again. */
const WAITS: Partial<Record<Refusal["reason"], (text: string) => string>> = {
  "checks-running": (text) => text,
  "checks-not-started": () => "No check has reported on the pull request yet. If none does within two minutes of its last change, Crew takes it that the repository has none.",
  undecided: () => "GitHub is still working out whether the pull request can merge.",
  "not-shown": () => "GitHub does not show the new version on the pull request yet.",
  network: () => "GitHub could not be reached. Crew tries again.",
  "rate-limit": () => "GitHub takes no more requests from this account for now. Crew tries again.",
  unconfirmed: () => "GitHub did not confirm the merge yet. Crew looks again, and it is not merged twice.",
  unreadable: (text) => text.replace("; try again.", "; Crew tries again."),
  "gh-missing": (text) => goesOn(text),
  "signed-out": (text) => goesOn(text),
  "git-signed-out": (text) => goesOn(text),
};
const goesOn = (text: string): string => text.replace(", then try again.", ". It goes on by itself then.");

const hindrance = ({ reason, text }: Refusal): Hindrance => {
  const words = WAITS[reason];
  return { ok: false, waits: words !== undefined, reason: words ? words(text) : text };
};

/** What only the person whose project it is can put right. */
const OWNERS: ReadonlySet<Refusal["reason"]> = new Set([
  "gh-missing",
  "signed-out",
  "git-signed-out",
  "no-remote",
  "not-github",
  "no-repository",
  "empty-repository",
  "archived",
  "no-squash",
  "no-push",
  "base-not-pushed",
  "closed",
  "already-merged",
]);
const LATER: ReadonlySet<Refusal["reason"]> = new Set(["network", "rate-limit", "not-shown", "unreadable"]);

/** Why no card went up, and whose move it is. */
const forCrewmate = ({ reason, text }: Refusal): string => {
  if (OWNERS.has(reason)) return `${text} This is the captain's to do, not yours: say so in your report, and show the card again once it is done.`;
  return LATER.has(reason) ? `${text.replace(/ Try again (?:in a minute|within the hour)\.$/, "")} Show the card again later; your branch is as you left it.` : text;
};

/** The name of a file that stays out of the work, when the words have it: its path, its original's, or the last part of either. */
const leftOutNamed = ({ leftOut = [], putBack = [] }: TaskRecord, words: string): string | undefined => {
  const said = new Set(words.split(/[^\p{L}\p{N}._/-]+/u).map((word) => word.replace(/^[./]+|[./]+$/g, "")));
  const out = leftOut.filter(({ path, hash }) => !putBack.some((each) => each.path === path && each.hash === hash));
  const names = out.flatMap(({ path, original }) => [path, original, basename(path), basename(original)]).map((name) => name.replace(/^[./]+/, ""));
  return names.find((name) => [...said].some((word) => word === name || word.endsWith(`/${name}`)));
};

/** A landing that waits is tried at every change of a tab: GitHub is asked again only after this. */
const ASK_AGAIN_MS = 5_000;
const RATE_LIMIT_MS = 300_000;

const wait = (reason: string): Hindrance => ({ ok: false, waits: true, reason });

export function pullRequests({ gitHub, git, workspace, say, now = Date.now }: PullRequestsOptions): PullRequests {
  const asked = new Map<string, { until: number; answer: Hindrance }>();

  const readyNow = async (repo: string, choice: MainChoice | undefined): ReturnType<PullRequests["ready"]> => {
    const no = (reason: string) => ({ ok: false as const, reason });
    const found = await gitHub.project(repo);
    if (!found.ok) return no(`${NOT_DELIVERED} ${found.text}`);
    const { place, main: local } = found.project;
    const main = (await git.main(repo)).replace("refs/heads/", "");
    const stands = await local.standing(main);
    if (!stands.ok) return no(`${NOT_DELIVERED} ${stands.text}`);
    const { ahead, behind, commit } = stands;
    const isFork = nameOf(place.into) !== nameOf(place.from);
    const names: MainNames = { main, base: place.base, mayPush: place.mayMerge, ...(isFork ? { upstream: nameOf(place.into) } : {}) };
    if (ahead > 0) return no(behind > 0 ? mainTexts.diverged(ahead, behind, names) : mainTexts.ahead(ahead, names));
    if (behind === 0 || choice === "as-is") return { ok: true };
    if (choice === undefined || !mayPull(names)) return no(mainTexts.behind(behind, names));
    const pulled = await local.pull(main, commit);
    return pulled.ok ? { ok: true, pulled: behind } : no(mainTexts.notPulled(pulled.text, names));
  };
  /** The last start looked at in each project: the next one waits for it, so that two never move main at once. */
  const looks = new Map<string, Promise<unknown>>();

  /** Makes the version, looks through all a push would send, and pushes. */
  const send = async (project: GitHubProject, at: BranchPlace & { task: TaskRecord }, source: string, text: (base: string) => Promise<Published["message"]>): Promise<{ ok: true; commit: string; base: string } | Refusal | { ok: false; reason: "private"; text: string }> => {
    const main = (await git.main(at.repo)).replace("refs/heads/", "");
    const made = await project.branch.version({ branch: at.branch, source, main, text });
    if (!made.ok) return made;
    const { commit, base } = made.version;
    const look = await copiesInHistory({ worktree: at.worktree, base, head: commit, folders: privateFoldersOf(workspace, at.task), putBack: at.task.putBack ?? [] });
    if (!look.ok) return { ok: false, reason: "private", text: `Crew could not check what it would push for copies of private files, and pushes nothing without that. ${look.reason}` };
    if (look.copies.length > 0) {
      const files = look.copies.map(({ path, original }) => `${path} (a copy of ${original})`).join(", ");
      return { ok: false, reason: "private", text: `What Crew would push holds copies of private files, so nothing was pushed: ${files}. Take them out of your branch.` };
    }
    const { subject, body } = await text(base);
    const named = leftOutNamed(at.task, `${subject}\n${body}`);
    if (named !== undefined) {
      return { ok: false, reason: "private", text: `The message for the pull request names ${named}, a private file that was left out, and GitHub would show the name, so nothing was pushed. Show the card again with --squash-subject and --squash-body that do not name it.` };
    }
    const pushed = await project.branch.push(at.branch, made.version);
    return pushed.ok ? { ok: true, commit, base } : pushed;
  };

  const mergeNow = async ({ repo, worktree, branch, task, cardId, version, message }: Parameters<MergeWay>[0]): ReturnType<MergeWay> => {
    const offer: MergeOffer | undefined = task.offers?.find((each) => each.cardId === cardId);
    if (!task.pullRequest || offer?.pushed === undefined) return { ok: false, waits: false, reason: "This card shows no pull request. The crewmate has to show it again." };
    const { number } = task.pullRequest;
    const found = await gitHub.project(repo);
    if (!found.ok) return hindrance(found);
    const { project } = found;
    let commit = offer.pushed;
    if (version !== offer.head) {
      // Crew's own commit after the press is a version of its own. It is there when the last one made has its files.
      const read = await project.pullRequests.read(number);
      if (!read.ok) return hindrance(read);
      const versions = gitHub.versions(repo);
      const last = await versions.last(branch);
      const isMade = last !== undefined && (await versions.holds(last, version));
      if (isMade) commit = last;
      if (read.pullRequest.state === "open" && !(isMade && read.pullRequest.head === last)) {
        const sent = await send(project, { repo, worktree, branch, task }, version, () => Promise.resolve({ subject: offer.subject, body: offer.body }));
        if (!sent.ok) return sent.reason === "private" ? { ok: false, waits: false, reason: sent.text } : hindrance(sent);
        ({ commit } = sent);
        // GitHub goes on showing the one before for some seconds.
        const shown = await project.pullRequests.open(branch, commit, { title: offer.subject, body: offer.body });
        if (!shown.ok) return hindrance(shown);
      }
    }
    const [title = "", ...rest] = message.split("\n");
    const merged = await project.pullRequests.merge(number, commit, { title, body: rest.join("\n").trim() });
    if (merged.ok) return { ok: true, commit: merged.mergeCommit };
    return merged.reason === "already-merged" && merged.shown ? { ok: true, commit: merged.mergeCommit } : hindrance(merged);
  };

  /** What GitHub refuses for good is left there, and said in the log. */
  const orLeave = (refusal: Refusal, what: string): { ok: true; open: true } | Hindrance => {
    const stands = hindrance(refusal);
    if (stands.waits) return stands;
    say(`${what} stays on GitHub: ${refusal.text}`);
    return { ok: true, open: true };
  };

  return {
    ready(repo, main) {
      const look = (): ReturnType<PullRequests["ready"]> => readyNow(repo, main);
      const mine = (looks.get(repo) ?? Promise.resolve()).then(look, look);
      looks.set(repo, mine);
      return mine;
    },

    async publish({ repo, worktree, branch, task, head, message }) {
      const no = (refusal: Refusal) => ({ ok: false as const, reason: forCrewmate(refusal) });
      const found = await gitHub.project(repo);
      if (!found.ok) return no(found);
      const { project } = found;
      const sent = await send(project, { repo, worktree, branch, task }, head, message);
      if (!sent.ok) return sent.reason === "private" ? { ok: false, reason: sent.text } : no(sent);
      const words = await message(sent.base);
      const opened = await project.pullRequests.open(branch, sent.commit, { title: words.subject, body: words.body });
      if (!opened.ok) return no(opened);
      const { into, mayMerge } = project.place;
      return { ok: true, pullRequest: { number: opened.number, url: opened.url }, pushed: sent.commit, message: words, ...(mayMerge ? {} : { maintainer: nameOf(into) }) };
    },

    async merge(at) {
      const key = `${at.repo}\n${at.branch}\n${at.version}`;
      const before = asked.get(key);
      if (before && now() < before.until) return before.answer;
      const made = await mergeNow(at);
      asked.delete(key);
      if (!made.ok && made.waits) asked.set(key, { until: now() + (made.reason === WAITS["rate-limit"]?.("") ? RATE_LIMIT_MS : ASK_AGAIN_MS), answer: made });
      return made;
    },

    async leave({ repo, branch }) {
      const versions = gitHub.versions(repo);
      if ((await versions.last(branch)) === undefined) {
        await versions.forget(branch);
        return { ok: true };
      }
      const found = await gitHub.project(repo);
      const removed = found.ok ? await found.project.branch.remove(branch) : found;
      if (!removed.ok) {
        const left = orLeave(removed, `the branch ${branch}`);
        if (!left.ok) return left;
      }
      await versions.forget(branch);
      return { ok: true };
    },

    async mayDrop({ repo, task: { pullRequest, offers = [] } }) {
      if (!pullRequest) return { ok: true };
      const found = await gitHub.project(repo);
      const read = found.ok ? await found.project.pullRequests.read(pullRequest.number) : found;
      if (!read.ok) {
        const stands = hindrance(read);
        return stands.waits ? stands : { ok: true };
      }
      const { state, head } = read.pullRequest;
      return state === "merged" && offers.some(({ pushed }) => pushed === head) ? { ok: false, waits: false, reason: "The pull request is merged on GitHub already, so there is nothing to discard. Press Merge, and Crew clears up after it." } : { ok: true };
    },

    async drop({ repo, branch }) {
      const versions = gitHub.versions(repo);
      const last = await versions.last(branch);
      if (last === undefined) {
        await versions.forget(branch);
        return { ok: true };
      }
      const found = await gitHub.project(repo);
      if (!found.ok) {
        const left = orLeave(found, `the pull request of ${branch}`);
        if (!left.ok) return left;
        await versions.forget(branch);
        return left;
      }
      const { project } = found;
      const closed = await project.pullRequests.close(branch, last);
      const left = closed.ok || closed.reason === "already-merged" ? undefined : orLeave(closed, `the pull request of ${branch}`);
      if (left && !left.ok) return left;
      const removed = await project.branch.remove(branch);
      const stays = removed.ok ? undefined : orLeave(removed, `the branch ${branch}`);
      if (stays && !stays.ok) return stays;
      await versions.forget(branch);
      return { ok: true, ...(left ? { open: true as const } : {}) };
    },

    async isSent({ repo, branch }) {
      const versions = gitHub.versions(repo);
      const last = await versions.last(branch);
      return last !== undefined && (await versions.holds(last, `refs/heads/${branch}`));
    },

    forget: ({ repo, branch }) => gitHub.versions(repo).forget(branch),

    async renew({ repo, worktree, branch }) {
      const found = await gitHub.project(repo);
      const made = found.ok ? await found.project.branch.startFromBase(branch, worktree) : found;
      return made.ok ? { ok: true } : wait(hindrance(made).reason);
    },
  };
}
