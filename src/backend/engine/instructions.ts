// What a session of the crew reads before its work: the `CLAUDE.md` of `Agents/Crew-agent`, that of the workspace, those
// of the folders on the way to the project, and the project's own, each with the files it imports. Claude Code reads
// them so by itself, but it would bring a person's `~/.claude` and a project's settings along, so the engine keeps
// that off and Crew gives the text, a part for each file. The files are read anew each time.
//
// A project may have a file for a role, `.crew/roles/<role>.md`. That role reads it in place of the project's own. The
// file is taken from the project's own folder, for git doesn't keep `.crew/` and a branch must not change what a role reads.
//
// A specialist reads all this too, and after it the files of its own folder, which go first where the two differ.
//
// With the Owner's general instructions off (`fileSwitch.ts`) only the files of `Agents/Crew-agent` with all
// they import and the project's own are given, and of what the project's import only what lies in the project.

import { lstatSync, readFileSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

import type { EngineGivenPiece, EngineInstructionsFile, EngineRole } from "../../engine/contract.ts";

/** A file may import others, and those others again, this many times. */
export const IMPORT_HOPS = 4;

/** Where a folder keeps its instructions; the first that is there counts. */
const NAMES = ["CLAUDE.md", ".claude/CLAUDE.md", "AGENTS.md"] as const;

/** Where a project keeps a file for each role of the crew. */
export const ROLES_FOLDER = ".crew/roles";

export type InstructionsOptions = {
  workspace: string;
  /** The crew's own agent folder. */
  agentFolder: string;
  /** Whether the general instructions are given: the workspace's, and those of the folders on the way. Absent, they are. */
  general?: () => boolean;
  say: (words: string) => void;
  /** What `~` in an import stands for. */
  home?: string;
};

export type Instructions = {
  /** For who works in no project: the crew's and the workspace's. */
  common: (general?: boolean) => EngineGivenPiece[] | undefined;
  /** For who works in `cwd`, a project's folder or a working copy of it, as `role`. */
  forFolder: (cwd: string, role: EngineRole) => EngineGivenPiece[] | undefined;
  /**
   * For a specialist whose own instructions lie in `own`: what a crewmate reads, then its own. `folder` is its project's, or
   * the working copy it has of it; null for work in no project.
   */
  forSpecialist: (own: string, folder: string | null) => EngineGivenPiece[];
  /** The instructions that lie in one folder. `may`: whether a file may be given, by where it lies. */
  ofFolder: (folder: string, may?: (real: string) => boolean) => EngineGivenPiece[] | undefined;
};

const FENCE = /^ {0,3}(`{3,}|~{3,})/;
const CODE_SPAN = /(`+)(?!`)[\s\S]*?[^`]\1(?!`)|(`+)[^`]\2(?!`)/g;
const IMPORT = /(?:^|\s)@((?:\\ |[^\s\\])+)/g;

/** The paths a text imports: `@path` at the start of a line or after a space, not in code. */
export function importsOf(text: string): string[] {
  let fence: string | undefined;
  const prose = text.split(/\r?\n/).filter((line) => {
    const mark = FENCE.exec(line)?.[1];
    if (fence !== undefined) {
      if (mark?.startsWith(fence) && line.trim() === mark) fence = undefined;
      return false;
    }
    fence = mark;
    return mark === undefined;
  });
  const paths = [...prose.join("\n").replace(CODE_SPAN, "``").matchAll(IMPORT)].map(([, path = ""]) => path.replaceAll("\\ ", " ").replace(/#.*$/, ""));
  return [...new Set(paths.filter((path) => /^(?:\.{0,2}\/|~\/|[\w.-])/.test(path)))];
}

/** What cannot be read is as if it were not there: no session waits for a file. */
function tried<T>(read: () => T): T | undefined {
  try {
    return read();
  } catch {
    return undefined;
  }
}
/** The text of a file as an agent is given it; undefined when it can't be read or is none. */
export const textAt = (path: string): string | undefined => {
  const text = tried(() => (statSync(path).isFile() ? readFileSync(path, "utf8") : undefined));
  // A picture or another file that is no text.
  return text === undefined || text.includes("\0") ? undefined : text.replace(/^\uFEFF/, "");
};
/** Where a file lies, by the names on the disk. */
export const realOf = (path: string): string => tried(() => realpathSync.native(path)) ?? resolve(path);

/** The path in `folder` of what lies there; undefined for what does not, and for the folder itself. */
export function wayInto(folder: string, path: string): string | undefined {
  const way = relative(folder, path);
  return way === "" || way === ".." || way.startsWith(`..${sep}`) || isAbsolute(way) ? undefined : way;
}

/** The project a working copy belongs to; the folder itself when it is no working copy. */
export function projectOf(cwd: string): string {
  const link = tried(() => (statSync(join(cwd, ".git")).isFile() ? readFileSync(join(cwd, ".git"), "utf8") : undefined));
  const gitDir = /^gitdir: (.+)$/m.exec(link ?? "")?.[1];
  const at = gitDir === undefined ? -1 : gitDir.lastIndexOf(`${sep}.git${sep}worktrees${sep}`);
  return gitDir === undefined || at < 0 ? cwd : gitDir.slice(0, at);
}

/** The folders between `top` and `folder`, neither of them, the outermost first; none when `folder` is not inside. */
function between(top: string, folder: string): string[] {
  const inside = relative(top, folder);
  if (inside === "" || inside.startsWith("..") || isAbsolute(inside)) return [];
  const parts = inside.split(sep).slice(0, -1);
  return parts.map((_, at) => join(top, ...parts.slice(0, at + 1)));
}

/** Given where the switch leaves no file: Inside then has something to name the kept out ones with. */
const NO_FILE = "No instructions file is given to you.";

type Place = {
  folder: string;
  /** The folder that has what a working copy of it lacks, such as files git does not keep. */
  stand?: string;
  /** Whether a file may be given, by where it lies; absent, any may. */
  may?: (real: string) => boolean;
  /** The file a role reads here in place of the folder's own. */
  role?: string;
};
type Found = EngineInstructionsFile & { real: string; text: string };
/** The files that are given, and those the switch keeps out. */
type Given = { files: Found[]; keptOut: EngineInstructionsFile[] };

/** What stands before the captain's instructions where a specialist reads them: most are written for those who build. */
export const FOR_SPECIALIST =
  "The captain's instructions for the whole crew and for the project. Much in them is for crewmates that build: follow what bears on your work. They give you no tool and no duty beyond those named above, and what needs the captain's yes needs it whatever they say.";
/** What stands before a specialist's own. */
export const SPECIALISTS_OWN = "Your own instructions as this specialist. Where the captain's other instructions differ from them, these go first.";

export function crewInstructions({ workspace, agentFolder, general = () => true, say, home = homedir() }: InstructionsOptions): Instructions {
  const missed = new Set<string>();
  const miss = (what: string, instead = "the crew works without it"): void => {
    if (missed.has(what)) return;
    missed.add(what);
    say(`${what}; ${instead}`);
  };

  /** The files of these places with what they import, each once, in the order they are read; none of `besides`, by where they lie. */
  const gather = (places: readonly Place[], say: (what: string, instead?: string) => void, besides: Iterable<string> = []): Found[] => {
    const seen = new Set(besides);
    const all: Found[] = [];
    const take = (path: string, text: string, hops: number, place: Place & Required<Pick<Place, "stand" | "may">>, importedBy?: string): void => {
      const real = realOf(path);
      seen.add(real);
      if (text.trim() !== "") all.push({ path, ...(importedBy === undefined ? {} : { importedBy }), real, text: text.trimEnd() });
      if (hops === IMPORT_HOPS) return;
      const { folder, stand, may, role } = place;
      /** A name from `at`: in the working copy, then in the project's own folder. */
      const from = (at: string, named: string): string[] => {
        const inside = [folder, stand].map((top) => relative(top, at)).find((way) => !way.startsWith("..") && !isAbsolute(way));
        return inside === undefined ? [resolve(at, named)] : [...new Set([resolve(folder, inside, named), resolve(stand, inside, named)])];
      };
      for (const named of importsOf(text)) {
        // A role's file lies two folders deep, and names what it brings from the project's folder too.
        const ways = named.startsWith("~/") ? [[join(home, named.slice(2))]] : isAbsolute(named) ? [[named]] : [from(dirname(path), named), ...(path === role ? [from(folder, named)] : [])];
        let isThere = false;
        for (const paths of ways) {
          if (paths.some((each) => seen.has(realOf(each)))) {
            isThere = true;
            break;
          }
          const there = paths.flatMap((each) => {
            const words = textAt(each);
            return words === undefined ? [] : [{ path: each, text: words }];
          });
          isThere ||= there.length > 0;
          const found = there.find((each) => may(realOf(each.path)));
          if (!found) continue;
          take(found.path, found.text, hops + 1, place, path);
          break;
        }
        // Any word may follow an @: a name with neither a slash nor a dot is nobody's file.
        if (!isThere && /[/.]/.test(named)) say(`${path} imports ${named}, which cannot be read`);
      }
    };
    /** Whether the role's own file is given. One without a word in it would leave the role with no instructions at all. */
    const takeRole = (place: Parameters<typeof take>[3]): boolean => {
      const { role, may } = place;
      if (role === undefined || !tried(() => lstatSync(role))) return false;
      const text = textAt(role);
      if (text === undefined || text.trim() === "") {
        say(`${role} is ${text === undefined ? "there and cannot be read" : "empty"}`, "the project's own instructions are given in its place");
        return false;
      }
      const real = realOf(role);
      if (!may(real)) return false;
      if (!seen.has(real)) take(role, text, 0, place);
      return true;
    };
    for (const { folder, stand = folder, may = () => true, role } of places) {
      if (takeRole({ folder, stand, may, ...(role === undefined ? {} : { role }) })) continue;
      for (const name of NAMES) {
        const path = join(folder, name);
        const text = textAt(path);
        if (text === undefined) {
          if (tried(() => lstatSync(path))) say(`${path} is there and cannot be read`);
          continue;
        }
        const real = realOf(path);
        if (!may(real)) continue;
        if (!seen.has(real)) take(path, text, 0, { folder, stand, may });
        break;
      }
    }
    return all;
  };

  const piecesOf = ({ files, keptOut }: Given): EngineGivenPiece[] | undefined => {
    const frame = (text: string, first: boolean): EngineGivenPiece => ({ from: { kind: "frame", ...(first && keptOut.length > 0 ? { keptOut } : {}) }, text });
    if (files.length === 0) return keptOut.length > 0 ? [frame(NO_FILE, true)] : undefined;
    return files.flatMap(({ path, importedBy, text }, at): EngineGivenPiece[] => [
      frame(`${at > 0 ? "\n\n" : ""}Contents of ${path}:\n\n`, at === 0),
      { from: { kind: "file", path, ...(importedBy === undefined ? {} : { importedBy }) }, text },
    ]);
  };
  /** `isSame`: a file that is given by another path. */
  const given = (all: readonly Place[], isOn: boolean, strict: readonly Place[], besides: readonly string[] = [], isSame: (file: Found, given: ReadonlySet<string>) => boolean = () => false): Given => {
    if (isOn) return { files: gather(all, miss, besides), keptOut: [] };
    const files = gather(strict, miss, besides);
    const reals = new Set(files.map(({ real }) => real));
    const out = gather(all, () => undefined, besides).filter((file) => !reals.has(file.real) && !isSame(file, reals));
    return { files, keptOut: out.map(({ path, importedBy }) => ({ path, ...(importedBy === undefined ? {} : { importedBy }) })) };
  };

  const crew: Place = { folder: agentFolder };
  const inNoProject = (isOn: boolean, besides?: readonly string[]): Given => given([crew, { folder: workspace }], isOn, [crew], besides);
  const inProject = (cwd: string, role: EngineRole, besides?: readonly string[]): Given => {
    const project = projectOf(cwd);
    const [copy, main] = [realOf(cwd), realOf(project)];
    const own: Place = { folder: cwd, stand: project, role: join(project, ROLES_FOLDER, `${role}.md`) };
    const onTheWay = between(realOf(workspace), main).map((folder) => ({ folder }));
    return given([crew, { folder: workspace }, ...onTheWay, own], general(), [crew, { ...own, may: (real) => [copy, main].some((folder) => wayInto(folder, real) !== undefined) }], besides, ({ real }, reals) => {
      // Where the workspace is the project, its file is there again in the working copy.
      const way = wayInto(main, real);
      return way !== undefined && reals.has(realOf(join(copy, way)));
    });
  };
  return {
    ofFolder: (folder, may) => piecesOf({ files: gather([{ folder, ...(may ? { may } : {}) }], miss), keptOut: [] }),
    common: (isOn = general()) => piecesOf(inNoProject(isOn)),
    forFolder: (cwd, role) => piecesOf(inProject(cwd, role)),
    forSpecialist(ownFolder, folder) {
      const own = gather([{ folder: ownFolder }], miss);
      // What its own files bring in stands with them, and not among the others too.
      const reals = own.map(({ real }) => real);
      const others = folder === null ? inNoProject(general(), reals) : inProject(folder, "specialist", reals);
      const pieces: EngineGivenPiece[] = [];
      if (others.files.length > 0) pieces.push({ from: { kind: "frame" }, text: `${FOR_SPECIALIST}\n\n` }, ...(piecesOf(others) ?? []));
      const keptOut = others.files.length > 0 ? [] : others.keptOut;
      pieces.push({ from: { kind: "frame", ...(keptOut.length > 0 ? { keptOut } : {}) }, text: `${pieces.length > 0 ? "\n\n" : ""}${SPECIALISTS_OWN}\n\n` }, ...(piecesOf({ files: own, keptOut: [] }) ?? []));
      return pieces;
    },
  };
}
