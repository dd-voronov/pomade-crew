/** The path a filing dedupes on: slashes normalized, a leading ./ dropped. */
export function normalizeTestPath(raw: string): string | undefined {
  const path = raw.trim().replace(/\\/g, "/").replace(/^\.\//, "");
  if (!path || path.length > 256 || /[\n\r]/.test(path)) return undefined;
  return path;
}


// The words this file writes inline in its mechanism, as data: each one the upstream expression
// as it is, a function of what it reads (docs/ARCHITECTURE.md, "Lifted words").
export const PORTED_WORDS = {
  // upstream line 134
  testPathNeeded: () =>
      "test_path is required when the follow-up is a test failure.",
};
