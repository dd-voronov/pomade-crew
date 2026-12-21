// The document of a card's body: Crew's style sheet and bridge around the agent's own markup, for the
// `srcdoc` of a frame with the sandbox and policy of `containment.ts`.

import type { CardAnswered } from "pomade-kit/cards";

import { BRIDGE_HASH, BRIDGE_SCRIPT } from "./bridge";
import { bodyPolicy } from "./containment";
import { bodyMarkup, escapeHtml } from "./html";
import { BODY_STYLE } from "./style";

/** The card's kept pictures: the file's name in the card's folder → its bytes as a `data:` address. */
export type CardPictures = Readonly<Record<string, string>>;

export type BodyParts = {
  body: string;
  /** The after-merge strip, before or after the author's markup. */
  strip: { lead: string; trail: string };
  /** The room the risk chart takes from the body's first lines. */
  inset?: { width: number; height: number } | undefined;
  /** The body's controls take no input. */
  locked: boolean;
  /** The answers of an answered card, drawn as chosen; undefined while the card is open. */
  picks?: CardAnswered["answers"];
  pictures?: CardPictures | undefined;
  theme?: string;
};

/** Each `<img>` whose `src` names a kept picture gets its bytes; the frame can load no file by itself. */
export function withPictures(markup: string, pictures: CardPictures): string {
  return markup.replace(/(<img\b[^>]*?\ssrc\s*=\s*)(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi, (whole, before: string, double?: string, single?: string, bare?: string) => {
    const address = pictures[(double ?? single ?? bare ?? "").replace(/^\.\//, "")];
    return address === undefined ? whole : `${before}"${escapeHtml(address)}"`;
  });
}

export function bodyDocument({ body, strip, inset, locked, picks, pictures, theme }: BodyParts): string {
  const root = [
    'lang="en"',
    ...(theme ? [`data-theme="${escapeHtml(theme)}"`] : []),
    ...(locked ? ["data-crew-locked"] : []),
    ...(picks ? [`data-crew-picks="${escapeHtml(JSON.stringify(picks))}"`] : []),
  ].join(" ");
  const room = inset ? `<div data-crew-inset aria-hidden="true" style="width:${inset.width}px;height:${inset.height}px"></div>` : "";
  return `<!doctype html><html ${root}><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${bodyPolicy(BRIDGE_HASH)}"><style>${BODY_STYLE}</style><script>${BRIDGE_SCRIPT}</script></head><body>${room}${strip.lead}${withPictures(bodyMarkup(body), pictures ?? {})}${strip.trail}</body></html>`;
}
