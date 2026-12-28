// The document of a card's body: Crew's style sheet and bridge around the agent's own markup, for the
// `srcdoc` of a frame with the sandbox and policy of `containment.ts`.

import type { CardAnswered } from "pomade-kit/cards";

import type { CardFileLink } from "../../../cards/api";
import { withFileLinks } from "../../../cards/fileNames";
import type { PageTheme } from "../../core/theme";

import { BRIDGE_HASH, BRIDGE_SCRIPT } from "./bridge";
import { bodyPolicy } from "./containment";
import { bodyMarkup, escapeHtml } from "./html";
import { PAGE_SCRIPT, PAGE_SCRIPT_HASH } from "./pageScript";
import { withPlanWords } from "./planWords";
import { BODY_STYLE } from "./style";

/** The card's kept pictures: a picture's `src` in the body → its bytes as a `data:` address. */
export type CardPictures = Readonly<Record<string, string>>;

export type BodyParts = {
  body: string;
  /** The after-merge strip, before or after the author's markup. */
  strip: { lead: string; trail: string };
  /** The risk chart takes room from the body's first lines; how much is told to the frame (`BodyCommand`). */
  inset?: boolean | undefined;
  /** The body's controls take no input. */
  locked: boolean;
  /** The answers of an answered card, drawn as chosen; undefined while the card is open. */
  picks?: CardAnswered["answers"];
  pictures?: CardPictures | undefined;
  /** The names in the body and the strip that files were found for. */
  links?: readonly CardFileLink[] | undefined;
  theme?: PageTheme;
};

/** On each part of the body that is new since the Owner looked (`news.ts`): a bar stands beside it. */
const NEW_PART = " data-crew-new";

/**
 * Each `<img>` whose `src` names a kept picture gets its bytes, since the frame can load no file by itself, and
 * keeps the name it had, by which the bridge tells which picture was pressed.
 */
export function withPictures(markup: string, pictures: CardPictures): string {
  return markup.replace(/(<img\b[^>]*?\ssrc\s*=\s*)(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi, (whole, before: string, double?: string, single?: string, bare?: string) => {
    const src = double ?? single ?? bare ?? "";
    const address = pictures[src];
    return address === undefined ? whole : `${before}"${escapeHtml(address)}" data-crew-picture="${escapeHtml(src)}"`;
  });
}

export function bodyDocument({ body, strip, inset, locked, picks, pictures, links = [], theme }: BodyParts): string {
  const root = [
    'lang="en"',
    // The bridge puts the colours on, before the body is drawn.
    ...(theme ? [`data-theme="${theme.base}"`, `data-crew-theme="${escapeHtml(JSON.stringify(theme))}"`] : []),
    ...(locked ? ["data-crew-locked"] : []),
    ...(body.includes(NEW_PART) ? ["data-crew-bars"] : []),
    ...(picks ? [`data-crew-picks="${escapeHtml(JSON.stringify(picks))}"`] : []),
  ].join(" ");
  // Notes are for an open card. The kit's script hears the pointer and the keys before the bridge does.
  const scripts = [...(locked ? [] : [{ script: PAGE_SCRIPT, hash: PAGE_SCRIPT_HASH }]), { script: BRIDGE_SCRIPT, hash: BRIDGE_HASH }];
  const room = inset ? `<div data-crew-inset aria-hidden="true" style="width:0;height:0"></div>` : "";
  return `<!doctype html><html ${root}><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${bodyPolicy(...scripts.map(({ hash }) => hash))}"><style>${BODY_STYLE}</style>${scripts.map(({ script }) => `<script>${script}</script>`).join("")}</head><body>${room}${withFileLinks(strip.lead, links)}${withPictures(withFileLinks(withPlanWords(bodyMarkup(body)), links), pictures ?? {})}${withFileLinks(strip.trail, links)}</body></html>`;
}
