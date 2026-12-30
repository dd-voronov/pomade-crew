// What each version of Crew brought, in words for the Owner (`app/whats-new.json`, the newest version first).

import releases from "../../app/whats-new.json" with { type: "json" };

export type Release = { version: string; changes: { title: string; text: string }[] };
export const RELEASES: readonly Release[] = releases;

/** Below 0 when `a` is the older version. Crew's versions are three numbers. */
export const compareVersions = (a: string, b: string): number => a.localeCompare(b, "en", { numeric: true });

/** Why Crew must not be built at this version, a sentence: its update card would have nothing to tell. */
export function notesProblem(version: string, all: readonly Release[]): string | undefined {
  const release = all.find((each) => each.version === version);
  if (!release || release.changes.length === 0) return `app/whats-new.json has no notes for ${version}: write what this version brings`;
  const isBlank = release.changes.some(({ title, text }) => title.trim() === "" || text.trim() === "");
  return isBlank ? `app/whats-new.json has a change without a title or a text at ${version}` : undefined;
}
