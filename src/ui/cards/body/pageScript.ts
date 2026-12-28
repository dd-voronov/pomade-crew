// The kit's page script, in the body of an open card: in comment mode it reports what the user picks and selects, and it
// draws the marks of their comments. It is one of the two scripts the body's policy lets run, told apart by its hash as
// the bridge is. Crew's selecting of words goes before it, in the same script element.

import { pageCommentsScript } from "pomade-kit/page-comments";

import { SELECT_WORDS_SCRIPT } from "./selectWords";

/** What the kit's script has → what stands there in a card: the comments' marks in the app's accent with 2 px around the words, no name on a part that is pointed at, and what its place in a frame asks for. */
const IN_A_CARD: readonly (readonly [string, string])[] = [
  ["border: 2px solid rgb(${ORANGE}); border-radius: 3px; background: rgba(${ORANGE}, .1);", "border-radius: 3px; background: color-mix(in srgb, var(--accent) 14%, transparent); box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 14%, transparent); outline: 0 solid var(--accent); outline-offset: 2px;"],
  [".active { background: rgba(${ORANGE}, .25) }", ".active { outline-width: 2px }"],
  [".draft, .hover { border-color: rgb(${BLUE}); background: rgba(${BLUE}, .12) }", ".draft, .hover { outline-width: 2px; background: none; box-shadow: none } .hover { outline-width: 1px }"],
  [".name { position: absolute;", ".name { display: none;"],
  ["max-height: none; margin: 0; border: 0; padding: 0; overflow: hidden; overscroll-behavior: contain;\n    background: none; outline: none; cursor: crosshair;", "max-height: none; margin: 0; border: 0; padding: 0; overflow: hidden; overscroll-behavior: contain;\n    background: none; outline: none; cursor: pointer;"],
  ["background-color: rgba(217, 138, 31, 0.2)", "background-color: color-mix(in srgb, var(--accent) 24%, transparent)"],
  ["background-color: rgba(217, 138, 31, 0.42)", "background-color: color-mix(in srgb, var(--accent) 48%, transparent)"],
  ["background-color: rgba(79, 184, 216, 0.3)", "background-color: color-mix(in srgb, var(--accent) 30%, transparent)"],
  ["text-decoration: underline; text-decoration-color: rgb(217, 138, 31)", "text-decoration: none"],
  // Taking the focus again after the comment's box had it, the script would shut the page off as for a page that holds on
  // to it, and words of a page that is shut off can be neither found under the pointer nor selected.
  ["if (this.hadFocus && !overlay.isModal)", "if (false)"],
  // The frame is as tall as the body, so the card scrolls and not the frame: the bridge tells the card where the mark is.
  ["scroll(document.scrollingElement ?? document.documentElement, view());", 'dispatchEvent(new CustomEvent("crew-reveal", { detail: read() }));'],
];

/** The kit's script as a card has it. It throws when the kit's text is another, which the unit test meets first. */
export function inACard(script: string): string {
  return IN_A_CARD.reduce((made, [kits, cards]) => {
    if (made.split(kits).length !== 2) throw new Error(`The kit's page script does not have once: ${kits}`);
    return made.replace(kits, () => cards);
  }, script);
}

export const PAGE_SCRIPT = `${SELECT_WORDS_SCRIPT}\n${inACard(pageCommentsScript({ host: "parent" }))}`;

/** `PAGE_SCRIPT`'s SHA-256; the unit test prints the new one after a change here or in the kit. */
export const PAGE_SCRIPT_HASH = "sha256-/Atrgpuj1IJn6oWgAcMeCJU44sm/OsiB+s5gkrZJk4A=";
