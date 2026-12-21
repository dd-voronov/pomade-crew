/** Text as HTML text or as a quoted attribute's value. */
export const escapeHtml = (text: string): string =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");

/**
 * A card's body as markup: one with no tag at all is plain text, and becomes paragraphs. A `<meta>` is left
 * out: it has nothing to say in a body, and one that sends the document elsewhere would leave it blank.
 */
export function bodyMarkup(body: string): string {
  if (/<[a-z][\s\S]*>/i.test(body)) return body.replace(/<meta\b[^>]*>/gi, "");
  return escapeHtml(body)
    .split(/\n{2,}/)
    .map((paragraph) => `<p>${paragraph.replaceAll("\n", "<br>")}</p>`)
    .join("");
}

/** Whether the author's own scripts or handlers are in the body: they never run, so its drawings may be off. */
export const hasScript = (body: string): boolean => /<script[\s>/]/i.test(body);

/** Whether the body may ask something: it has a control a user can answer with. */
export const hasControls = (body: string): boolean => /<(?:input|select|textarea)[\s>/]/i.test(body);
