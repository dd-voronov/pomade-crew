// Crew's own part of comment mode in a card's body: a press that moves over words selects them. The kit's page script
// covers the body in that mode and draws an area for such a press, so this one hears the pointer first.

/** The highlight of the words that are being selected; they become the page's selection, which the kit reports, at the release. */
export const SELECTING_HIGHLIGHT = "crew-selecting";

/** Runs before the kit's script, whose listeners are on the same window. */
export const SELECT_WORDS_SCRIPT = `(() => {
  // As far as the kit's script takes a press for a click.
  const CLICK_MOVES = 6;
  let from;
  let words;
  // While the mode is on, the kit's cover is what the pointer hits.
  const coverOf = ({ target }) => target instanceof Element && target.localName === "pomade-comments" ? target : undefined;
  const caretAt = (cover, { x, y }) => {
    const before = [cover.style.getPropertyValue("pointer-events"), cover.style.getPropertyPriority("pointer-events")];
    cover.style.setProperty("pointer-events", "none", "important");
    const caret = document.caretRangeFromPoint(x, y);
    cover.style.setProperty("pointer-events", ...before);
    return caret;
  };
  const drop = () => {
    from = words = undefined;
    CSS.highlights.delete("${SELECTING_HIGHLIGHT}");
  };
  addEventListener("pointerdown", (event) => {
    drop();
    if (event.isTrusted && event.isPrimary && event.button === 0 && !event.ctrlKey && coverOf(event)) from = { x: event.clientX, y: event.clientY };
  }, true);
  addEventListener("pointermove", (event) => {
    if (!from || !(event.buttons & 1)) return drop();
    const cover = coverOf(event);
    const to = { x: event.clientX, y: event.clientY };
    if (!cover || (!words && Math.hypot(to.x - from.x, to.y - from.y) <= CLICK_MOVES)) return;
    event.stopImmediatePropagation();
    const [start, end] = [caretAt(cover, from), caretAt(cover, to)];
    if (!start || !end) return;
    const isBack = start.compareBoundaryPoints(Range.START_TO_START, end) > 0;
    const [first, last] = isBack ? [end, start] : [start, end];
    words = document.createRange();
    words.setStart(first.startContainer, first.startOffset);
    words.setEnd(last.startContainer, last.startOffset);
    CSS.highlights.set("${SELECTING_HIGHLIGHT}", new Highlight(words));
  }, true);
  addEventListener("pointerup", () => {
    const selected = words;
    drop();
    if (!selected || selected.toString().trim() === "") return;
    // After the browser has done what it does at a release, which is to select nothing.
    setTimeout(() => {
      const selection = getSelection();
      selection?.removeAllRanges();
      selection?.addRange(selected);
    });
  }, true);
  addEventListener("pointercancel", drop, true);
})();`;
