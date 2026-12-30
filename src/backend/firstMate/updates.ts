// The one card about an update of Crew, for the whole workspace: which version the Owner was last told of, in the app's
// machine-local state, and what came since. The engines of the groups write none (`tellsOfUpdates` in engine/src/core/host.ts).

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import type { CrewUpdate } from "../../firstMate/api.ts";
import { compareVersions, type Release, RELEASES } from "../../firstMate/whatsNew.ts";
import { ENGINES_FOLDER } from "../engine/offWay.ts";
import { whenThere, writeWhole } from "../taskFiles.ts";

const FILE = "crew-update.json";
/** Where no version was recorded, Crew was at 0.3.0 or older, and told nobody what 0.3.0 brought. */
const FIRST_UNTOLD = "0.3.0";

/** `version`: the newest that ran. `from`: the one before the card; absent where it is not known. */
type Told = { version: string; from?: string; closed: boolean };

export type Updates = {
  /** Undefined when there is nothing to tell. */
  card: () => CrewUpdate | undefined;
  /** The Owner has read it. Why it could not be kept, a sentence. */
  close: () => string | undefined;
};

export type UpdatesOptions = {
  state: string;
  workspace: string;
  version: string;
  /** The crew works in Pomade's terminals, which have no First Mate to show a card: the version alone is recorded. */
  quiet?: boolean;
  releases?: readonly Release[];
  say: (words: string) => void;
};

/** To be made before an engine starts, which makes its group's folder. */
export function crewUpdates({ state, workspace, version, quiet = false, releases = RELEASES, say }: UpdatesOptions): Updates {
  const file = join(state, FILE);
  const read = (): Told | undefined => {
    try {
      const saved = JSON.parse(whenThere(() => readFileSync(file, "utf8")) ?? "null") as Partial<Told> | null;
      if (typeof saved?.version === "string") return { version: saved.version, ...(typeof saved.from === "string" ? { from: saved.from } : {}), closed: saved.closed === true };
    } catch (error) {
      say(`${file} cannot be read: ${String(error)}`);
    }
    return undefined;
  };
  const hasEngines = (): boolean => (whenThere(() => readdirSync(join(workspace, ENGINES_FOLDER), { withFileTypes: true })) ?? []).some((each) => each.isDirectory() && !each.name.startsWith("."));
  const put = (next: Told): string | undefined => {
    try {
      writeWhole(file, `${JSON.stringify(next)}\n`);
      return undefined;
    } catch (error) {
      say(`${file} was not written: ${String(error)}`);
      return "This could not be saved, so the card stays.";
    }
  };

  const next = (before: Told | undefined): Told => {
    if (!before) return { version, closed: quiet || !hasEngines() };
    if (compareVersions(version, before.version) <= 0) return before;
    // A card that was not closed yet goes on, with what came since.
    const from = before.closed ? before.version : before.from;
    return { version, ...(from === undefined ? {} : { from }), closed: quiet };
  };
  const saved = read();
  let told = next(saved);
  if (told !== saved) put(told);

  const isUntold = ({ version: each }: Release): boolean => compareVersions(each, version) <= 0 && (told.from === undefined ? compareVersions(each, FIRST_UNTOLD) >= 0 : compareVersions(each, told.from) > 0);
  return {
    card() {
      // After a step back to an older version the card speaks of one that does not run.
      if (told.closed || told.version !== version) return undefined;
      const since = releases.filter(isUntold);
      return since.length === 0 ? undefined : { ...(told.from === undefined ? {} : { from: told.from }), to: version, releases: since };
    },
    close() {
      const closed = { ...told, closed: true };
      const reason = put(closed);
      if (reason === undefined) told = closed;
      return reason;
    },
  };
}
