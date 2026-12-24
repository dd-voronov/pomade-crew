// What a session of the crew reads before its work: the `CLAUDE.md` of `Agents/Crew-agent`, that of the workspace, those
// of the folders on the way to the project, and the project's own, each with the files it imports. Claude Code reads
// them so by itself, but it would bring a person's `~/.claude` and a project's settings along, so the engine keeps
// that off and Crew gives the text, a part for each file. The files are read anew each time.
//
// With the Owner's general instructions off (`generalInstructions.ts`) only the files of `Agents/Crew-agent` with all
// they import and the project's own are given, and of what the project's import only what lies in the project.

import { lstatSync, readFileSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

import type { EngineGivenPiece, EngineInstructionsFile } from "../../engine/contract.ts";

/** A file may import others, and those others again, this many times. */
export const IMPORT_HOPS = 4;

/** Where a folder keeps its instructions; the first that is there counts. */
const NAMES = ["CLAUDE.md", ".claude/CLAUDE.md", "AGENTS.md"] as const;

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
  /** For who works in `cwd`, a project's folder or a working copy of it. */
  forFolder: (cwd: string) => EngineGivenPiece[] | undefined;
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
const realOf = (path: string): string => tried(() => realpathSync.native(path)) ?? resolve(path);

/** The path in `folder` of what lies there; undefined for what does not, and for the folder itself. */
export function wayInto(folder: string, path: string): string | undefined {
  const way = relative(folder, path);
  return way === "" || way === ".." || way.startsWith(`..${sep}`) || isAbsolute(way) ? undefined : way;
}

/** The project a working copy belongs to; the folder itself when it is no working copy. */
function projectOf(cwd: string): string {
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
};
type Found = EngineInstructionsFile & { real: string; text: string };

export function crewInstructions({ workspace, agentFolder, general = () => true, say, home = homedir() }: InstructionsOptions): Instructions {
  const missed = new Set<string>();
  const miss = (what: string): void => {
    if (missed.has(what)) return;
    missed.add(what);
    say(`${what}; the crew works without it`);
  };

  /** The files of these places with what they import, each once, in the order they are read. */
  const gather = (places: readonly Place[], say: (what: string) => void): Found[] => {
    const seen = new Set<string>();
    const all: Found[] = [];
    const take = (path: string, text: string, hops: number, place: Required<Place>, importedBy?: string): void => {
      const real = realOf(path);
      seen.add(real);
      if (text.trim() !== "") all.push({ path, ...(importedBy === undefined ? {} : { importedBy }), real, text: text.trimEnd() });
      if (hops === IMPORT_HOPS) return;
      const { folder, stand, may } = place;
      for (const named of importsOf(text)) {
        const inside = relative(folder, dirname(path));
        const paths = named.startsWith("~/") ? [join(home, named.slice(2))] : isAbsolute(named) ? [named] : [resolve(dirname(path), named), ...(inside.startsWith("..") ? [] : [resolve(stand, inside, named)])];
        if (paths.some((each) => seen.has(realOf(each)))) continue;
        const there = paths.flatMap((each) => {
          const words = textAt(each);
          return words === undefined ? [] : [{ path: each, text: words }];
        });
        const found = there.find((each) => may(realOf(each.path)));
        if (found) take(found.path, found.text, hops + 1, place, path);
        // Any word may follow an @: a name with neither a slash nor a dot is nobody's file.
        else if (there.length === 0 && /[/.]/.test(named)) say(`${path} imports ${named}, which cannot be read`);
      }
    };
    for (const { folder, stand = folder, may = () => true } of places)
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
    return all;
  };

  const piecesOf = (files: readonly Found[], keptOut: readonly EngineInstructionsFile[]): EngineGivenPiece[] | undefined => {
    const frame = (text: string, first: boolean): EngineGivenPiece => ({ from: { kind: "frame", ...(first && keptOut.length > 0 ? { keptOut } : {}) }, text });
    if (files.length === 0) return keptOut.length > 0 ? [frame(NO_FILE, true)] : undefined;
    return files.flatMap(({ path, importedBy, text }, at): EngineGivenPiece[] => [
      frame(`${at > 0 ? "\n\n" : ""}Contents of ${path}:\n\n`, at === 0),
      { from: { kind: "file", path, ...(importedBy === undefined ? {} : { importedBy }) }, text },
    ]);
  };
  /** `isSame`: a file that is given by another path. */
  const given = (all: readonly Place[], isOn: boolean, strict: readonly Place[], isSame: (file: Found, given: ReadonlySet<string>) => boolean = () => false): EngineGivenPiece[] | undefined => {
    if (isOn) return piecesOf(gather(all, miss), []);
    const files = gather(strict, miss);
    const reals = new Set(files.map(({ real }) => real));
    const out = gather(all, () => undefined).filter((file) => !reals.has(file.real) && !isSame(file, reals));
    return piecesOf(files, out.map(({ path, importedBy }) => ({ path, ...(importedBy === undefined ? {} : { importedBy }) })));
  };

  const crew: Place = { folder: agentFolder };
  return {
    common: (isOn = general()) => given([crew, { folder: workspace }], isOn, [crew]),
    forFolder(cwd) {
      const project = projectOf(cwd);
      const [copy, main] = [realOf(cwd), realOf(project)];
      const own: Place = { folder: cwd, stand: project };
      const onTheWay = between(realOf(workspace), main).map((folder) => ({ folder }));
      return given([crew, { folder: workspace }, ...onTheWay, own], general(), [crew, { ...own, may: (real) => [copy, main].some((folder) => wayInto(folder, real) !== undefined) }], ({ real }, reals) => {
        // Where the workspace is the project, its file is there again in the working copy.
        const way = wayInto(main, real);
        return way !== undefined && reals.has(realOf(join(copy, way)));
      });
    },
  };
}
