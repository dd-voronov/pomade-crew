// The tags of a card's html body, with where each one stands in the text, so one attribute can be rewritten
// and every other byte kept. It follows the html tokenizer's rules for tags, comments and the elements
// whose content is text; it builds no tree and never refuses.

/** An attribute of a start tag: its value decoded, and the range of the whole attribute in the text. */
export type HtmlAttribute = { name: string; value: string; start: number; end: number };
export type HtmlTag = {
  /** Lower case. */
  name: string;
  closes: boolean;
  start: number;
  end: number;
  /** The first of each name, as a browser takes it. */
  attributes: ReadonlyMap<string, HtmlAttribute>;
};

/** Elements whose content is text up to their own end tag, whatever it looks like. */
const TEXT_ELEMENTS: ReadonlySet<string> = new Set(["script", "style", "textarea", "title", "xmp", "iframe", "noembed", "noframes"]);

const ENTITIES: Readonly<Record<string, string>> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0" };

/** The text with its character references read: the numbered ones, and the named ones html itself needs. */
export function decodeEntities(text: string): string {
  return text.replace(/&(?:#(\d+)|#x([\da-f]+)|([a-z]+));/gi, (whole, decimal?: string, hex?: string, name?: string) => {
    if (name !== undefined) return ENTITIES[name.toLowerCase()] ?? whole;
    const code = decimal !== undefined ? Number(decimal) : Number.parseInt(hex ?? "", 16);
    return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
}

export const escapeAttribute = (value: string): string =>
  value.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

/** The tag at `start`, where a `<` and a letter or a `</` and a letter stand; undefined when the text ends in it. */
function tagAt(html: string, start: number): HtmlTag | undefined {
  const opening = /<(\/?)([a-z][^\s/>]*)/iy;
  opening.lastIndex = start;
  const [, slash = "", name = ""] = opening.exec(html) ?? [];
  const attributes = new Map<string, HtmlAttribute>();
  let at = opening.lastIndex;
  for (;;) {
    const gap = /[\s/]*/y;
    gap.lastIndex = at;
    gap.exec(html);
    at = gap.lastIndex;
    if (at >= html.length) return undefined;
    if (html[at] === ">") return { name: name.toLowerCase(), closes: slash !== "", start, end: at + 1, attributes };
    const attribute = /([^\s/>][^\s/>=]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]*)))?/y;
    attribute.lastIndex = at;
    const [, key = "", double, single, bare] = attribute.exec(html) ?? [];
    const found = { name: key.toLowerCase(), value: decodeEntities(double ?? single ?? bare ?? ""), start: at, end: attribute.lastIndex };
    if (!attributes.has(found.name)) attributes.set(found.name, found);
    at = attribute.lastIndex;
  }
}

/** Every tag of the text, in order; what a comment or a text element holds is not one. */
export function htmlTags(html: string): HtmlTag[] {
  const tags: HtmlTag[] = [];
  const next = /<!--|<[!?]|<\/?[a-z]/gi;
  for (let match = next.exec(html); match; match = next.exec(html)) {
    const [opening] = match;
    if (opening === "<!--" || opening === "<!" || opening === "<?") {
      const close = opening === "<!--" ? "-->" : ">";
      const end = html.indexOf(close, match.index + 2);
      if (end < 0) break;
      next.lastIndex = end + close.length;
      continue;
    }
    const tag = tagAt(html, match.index);
    if (!tag) break;
    tags.push(tag);
    next.lastIndex = tag.end;
    if (!tag.closes && TEXT_ELEMENTS.has(tag.name)) {
      const end = new RegExp(`</${tag.name}(?=[\\s/>])`, "gi");
      end.lastIndex = tag.end;
      const closing = end.exec(html);
      if (closing) next.lastIndex = closing.index;
    }
  }
  return tags;
}

/** The text of a start tag with these attributes set, each in its place or added at the end. */
export function withAttributes(html: string, tag: HtmlTag, values: Readonly<Record<string, string>>): string {
  const written = (name: string, value: string): string => `${name}="${escapeAttribute(value)}"`;
  let text = "";
  let at = tag.start;
  const inPlace = [...tag.attributes.values()].filter(({ name }) => Object.hasOwn(values, name)).sort((a, b) => a.start - b.start);
  for (const { name, start, end } of inPlace) {
    text += html.slice(at, start) + written(name, values[name] ?? "");
    at = end;
  }
  const closing = /\s*\/?>$/.exec(html.slice(at, tag.end))?.[0] ?? ">";
  text += html.slice(at, tag.end - closing.length);
  for (const [name, value] of Object.entries(values)) if (!tag.attributes.has(name)) text += ` ${written(name, value)}`;
  return text + closing;
}
