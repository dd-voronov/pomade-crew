import type { ActionName } from "@shared/actions";
import type { CardAnswer } from "@shared/cards";
import type { RepoDelivery, RepoSetupCheck, RepoSetupSpec, RepoView } from "@shared/repos";
import type { Rigor } from "@shared/rigor";
import type { RepoRegistry } from "./repoRegistry";

/** A folder that is asked for as a project; `path` as it was said until the host has looked at it. */
export type HostProjectAsk = Extract<RepoSetupSpec, { kind: "adopt" }>;

/** What the host would make of it. */
export type HostProjectFound = {
  /** Whole, as the host will name it to the core. */
  path: string;
  /** The project's name in the host. */
  name: string;
  /** The folder is not there yet, and is made with the project. */
  isNew: boolean;
  /** A repository is started there. */
  git: boolean;
  /** The project gets a repository, or has one: its work is delivered. */
  hasGit: boolean;
  /** What the card starts with when the first mate suggests nothing. */
  proposed: { delivery: RepoDelivery; rigor: Rigor };
  /** The card's words on the folder and on git there. */
  facts: { folder: string; git: string };
};

/** The captain's press on a setup card. */
export type SetupPress = { arg: string; answers?: readonly CardAnswer[] };

/**
 * A host that keeps the list of projects itself, for all its apps. It adds
 * its projects here and takes them away, through the requests Settings has;
 * the first mate's setup card then asks for a project of the host's, and
 * nothing here removes, renames or moves one. Without it the core's own list
 * is the list.
 */
export type HostProjects = {
  /** Looks and changes nothing; throws why it cannot be, a sentence. */
  check: (ask: HostProjectAsk) => Promise<HostProjectFound>;
  /** Makes it after the captain's press, once however often it is asked, and has it on the core's list before it answers. Gives what of it is not ready yet, a sentence. */
  create: (ask: HostProjectAsk) => Promise<string | undefined>;
  /** Keeps a press over a stop of the app, until what it gives is called. */
  pressed: (press: SetupPress) => () => void;
  /** The presses a stop cut short. */
  unfinished: () => readonly SetupPress[];
  /** Why no new work starts in the project at `path`, a sentence: it is not this crew's any more. */
  closed: (path: string) => string | undefined;
  /** For the first mate: how to propose a project, and why none is removed, renamed or moved here. */
  words: { setup: string; fixed: string };
};

/** A setup check of a host's project, with what its card says in place of the core's own facts. */
export type HostedCheck = Exclude<RepoSetupCheck, { existing: RepoView }> & {
  hosted?: Pick<HostProjectFound, "hasGit" | "proposed" | "facts">;
};

/** The host's look at a proposed project, as the setup card takes it. */
export async function hostedSetup(
  host: HostProjects,
  repos: Pick<RepoRegistry, "check" | "chosenPlace">,
  asked: RepoSetupSpec,
): Promise<{ spec: HostProjectAsk; checked: { existing: RepoView } | HostedCheck }> {
  if (asked.kind !== "adopt") throw new Error(host.words.setup);
  const { path, name, isNew, git, ...hosted } = await host.check(asked);
  const spec: HostProjectAsk = { ...asked, path, name, git, isNew };
  const checked = isNew
    ? { origin: null, host: null, ...repos.chosenPlace(spec) }
    : await repos.check(spec);
  if ("existing" in checked) return { spec, checked };
  return { spec, checked: { ...checked, name, startsGit: false, hosted } };
}

/** An action's line for the first mate, where the host has the projects. */
export function hostedLine(host: HostProjects | undefined, action: ActionName, line: string) {
  if (!host) return line;
  if (action === "project-setup") return host.words.setup;
  if (action === "project-remove") return host.words.fixed;
  return action === "project-settings" ? `${line} ${host.words.fixed}` : line;
}

/** Why the first mate's change of a project is not made here. */
export function hostedRefusal(
  host: HostProjects | undefined,
  action: ActionName,
  value: unknown,
): string | undefined {
  if (action === "project-remove") return host?.words.fixed;
  if (action !== "project-settings") return undefined;
  const changes = (value as { changes?: { name?: unknown; path?: unknown } } | undefined)?.changes;
  return changes?.name === undefined && changes?.path === undefined ? undefined : host?.words.fixed;
}
