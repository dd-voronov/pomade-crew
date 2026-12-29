// The Owner's specialists: each a folder in `Agents/Crew-specialists`, with its own `CLAUDE.md`, skills, notes and a
// `specialist.json` that says who may start it and what it may use (docs/SPECIALISTS.md). Crew makes none and reads
// them anew at each question. A folder with a fault is out of the list and named in the log; the others stay.

import { appendFileSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

import type { EngineGivenPiece, EngineSkill, EngineSpecialist, EngineSpecialists } from "../../engine/contract.ts";
import type { SpecialistLock } from "./specialistLock.ts";
import { type Instructions, realOf, textAt, wayInto } from "./instructions.ts";

export const SPECIALISTS_FOLDER = "Agents/Crew-specialists";
const FACTS = "specialist.json";
const WORDS = "CLAUDE.md";
export const NOTES = "notes.md";

const NAME = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const FOR_MAX = 200;
const CARD_MAX = 1000;
/** What the files of one skill take together at most. */
const SKILL_MAX = 1_000_000;
const TOOLS = ["web", "browser", "github"] as const;
const MODELS = ["low", "medium", "high"] as const;
const PLACES = ["worktree", "folder", "none"] as const;
const FIELDS = new Set(["format", "for", "groups", "projects", "tools", "model", "where", "folder", "card"]);

type Facts = EngineSpecialist & { groups?: string[]; projects?: string[] };

const isOneOf = <T extends string>(all: readonly T[], value: unknown): value is T => (all as readonly unknown[]).includes(value);
const isNames = (value: unknown): value is string[] => Array.isArray(value) && value.every((each) => typeof each === "string" && each.trim() !== "");

/** What `specialist.json` says, or in one sentence what is wrong with it. A field nobody knows is a fault: it may be a limit that was misspelt. */
export function specialistFacts(name: string, text: string): Facts | { fault: string } {
  let given: unknown;
  try {
    given = JSON.parse(text);
  } catch (error) {
    return { fault: `${FACTS} is no JSON: ${error instanceof Error ? error.message : String(error)}` };
  }
  if (typeof given !== "object" || given === null || Array.isArray(given)) return { fault: `${FACTS} has to be one object` };
  const facts = given as Record<string, unknown>;
  const wrong = (field: string, should: string): { fault: string } => ({ fault: `"${field}" in ${FACTS} has to be ${should}` });
  const unknown = Object.keys(facts).find((field) => !FIELDS.has(field));
  if (unknown !== undefined) return { fault: `${FACTS} has a field "${unknown}" that Crew does not know` };
  const { format, groups, projects, tools = ["web"], model, where, folder, card } = facts;
  if (format !== 1) return wrong("format", "1");
  const line = facts.for;
  if (typeof line !== "string" || line.trim() === "" || line.includes("\n") || line.length > FOR_MAX) return wrong("for", `one line of at most ${FOR_MAX} characters`);
  if (groups !== undefined && !isNames(groups)) return wrong("groups", "a list of group ids");
  if (projects !== undefined && !isNames(projects)) return wrong("projects", "a list of paths");
  if (!Array.isArray(tools) || !tools.every((each) => isOneOf(TOOLS, each))) return wrong("tools", `a list of ${TOOLS.join(", ")}`);
  if (model !== undefined && !isOneOf(MODELS, model)) return wrong("model", MODELS.join(", or "));
  if (where !== undefined && !isOneOf(PLACES, where)) return wrong("where", PLACES.join(", or "));
  if (folder !== undefined && (typeof folder !== "string" || !folder.split("/").every((part) => /^[^.\s\\][^\\]*$/.test(part)))) return wrong("folder", "a path inside the project, with no name that starts with a dot");
  if (card !== undefined && (typeof card !== "string" || card.length > CARD_MAX)) return wrong("card", `a text of at most ${CARD_MAX} characters`);
  return {
    name,
    for: line.trim(),
    tools: [...new Set(tools)],
    ...(model === undefined ? {} : { model }),
    ...(where === undefined ? {} : { where }),
    ...(folder === undefined ? {} : { folder }),
    ...(card === undefined || card.trim() === "" ? {} : { card: card.trim() }),
    ...(groups === undefined ? {} : { groups }),
    ...(projects === undefined ? {} : { projects }),
  };
}

const isMissing = (error: unknown): boolean => ["ENOENT", "ENOTDIR"].includes((error as NodeJS.ErrnoException).code ?? "");
const reasonOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

export type Specialists = {
  /** Every specialist there is, whoever may start it, and every folder with a fault. */
  all: () => { specialists: Facts[]; faults: { name: string; fault: string }[] };
  /** Those of a group, by name. */
  listOf: (groupId: string) => Pick<EngineSpecialists, "list" | "fault">;
  /** What the engine of a group is started with. */
  ofGroup: (groupId: string, lock: SpecialistLock) => EngineSpecialists;
};

export function specialists({ workspace, instructions, say, today = () => new Date() }: { workspace: string; instructions: Pick<Instructions, "forSpecialist">; say: (words: string) => void; today?: () => Date }): Specialists {
  const root = join(workspace, SPECIALISTS_FOLDER);
  const said = new Set<string>();
  const sayOnce = (words: string): void => {
    if (!said.has(words)) say(words);
    said.add(words);
  };

  const read = (name: string): Facts | { fault: string } => {
    if (!NAME.test(name)) return { fault: "its folder's name has to be of letters, digits, - and _" };
    const text = textAt(join(root, name, FACTS));
    if (text === undefined) return { fault: `${FACTS} is missing or cannot be read` };
    const facts = specialistFacts(name, text);
    if ("fault" in facts) return facts;
    if (!textAt(join(root, name, WORDS))?.trim()) return { fault: `${WORDS} is missing or empty` };
    return facts;
  };

  /** The names in the folder that are meant as specialists. */
  const names = (): string[] => {
    try {
      return readdirSync(root)
        .filter((name) => !name.startsWith(".") && isFolder(join(root, name)))
        .sort();
    } catch (error) {
      if (!isMissing(error)) sayOnce(`${SPECIALISTS_FOLDER} cannot be read, so there are no specialists: ${reasonOf(error)}`);
      return [];
    }
  };

  const all = (): ReturnType<Specialists["all"]> => {
    const found: Facts[] = [];
    const faults: { name: string; fault: string }[] = [];
    for (const name of names()) {
      const facts = read(name);
      if ("fault" in facts) {
        faults.push({ name, fault: facts.fault });
        sayOnce(`the specialist ${name} cannot be started: ${facts.fault}`);
        continue;
      }
      if (textAt(join(root, name, "settings.json")) !== undefined) sayOnce(`the specialist ${name} has a settings.json, which Crew does not read`);
      if (facts.tools.includes("browser")) sayOnce(`the specialist ${name} asks for the browser, which no specialist gets: a click there can send something out. It reads pages with the web.`);
      found.push(facts);
    }
    return { specialists: found, faults };
  };

  const skillsOf = (name: string): EngineSkill[] => {
    const folder = join(root, name, "skills");
    let inside: string[];
    try {
      inside = readdirSync(folder).sort();
    } catch (error) {
      if (!isMissing(error)) sayOnce(`the skills of the specialist ${name} cannot be read: ${reasonOf(error)}`);
      return [];
    }
    return inside.flatMap((skill) => {
      if (skill.startsWith(".") || !isFolder(join(folder, skill))) return [];
      try {
        if (!NAME.test(skill)) throw new Error("its name has to be of letters, digits, - and _");
        const files = filesOf(join(folder, skill));
        if (!Buffer.from(files["SKILL.md"] ?? "", "base64").toString("utf8").trim()) throw new Error("it has no SKILL.md");
        return [{ name: skill, files }];
      } catch (error) {
        sayOnce(`the skill ${skill} of the specialist ${name} is left out: ${reasonOf(error)}`);
        return [];
      }
    });
  };

  /** `project` is a whole path. */
  const isFor = (groupId: string, { groups, projects }: Facts, project?: string): boolean =>
    (groups === undefined || groups.includes(groupId)) && (projects === undefined || project === undefined || projects.some((path) => realOf(join(workspace, path)) === realOf(project)));
  const listOf: Specialists["listOf"] = (groupId) => ({
    list: (project) =>
      all()
        .specialists.filter((each) => isFor(groupId, each, project))
        .map(({ groups: _groups, projects: _projects, ...each }) => each),
    fault: (name) => all().faults.find((each) => each.name === name)?.fault,
  });

  return {
    all,
    listOf,
    ofGroup: (groupId, lock) => {
      return {
        ...listOf(groupId),
        closedTo: lock.closedTo,
        shellLock: lock.shell,
        programLock: lock.program,
        writeRefusal: lock.refusal,
        brief(name, projectFolder) {
          const facts = read(name);
          if ("fault" in facts) throw new Error(facts.fault);
          if (!isFor(groupId, facts)) throw new Error("it is not for this group.");
          const folder = join(root, name);
          const pieces: EngineGivenPiece[] = instructions.forSpecialist(folder, projectFolder);
          const notes = textAt(join(folder, NOTES))?.trim();
          if (notes) pieces.push({ from: { kind: "frame" }, text: `\n\nYour notes from earlier tasks, ${join(folder, NOTES)}. The captain accepted each and may have changed them since:\n\n` }, { from: { kind: "file", path: join(folder, NOTES) }, text: notes });
          return { instructions: pieces, skills: skillsOf(name) };
        },
        saveNote(name, { task, title, text }) {
          if (!NAME.test(name)) throw new Error(`"${name}" is no specialist's name`);
          const file = join(root, name, NOTES);
          const had = textAt(file) ?? "";
          const head = `## ${title.replace(/\s+/g, " ").trim()} (${task})`;
          const entry = `${head}\n\n${dayOf(today())}. ${text.trim()}\n`;
          // A close that is told twice keeps one note.
          if (had.includes(`${head}\n\n`) && had.includes(text.trim())) return;
          appendFileSync(file, `${had === "" ? "# Notes\n\n" : had.endsWith("\n") ? "\n" : "\n\n"}${entry}`);
        },
      };
    },
  };
}

const dayOf = (day: Date): string => `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;

function isFolder(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

/** The files of a skill's folder by their way in it, in base64 as the engine takes them. A link inside that leads out of the skill is a fault. */
function filesOf(folder: string): Record<string, string> {
  const files: Record<string, string> = {};
  const real = realOf(folder);
  let size = 0;
  const take = (at: string, depth: number): void => {
    for (const entry of readdirSync(at)) {
      if (entry === ".DS_Store" || entry === ".git") continue;
      const path = join(at, entry);
      const way = relative(real, path).split(sep).join("/");
      if (wayInto(real, realOf(path)) === undefined) throw new Error(`${way} leads out of its folder`);
      if (isFolder(path)) {
        if (depth === 8) throw new Error("its folders lie too deep");
        take(path, depth + 1);
        continue;
      }
      size += statSync(path).size;
      if (size > SKILL_MAX) throw new Error("its files are too large");
      files[way] = readFileSync(path).toString("base64");
    }
  };
  take(real, 0);
  return files;
}
