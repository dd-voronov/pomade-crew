/** Where a task's branch starts when the first mate wrote no name: the built-in naming runbook's words. */
export const TITLE_BRANCH_PREFIX = "crew/";

/** A title slug's longest length, in characters, cut at a hyphen (the captain's plan). */
const SLUG_MAX = 48;

/**
 * A title's words as a branch slug: Latin letters (accents dropped) and
 * digits, lowercased, joined by hyphens, cut at a hyphen to `SLUG_MAX`
 * characters. An apostrophe joins its word ("runbook's" is "runbooks").
 * Empty when the text has neither.
 */
export function branchSlug(text: string): string {
  const words =
    text
      .normalize("NFKD")
      .replace(/\p{M}+|['’]/gu, "")
      .toLowerCase()
      .match(/[a-z0-9]+/g) ?? [];
  let slug = "";
  for (const word of words) {
    const longer = slug ? `${slug}-${word}` : word;
    if (longer.length > SLUG_MAX) return slug || word.slice(0, SLUG_MAX);
    slug = longer;
  }
  return slug;
}

/** The stem of an unnamed task, from its title or, without slug characters, its key. */
export function taskBranchStem(task: { id: string; key: string; title: string }): string {
  return `${TITLE_BRANCH_PREFIX}${branchSlug(task.title) || branchSlug(task.key) || task.id}`;
}
