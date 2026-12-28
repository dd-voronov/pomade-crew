// A change of a group's document as a card of its Group Leader shows it: Infinitary's figures of a wording in force and a
// proposed one (`CARD_AUTHORING`). Crew puts in the document what the card showed, so what the Owner said yes to is what
// is written, and the Group Leader writes nothing.

/** The action whose press is the Owner's yes. */
export const GROUP_DOCUMENT_BUTTON = "change-group-document";

/** With no `before` the passage is new and goes to the end; an empty `after` takes the passage away. */
export type WordingChange = { before?: string; after: string };

const FIGURE = /<figure\b[^>]*\bdata-inf-wording\b[^>]*>([\s\S]*?)<\/figure>/gi;
const sideOf = (figure: string, side: "before" | "after"): string | undefined => new RegExp(`<blockquote\\b[^>]*\\bdata-inf-${side}\\b[^>]*>([\\s\\S]*?)</blockquote>`, "i").exec(figure)?.[1];

const NAMED: Readonly<Record<string, string>> = { lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", amp: "&" };
const plain = (html: string): string =>
  html.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (whole, decimal?: string, hex?: string, name?: string) => (decimal ? String.fromCodePoint(Number(decimal)) : hex ? String.fromCodePoint(Number.parseInt(hex, 16)) : (NAMED[name?.toLowerCase() ?? ""] ?? whole))).trim();

export type Changed = { ok: true; text: string } | { ok: false; why: string };

/** The document with the changes the card's body shows. */
export function withShownChanges(document: string, body: string): Changed {
  const no = (why: string): Changed => ({ ok: false, why });
  const changes: WordingChange[] = [];
  for (const [, figure = ""] of body.matchAll(FIGURE)) {
    const [before, after] = [sideOf(figure, "before"), sideOf(figure, "after")];
    if (after === undefined) return no("A figure has no <blockquote data-inf-after>.");
    if (/<[a-z!/]/i.test(`${before ?? ""}${after}`)) return no("The wording in a figure is not plain text: write no tags in it.");
    changes.push({ ...(before !== undefined ? { before: plain(before) } : {}), after: plain(after) });
  }
  if (changes.length === 0) return no("The card shows no change: it has no <figure data-inf-wording>.");
  let text = document;
  for (const { before, after } of changes) {
    if (before === undefined || before === "") {
      if (after === "") return no("A figure shows no wording at all.");
      text = `${text.trimEnd()}\n\n${after}\n`;
      continue;
    }
    const parts = text.split(before);
    if (parts.length !== 2) return no(`The wording in force "${before.slice(0, 80)}" is in the document ${parts.length === 1 ? "nowhere" : "more than once"}. Copy it exactly, with enough of it to be found once.`);
    text = parts.join(after);
  }
  return { ok: true, text };
}
