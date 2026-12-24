// What a session of the crew reads before its work: the `CLAUDE.md` of `Agents/Crew-agent`, that of the workspace, those
// of the folders on the way to the project, and the project's own, each with the files it imports. Claude Code reads
// them so by itself, but it would bring a person's `~/.claude` and a project's settings along, so the engine keeps
// that off and Crew gives the text, a part for each file. The files are read anew each time.

import { lstatSync, readFileSync, realpathSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

import type { EngineGivenPiece } from "../../engine/contract.ts";

/** A file may import others, and those others again, this many times. */
export const IMPORT_HOPS = 4;

/** Where a folder keeps its instructions; the first that is there counts. */
const NAMES = ["CLAUDE.md", ".claude/CLAUDE.md", "AGENTS.md"] as const;

export type InstructionsOptions = {
  workspace: string;
  /** The crew's own agent folder. */
  agentFolder: string;
  say: (words: string) => void;
  /** What `~` in an import stands for. */
  home?: string;
};

export type Instructions = {
  /** For who works in no project: the crew's and the workspace's. */
  common: () => EngineGivenPiece[] | undefined;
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
const realOf = (path: string): string => tried(() => realpathSync(path)) ?? resolve(path);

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

export function crewInstructions({ workspace, agentFolder, say, home = homedir() }: InstructionsOptions): Instructions {
  const missed = new Set<string>();
  const miss = (what: string): void => {
    if (missed.has(what)) return;
    missed.add(what);
    say(`${what}; the crew works without it`);
  };

  const gather = (): { add: (folder: string, stand?: string) => void; pieces: () => EngineGivenPiece[] | undefined } => {
    const seen = new Set<string>();
    const parts: EngineGivenPiece[] = [];
    /** `stand`: the folder that has what a working copy of it lacks, such as files git does not keep. */
    const take = (path: string, text: string, hops: number, from: string, stand: string, importedBy?: string): void => {
      seen.add(realOf(path));
      if (text.trim() !== "")
        parts.push({ from: { kind: "frame" }, text: `${parts.length > 0 ? "\n\n" : ""}Contents of ${path}:\n\n` }, { from: { kind: "file", path, ...(importedBy === undefined ? {} : { importedBy }) }, text: text.trimEnd() });
      if (hops === IMPORT_HOPS) return;
      for (const named of importsOf(text)) {
        const inside = relative(from, dirname(path));
        const places = named.startsWith("~/") ? [join(home, named.slice(2))] : isAbsolute(named) ? [named] : [resolve(dirname(path), named), ...(inside.startsWith("..") ? [] : [resolve(stand, inside, named)])];
        if (places.some((place) => seen.has(realOf(place)))) continue;
        const found = places.map((place) => ({ place, text: textAt(place) })).find((each) => each.text !== undefined);
        // Any word may follow an @: a name with neither a slash nor a dot is nobody's file.
        if (found?.text === undefined) {
          if (/[/.]/.test(named)) miss(`${path} imports ${named}, which cannot be read`);
        } else take(found.place, found.text, hops + 1, from, stand, path);
      }
    };
    return {
      add(folder, stand = folder) {
        for (const name of NAMES) {
          const path = join(folder, name);
          const text = textAt(path);
          if (text === undefined) {
            if (tried(() => lstatSync(path))) miss(`${path} is there and cannot be read`);
            continue;
          }
          if (!seen.has(realOf(path))) take(path, text, 0, folder, stand);
          return;
        }
      },
      pieces: () => (parts.length > 0 ? parts : undefined),
    };
  };

  return {
    common() {
      const all = gather();
      all.add(agentFolder);
      all.add(workspace);
      return all.pieces();
    },
    forFolder(cwd) {
      const all = gather();
      const project = projectOf(cwd);
      all.add(agentFolder);
      all.add(workspace);
      for (const folder of between(realOf(workspace), realOf(project))) all.add(folder);
      all.add(cwd, project);
      return all.pieces();
    },
  };
}
