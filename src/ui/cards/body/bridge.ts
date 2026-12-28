// Crew's own script in a card's body, told apart from any other by its hash; an open card has the kit's beside it
// (`pageScript.ts`). It tells the
// page how tall the body is, what the user pressed and what they answered; the page checks that a message
// comes from this frame and trusts nothing else in it.

import type { CardAnswer } from "pomade-kit/cards";

import type { PageTheme } from "../../core/theme";

import type { QuestionCounts } from "../questionWords";
import findWords from "./findWords.js?raw";
import { OPTIONS_CHART_SCRIPT } from "./optionsChart";
import { QUESTIONS_SCRIPT } from "./questions";

/** The body's questions as they are answered now. */
export type BodyReading = {
  answers: CardAnswer[];
  /** How many questions the card needs answered have no answer yet. */
  unanswered: number;
  counts: QuestionCounts;
};

/** To which question: the one before or after the one the user is at, or the next with no pick; past the last comes the first. */
export type QuestionStep = "previous" | "next" | "unpicked";

/** From the frame to the page, as `{ crewCard: BodyMessage }`. */
export type BodyMessage =
  | { type: "size"; height: number }
  | { type: "link"; href: string }
  /** A file's name was pressed: its number in the card's list, whether with Cmd, and where the name ends in the frame. */
  | { type: "file"; link: number; meta: boolean; x: number; y: number }
  /** A kept picture was pressed: its `src` in the card's body. */
  | { type: "picture"; src: string }
  /** A kept picture was right-clicked, at this point of the frame. */
  | { type: "pictureMenu"; src: string; x: number; y: number }
  /** After each change, and with its `seq` when the page asked. */
  | ({ type: "answers"; seq?: number } & BodyReading)
  /** The part of the body the user has to see now. */
  | { type: "reveal"; top: number; height: number }
  /** In how many places the words are that the page looks for. */
  | { type: "found"; words: string; count: number }
  /** The user moved, scrolled, pressed or typed in the body; once a second at most. */
  | { type: "acted" }
  /** A shortcut, or Esc, pressed while the body has the keyboard. */
  | { type: "key"; key: string; code: string; metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean; repeat: boolean };

/** From the page to the frame, as `{ crewBody: BodyCommand }`. */
export type BodyCommand =
  /** How much room the risk chart takes. */
  | { type: "inset"; width: number; height: number }
  /** The page's theme is this one now. */
  | { type: "theme"; theme: PageTheme }
  /** Answers given before the body was drawn; the frame then says what it holds. */
  | { type: "fill"; answers: CardAnswer[] }
  | { type: "read"; seq: number }
  /** Go to the first question that still needs an answer. */
  | { type: "showUnanswered" }
  /** Go to another question, and mark it for a moment. */
  | { type: "step"; to: QuestionStep }
  /** Tell where the line on a plan's critique is. */
  | { type: "showCritique" }
  /** Mark each place where the words are, and tell how many there are; "" for none. */
  | { type: "find"; words: string }
  /** Mark place number `at` as the one the user is at, or none for -1, and with `moves` tell where it is. */
  | { type: "stand"; at: number; moves: boolean }
  /** Nothing is selected any more. */
  | { type: "deselect" };

/**
 * The script. `data-crew-locked` on the root turns the body's controls off, and `data-crew-picks` holds the
 * saved answers to draw as chosen. `data-crew-theme` holds the theme: its colours go onto the root's style one by one,
 * where a value that is more than a colour's sets nothing else.
 */
