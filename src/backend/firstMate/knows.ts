// What the First Mate knows in each of its runs: its two documents on the Owner and the workspace, the names of the
// workspace's folders, with a switch its instructions, the groups with their projects and a sentence for each, the
// projects no group has, and what is open in each group. It is put together anew for each run, and opens no project's folder.

import { mkdirSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";

import { ABOUT_MAX, type About, type MateDocument } from "../../firstMate/api.ts";
import type { Group, GroupList } from "../../groups/api.ts";
import { isOfCrew, isWaiting } from "../../cards/ofCrew.ts";
import type { OwnShown } from "../engine/cardShapes.ts";
import type { RunningGroup } from "../engine/engines.ts";
import type { EngineTask } from "../engine/taskShapes.ts";
import type { Instructions } from "../engine/instructions.ts";
import { isInside } from "../engine/readOnlyFolders.ts";
import type { GroupDocuments } from "../groupDocuments.ts";
import { whenThere, writeWhole } from "../taskFiles.ts";
import { MATE_FOLDER, type MateDocuments, mateDocumentPath } from "./documents.ts";
import { projectFolders } from "./readingLock.ts";

/** `{ groups: { <id>: text }, projects: { <id>: text } }`. It goes with the workspace, as the Owner's own words do. */
export const SENTENCES_FILE = `${MATE_FOLDER}/groups.json`;
/** Of each of its documents. */
const DOCUMENT_MAX = 6000;
const OPEN_LISTED = 40;
/** The heading of a group's document that says what the group is for (`groupDocuments.ts`). */
const FOR_WHAT = /^##\s+What this group is for\s*$/im;

/** `began`: somebody works or worked on the task. */
export type OpenWork = { key?: string; title: string; is: "task" | "card"; began?: boolean };
export type KnownGroup = { id: string; name: string; about?: string; projects: { name: string; about?: string }[]; open: OpenWork[] };
/** What it knows of the workspace itself: `CAPTAIN.md`, `WORKSPACE.md`, the folders at the top, the workspace's instructions. */
export type KnownWorkspace = { owner?: string; workspace?: string; folders?: string[]; instructions?: string };
export type Knowledge = KnownWorkspace & { groups: KnownGroup[]; ungrouped: string[] };

/** The text to its limit, on one line, with "…" where it was cut. */
export function shortened(text: string, most: number): string {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length <= most ? line : `${line.slice(0, most - 1).replace(/[\uD800-\uDBFF]$/, "").trimEnd()}…`;
}

/** What cannot be read is as if it were not there, and is said once. */
function forgiving(say: (words: string) => void): <T>(what: string, from: () => T) => T | undefined {
  const said = new Map<string, string>();
  return (what, from) => {
    try {
      const answer = from();
      said.delete(what);
      return answer;
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      if (said.get(what) !== reason) say(`${what} cannot be read: ${reason}`);
      said.set(what, reason);
      return undefined;
    }
  };
}

type Kind = "groups" | "projects";
type Sentences = Record<Kind, Record<string, string>>;
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

export type Abouts = {
  group: (id: string) => About | null;
  project: (id: string) => About | null;
  /** The Owner's sentence; an empty one is taken away. Why it was not written: a file that cannot be read is theirs to mend. */
  set: (kind: Kind, id: string, text: string) => string | undefined;
};

export type AboutsOptions = {
  workspace: string;
  documents: Pick<GroupDocuments, "read">;
  /** Reads a file by its path in the workspace; undefined when it is not there. */
  readFile?: (path: string) => string | undefined;
  say: (words: string) => void;
};

/** The sentences on groups and projects, each read when it is asked for. */
export function aboutsOf({ workspace, documents, readFile = (path) => whenThere(() => readFileSync(join(workspace, path), "utf8")), say }: AboutsOptions): Abouts {
  const read = forgiving(say);
  const raw = (): Record<string, unknown> => {
    const text = readFile(SENTENCES_FILE);
    const value: unknown = text === undefined ? {} : JSON.parse(text);
    if (!isObject(value)) throw new Error("it is not an object");
    for (const kind of ["groups", "projects"] as const) if (value[kind] !== undefined && !isObject(value[kind])) throw new Error(`"${kind}" is not an object`);
    return value;
  };
  const own = (kind: Kind, id: string): string | undefined => {
    const text = (read(SENTENCES_FILE, raw) as Partial<Sentences> | undefined)?.[kind]?.[id];
    return typeof text === "string" && text.trim() !== "" ? shortened(text, ABOUT_MAX) : undefined;
  };
  const inDocument = (id: string): string | undefined => {
    const text = read(`the GROUP.md of ${id}`, () => documents.read(id).text) ?? "";
    const heading = FOR_WHAT.exec(text);
    if (!heading) return undefined;
    const below = text.slice(heading.index + heading[0].length);
    const next = below.search(/^#{1,6}\s/m);
    const words = shortened(next < 0 ? below : below.slice(0, next), ABOUT_MAX);
    return words === "" ? undefined : words;
  };
  return {
    group(id) {
      const text = own("groups", id);
      if (text !== undefined) return { text, from: "own" };
      const written = inDocument(id);
      return written === undefined ? null : { text: written, from: "group-document" };
    },
    project(id) {
      const text = own("projects", id);
      return text === undefined ? null : { text, from: "own" };
    },
    set(kind, id, text) {
      let before: Record<string, unknown>;
      try {
        before = raw();
      } catch (error) {
        return `${SENTENCES_FILE} was left as it is: ${error instanceof Error ? error.message : String(error)}`;
      }
      const { [id]: _, ...others } = (before[kind] ?? {}) as Record<string, string>;
      const words = text.trim();
      const file = join(workspace, SENTENCES_FILE);
      mkdirSync(dirname(file), { recursive: true });
      writeWhole(file, `${JSON.stringify({ groups: {}, projects: {}, ...before, [kind]: { ...others, ...(words === "" ? {} : { [id]: words }) } }, null, 2)}\n`);
      return undefined;
    },
  };
}

export type WorkspaceOptions = {
  workspace: string;
  documents: Pick<MateDocuments, "read">;
  instructions: Pick<Instructions, "ofFolder">;
  /** Whether the Owner lets it read the workspace's instructions. */
  readsInstructions: () => boolean;
  /** The names of the folders at the top of the workspace. */
  foldersIn?: (workspace: string) => string[];
  say: (words: string) => void;
};

/** A name with a dot in front is a setting. A link to a folder is one of them. */
const topFolders = (workspace: string): string[] =>
  readdirSync(workspace, { withFileTypes: true })
    .filter((each) => !each.name.startsWith(".") && (each.isDirectory() || (each.isSymbolicLink() && whenThere(() => statSync(join(workspace, each.name)))?.isDirectory() === true)))
    .map(({ name }) => name)
    .sort((a, b) => a.localeCompare(b));

/** What it knows of the workspace itself, read when it is asked for. What the instructions import from a project of these groups is left out. */
export function workspaceFacts({ workspace, documents, instructions, readsInstructions, foldersIn = topFolders, say }: WorkspaceOptions): (groups: readonly Group[]) => KnownWorkspace {
  const read = forgiving(say);
  const documentOf = (name: MateDocument): string => {
    const text = read(mateDocumentPath(name), () => documents.read(name).text)?.trim() ?? "";
    return text.length <= DOCUMENT_MAX ? text : `${text.slice(0, DOCUMENT_MAX).replace(/[\uD800-\uDBFF]$/, "")}…`;
  };
  const rulesFor = (groups: readonly Group[]): string => {
    const closed = projectFolders(workspace, groups);
    return (instructions.ofFolder(workspace, (real) => !closed.some((folder) => isInside(folder, real))) ?? []).map(({ text }) => text).join("");
  };
  return (groups) => {
    const [owner, about] = [documentOf("CAPTAIN.md"), documentOf("WORKSPACE.md")];
    const folders = read("the workspace's folder", () => foldersIn(workspace)) ?? [];
    const rules = readsInstructions() ? rulesFor(groups) : "";
    return { ...(owner === "" ? {} : { owner }), ...(about === "" ? {} : { workspace: about }), ...(folders.length === 0 ? {} : { folders }), ...(rules === "" ? {} : { instructions: rules }) };
  };
}

/** What is open in each group whose engine runs, by the group's id: the cards that wait on the Owner, then the tasks, each the newest first. */
export async function openWorkOf(running: readonly RunningGroup[], cards: readonly OwnShown[]): Promise<Map<string, OpenWork[]>> {
  const listed = await Promise.all(
    running.map(async ({ group, engine }): Promise<[string, OpenWork[]]> => {
      const { tasks } = (await engine.ask("inf:tasks:board", [])) as { tasks: EngineTask[] };
      const facts = engine.crew();
      // Whose crew it is in, and what it helps, says more than its own title.
      const open = tasks.filter(({ id, kind, status }) => kind === "work" && (status === "open" || status === "active") && facts.get(id)?.lead === undefined && facts.get(id)?.helps === undefined);
      const waiting = cards.flatMap(({ groupId, row }) => (groupId === group.id && isOfCrew(row) && isWaiting(row) ? [row] : []));
      return [
        group.id,
        [
          ...waiting.sort((a, b) => b.createdAt - a.createdAt).map(({ title }): OpenWork => ({ is: "card", title })),
          ...open.sort((a, b) => b.createdAt - a.createdAt).map(({ key, title, status }): OpenWork => ({ is: "task", key, title, began: status === "active" })),
        ].slice(0, OPEN_LISTED),
      ];
    }),
  );
  return new Map(listed);
}

/** All of it for one run. */
export function knowledgeOf({ groups, ungrouped }: GroupList, abouts: Pick<Abouts, "group" | "project">, open: ReadonlyMap<string, OpenWork[]>, workspace: KnownWorkspace = {}): Knowledge {
  const withAbout = (about: About | null): { about?: string } => (about ? { about: about.text } : {});
  return {
    ...workspace,
    groups: groups.map(({ id, name, projects }) => ({ id, name, ...withAbout(abouts.group(id)), projects: projects.map((project) => ({ name: project.name, ...withAbout(abouts.project(project.id)) })), open: open.get(id) ?? [] })),
    ungrouped: ungrouped.map(({ name }) => name),
  };
}
