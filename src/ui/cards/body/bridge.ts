// The one script that runs in a card's body: Crew's own, told apart from any other by its hash. It tells the
// page how tall the body is and what the user pressed; the page checks that a message comes from this frame
// and trusts nothing else in it.

/** From the frame to the page, as `{ crewCard: BodyMessage }`. */
export type BodyMessage =
  | { type: "size"; height: number }
  | { type: "link"; href: string }
  /** A picture was pressed: which of the body's pictures, in document order. */
  | { type: "picture"; index: number }
  /** A shortcut pressed while the body has the keyboard. */
  | { type: "key"; key: string; code: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean };

/** From the page to the frame, as `{ crewBody: BodyCommand }`: how much room the risk chart takes. */
export type BodyCommand = { insetHeight: number };

/**
 * The script. `data-crew-locked` on the root turns the body's controls off, and `data-crew-picks` holds the
 * saved answers to draw as chosen: `[{ name, values, written? }]`.
 */
export const BRIDGE_SCRIPT = `(() => {
  const root = document.documentElement;
  const send = (message) => parent.postMessage({ crewCard: message }, "*");
  const controls = "input, select, textarea, button";
  const fillPicks = () => {
    for (const { name, values, written } of JSON.parse(root.dataset.crewPicks || "[]")) {
      for (const field of document.getElementsByName(name)) {
        if (field.type === "radio" || field.type === "checkbox") field.checked = values.includes(field.value) || (!!written && field.hasAttribute("data-inf-write-in"));
        else if (values.length) field.value = values[0];
        if (written && field.checked && field.hasAttribute("data-inf-write-in")) {
          const words = document.createElement("span");
          words.className = "crew-written";
          words.textContent = written;
          field.closest("label")?.append(words);
        }
      }
    }
  };
  addEventListener("DOMContentLoaded", () => {
    fillPicks();
    if (root.hasAttribute("data-crew-locked")) for (const field of document.querySelectorAll(controls)) field.disabled = true;
    const size = () => send({ type: "size", height: Math.ceil(document.body.getBoundingClientRect().height) });
    new ResizeObserver(size).observe(document.body);
    size();
  });
  addEventListener("message", (event) => {
    const height = event.source === parent ? event.data?.crewBody?.insetHeight : undefined;
    const inset = document.querySelector("[data-crew-inset]");
    if (inset && typeof height === "number") inset.style.height = height + "px";
  });
  addEventListener("click", (event) => {
    const link = event.target.closest?.("a, area");
    if (link) {
      event.preventDefault();
      const href = link.getAttribute("href");
      if (href) send({ type: "link", href });
      return;
    }
    const picture = event.target.closest?.("img");
    if (picture && !picture.closest("button, summary, label")) send({ type: "picture", index: [...document.images].indexOf(picture) });
  });
  addEventListener("auxclick", (event) => { if (event.target.closest?.("a, area")) event.preventDefault(); });
  addEventListener("keydown", ({ key, code, metaKey, ctrlKey, altKey, shiftKey, defaultPrevented }) => {
    if ((metaKey || ctrlKey) && !defaultPrevented) send({ type: "key", key, code, metaKey, ctrlKey, altKey, shiftKey });
  });
})();`;

/** `BRIDGE_SCRIPT`'s SHA-256; the unit test prints the new one after a change. */
export const BRIDGE_HASH = "sha256-5zj9FOiqEUULdBELflE/oiPaUfccSndkbN2+RBqk/wo=";