export const BRIDGE_SCRIPT = `(() => {
  const root = document.documentElement;
  const locked = root.hasAttribute("data-crew-locked");
  const send = (message) => parent.postMessage({ crewCard: message }, "*");
  /** Once the body has its new height. */
  const reveal = (part, air = 0) => requestAnimationFrame(() => requestAnimationFrame(() => {
    if (!part) return;
    const { top, height } = part.getBoundingClientRect();
    send({ type: "reveal", top: top - air, height: height + 2 * air });
  }));
  let worn = [];
  const wear = ({ base, tokens }) => {
    root.dataset.theme = base;
    for (const name of worn) if (!(name in tokens)) root.style.removeProperty(name);
    for (const [name, value] of Object.entries(tokens)) root.style.setProperty(name, value);
    worn = Object.keys(tokens);
  };
  if (root.dataset.crewTheme) wear(JSON.parse(root.dataset.crewTheme));
${QUESTIONS_SCRIPT}
${findWords.replace("export ", "")}
  let found = [];
  const stand = (at, moves) => {
    const here = found[at];
    CSS.highlights.set("crew-found", new Highlight(...found.filter((place) => place !== here)));
    CSS.highlights.set("crew-found-here", here ? new Highlight(here) : new Highlight());
    if (!here || !moves) return;
    const holder = here.startContainer.parentElement;
    for (let fold = holder.checkVisibility() ? null : holder.closest("details:not([open])"); fold; fold = fold.parentElement.closest("details:not([open])")) fold.open = true;
    reveal(here);
  };
${OPTIONS_CHART_SCRIPT}
  addEventListener("DOMContentLoaded", () => {
    drawCharts();
    startQuestions();
    if (locked) {
      fill(JSON.parse(root.dataset.crewPicks || "[]"));
      for (const control of document.querySelectorAll("input, select, textarea, button")) control.disabled = true;
    }
    for (const picture of document.querySelectorAll("img[data-crew-picture]")) if (!inControl(picture)) picture.tabIndex = 0;
    layCharts();
    const size = () => send({ type: "size", height: Math.ceil(document.body.getBoundingClientRect().height) });
    new ResizeObserver(size).observe(document.body);
    size();
  });
  addEventListener("message", (event) => {
    const command = event.source === parent ? event.data?.crewBody : undefined;
    if (command?.type === "inset") {
      const inset = document.querySelector("[data-crew-inset]");
      if (inset) {
        inset.style.width = command.width + "px";
        inset.style.height = command.height + "px";
      }
    } else if (command?.type === "theme") wear(command.theme);
    else if (command?.type === "fill") {
      fill(command.answers);
      report();
    } else if (command?.type === "read") report(command.seq);
    else if (command?.type === "showUnanswered") showUnanswered();
    else if (command?.type === "step") step(command.to);
    else if (command?.type === "showCritique") reveal(document.querySelector(".inf-plan-critique"));
    else if (command?.type === "find") {
      found = findWords(document.body, command.words);
      stand(-1, false);
      send({ type: "found", words: command.words, count: found.length });
    } else if (command?.type === "stand") stand(command.at, command.moves);
    else if (command?.type === "deselect") getSelection()?.removeAllRanges();
  });
  // From the kit's script: where the mark is that the page asked for.
  addEventListener("crew-reveal", ({ detail }) => {
    if (detail) send({ type: "reveal", top: detail.top, height: detail.bottom - detail.top });
  });
  const inControl = (picture) => picture.closest("a, button, summary, label") !== null;
  const pictureOf = ({ target }) => {
    const picture = target.closest?.("img[data-crew-picture]");
    return picture && !inControl(picture) ? picture.dataset.crewPicture : undefined;
  };
  let actedAt = -Infinity;
  for (const act of ["pointermove", "pointerdown", "wheel", "keydown"]) {
    addEventListener(act, ({ timeStamp }) => {
      if (timeStamp - actedAt < 1000) return;
      actedAt = timeStamp;
      send({ type: "acted" });
    }, { passive: true, capture: true });
  }
  // The click that ends the selecting of text presses nothing: no link, no option, no fold.
  const SELECTING = 4;
  let downAt;
  addEventListener("pointerdown", ({ clientX, clientY }) => { downAt = { x: clientX, y: clientY }; }, true);
  addEventListener("click", (event) => {
    if (event.detail === 0 || !downAt || Math.hypot(event.clientX - downAt.x, event.clientY - downAt.y) < SELECTING || getSelection()?.isCollapsed !== false) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
  addEventListener("click", (event) => {
    const link = event.target.closest?.("a, area");
    if (link) {
      event.preventDefault();
      if (link.dataset.crewFile !== undefined) {
        const { left, bottom } = link.getBoundingClientRect();
        send({ type: "file", link: Number(link.dataset.crewFile), meta: event.metaKey || event.ctrlKey, x: left, y: bottom });
        return;
      }
      if (link.dataset.crewNoFile !== undefined) return;
      const href = link.getAttribute("href") ?? link.getAttribute("xlink:href");
      if (href) send({ type: "link", href });
      return;
    }
    const src = pictureOf(event);
    if (src) send({ type: "picture", src });
  });
  addEventListener("contextmenu", (event) => {
    const src = pictureOf(event);
    if (!src) return;
    event.preventDefault();
    send({ type: "pictureMenu", src, x: event.clientX, y: event.clientY });
  });
  // A file that is dropped here by mistake does not take the card's place.
  for (const act of ["dragover", "drop"]) {
    addEventListener(act, (event) => {
      if (!event.dataTransfer?.types.includes("Files")) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "none";
    });
  }
  addEventListener("auxclick", (event) => { if (event.target.closest?.("a, area")) event.preventDefault(); });
  addEventListener("keydown", (event) => {
    const { key, code, metaKey, ctrlKey, altKey, shiftKey, repeat, defaultPrevented } = event;
    if (defaultPrevented) return;
    if (metaKey || ctrlKey || key === "Escape") send({ type: "key", key, code, metaKey, ctrlKey, altKey, shiftKey, repeat });
    else if (key === "Enter" || key === " ") {
      const src = pictureOf(event);
      if (!src) return;
      event.preventDefault();
      send({ type: "picture", src });
    }
  });
})();`;

/** `BRIDGE_SCRIPT`'s SHA-256; the unit test prints the new one after a change. */
export const BRIDGE_HASH = "sha256-r15rwStZIXbF7gpvk2NFbibuPkhXH/NqT112299Rk04=";
