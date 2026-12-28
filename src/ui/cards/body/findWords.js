/**
 * Every place under `root` where the words are, in reading order, whatever their case. They are found across what only
 * looks different within a line, such as code or a link, and any space between two words is one. Text in a fold that is
 * closed is found too.
 */
export function findWords(root, words) {
  const sought = words.toLowerCase().replace(/\s+/g, " ");
  if (sought.trim() === "") return [];
  let text = "";
  /** For each character of `text`: the node it is in, and where; undefined between two blocks. */
  const places = [];
  const add = (sign, place) => {
    text += sign;
    places.push(place);
  };
  const blockOf = (node) => {
    let element = node.parentElement;
    while (element !== root && getComputedStyle(element).display.startsWith("inline")) element = element.parentElement;
    return element;
  };
  const isRead = (element) => !element.closest("style, script, template, title, textarea, select, [aria-hidden='true']") && (element.checkVisibility() || element.closest("details:not([open])") !== null);
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let block;
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (node.nodeType === Node.ELEMENT_NODE) {
      if (node.tagName === "BR") add("\n");
      continue;
    }
    if (!isRead(node.parentElement)) continue;
    const its = blockOf(node);
    if (its !== block) add("\n");
    block = its;
    [...Array(node.length).keys()].forEach((at) => {
      const sign = node.data[at];
      const low = sign.toLowerCase();
      if (!/\s/.test(sign)) add(low.length === 1 ? low : sign, [node, at]);
      else if (!/\s$/.test(text)) add(" ", [node, at]);
    });
  }
  const found = [];
  for (let at = text.indexOf(sought); at >= 0; at = text.indexOf(sought, at + sought.length)) {
    const [first, last] = [places[at], places[at + sought.length - 1]];
    const range = document.createRange();
    range.setStart(...first);
    range.setEnd(last[0], last[1] + 1);
    found.push(range);
  }
  return found;
}
