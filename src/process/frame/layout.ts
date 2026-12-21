// Where the ported process lives. An upstream file is found from its ported file, and back, by
// one rule: its path under a ported root mirrors its path under the matching upstream root.

/** The verbatim copy of every ported upstream file, at its upstream path. */
export const UPSTREAM_ROOT = "upstream/infinitary";
/** The pinned upstream commit, in one line. */
export const PIN_FILE = `${UPSTREAM_ROOT}/PIN`;
/** Infinitary's MIT notice, itself an upstream file; each ported root holds a copy of it. */
export const NOTICE_NAME = "LICENSE";

/** The manifest's files, one per ported area, collected by listing the folder. */
export const MANIFEST_DIR = "src/process/manifest";
/** The exceptions list's files, one per ported area, collected by listing the folder. */
export const EXCEPTIONS_DIR = "src/process/exceptions";

/** Each upstream root that is ported, and where its files land in Crew. */
export const PORTED_ROOTS: readonly { readonly upstream: string; readonly crew: string }[] = [
  { upstream: "src/", crew: "src/process/ported/" },
  { upstream: "resources/", crew: "resources/process/" },
];

/** The upstream folder's own files, which are no text source and have no manifest row. */
export const UPSTREAM_OWN_FILES: readonly string[] = ["PIN", NOTICE_NAME];

/** Where an upstream file's port lives, or `undefined` for a path outside every ported root. */
export function portedPathFor(upstreamPath: string): string | undefined {
  const root = PORTED_ROOTS.find((candidate) => upstreamPath.startsWith(candidate.upstream));
  return root && `${root.crew}${upstreamPath.slice(root.upstream.length)}`;
}

/** Where an upstream file's verbatim copy lives. */
export function upstreamCopyPath(upstreamPath: string): string {
  return `${UPSTREAM_ROOT}/${upstreamPath}`;
}
