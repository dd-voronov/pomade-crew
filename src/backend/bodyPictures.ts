// The pictures a card's body names by path, as Infinitary keeps them: each `<img src="<path>" alt="…">` is
// checked and read, and that tag's `src`, `width` and `height` are rewritten to the copy Crew keeps in the
// card's folder. Every other byte of the body stays. Nothing is written here: the copies come back as bytes,
// for the card that passes its own checks. The refusals are Infinitary's words, ported.

import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { isAbsolute, parse, resolve } from "node:path";

import type { CardPicture, SavedCard } from "pomade-kit/cards";

import type { CardPictureFile } from "../cards/api.ts";
import { MAX_CARD_PICTURE_BYTES, MAX_PICTURE_BYTES, PORTED_WORDS as REFUSALS } from "../process/ported/core/pi/cardImages.ts";
import { readPicture } from "../process/ported/core/pictureFormat.ts";
import { type HtmlTag, htmlTags, withAttributes } from "../cards/htmlTags.ts";

/**
 * A kept picture's address in a body: `crew-picture:<32 hex of its bytes>/<its file's name>.<png|jpg|webp>`. It names a
 * file of the card's folder, in a folder of its own, so that Pomade's window shows it by the name its agent gave it. A
 * card may also name one with no folder, `crew-picture:<32 hex>.<png|jpg|webp>`. With a scheme it is no path, so an agent that revises its card from the body it
 * reads back names the same copy again.
 */
const KEPT_SCHEME = "crew-picture:";
const KEPT_SRC = new RegExp(`^${KEPT_SCHEME}([0-9a-f]{32}(?:/[\\p{L}\\p{N}_-][\\p{L}\\p{N}._-]*)?\\.(?:png|jpg|webp))$`, "u");
/** The most of a file's name that is kept. */
const NAME_MAX = 60;

/** A picture file's own name as its copy has it, without its ending: letters, digits, dots and dashes. */
function readableName(src: string): string {
  const { name } = parse(src);
  return [...name.normalize("NFC").replace(/[^\p{L}\p{N}._-]+/gu, "-").replace(/^[.-]+/, "")].slice(0, NAME_MAX).join("") || "picture";
}

/** The file name a kept picture's `src` names; undefined for any other `src`. */
export const keptName = (src: string): string | undefined => KEPT_SRC.exec(src)?.[1];

export type KeptCopy = { name: string; bytes: Buffer };
export type PicturedBody = { ok: true; body: string; pictures: CardPicture[]; copies: KeptCopy[] } | { ok: false; refusal: string };

export type PictureSource = {
  /** The folder a relative path starts from: where the agent made the call. */
  folder: string | undefined;
  /** The bytes of a picture the card being revised keeps already, by its file name. */
  kept: (name: string) => Buffer | undefined;
};

/** Whether a `src` is an address and not a path. One letter and a colon is no scheme, as upstream has it. */
const isUrl = (src: string): boolean => /^[a-z][a-z0-9+.-]+:/i.test(src) || src.startsWith("//");

const valueOf = (tag: HtmlTag, name: string): string => tag.attributes.get(name)?.value.trim() ?? "";

/** The recordings, sound clips and data files of a body: Crew keeps no copies of them, so each would be a hole. */
function otherFileRefusal(tags: readonly HtmlTag[]): string | undefined {
  const opened = tags.filter(({ closes }) => !closes);
  if (opened.some(({ attributes }) => attributes.has("data-inf-demo"))) return REFUSALS.noDemos({ what: REFUSALS.demoRefused() });
  if (opened.some(({ attributes }) => attributes.has("data-inf-sound"))) return REFUSALS.noSounds();
  const data = opened.some((tag) => {
    const src = valueOf(tag, "src");
    return tag.name === "script" && valueOf(tag, "type").toLowerCase() === "application/json" && src !== "" && !isUrl(src);
  });
  return data ? REFUSALS.noDataFiles() : undefined;
}

/** The bytes a `src` names, or why it names none. The file is looked at before it is opened: a pipe would never end. */
function bytesOf(src: string, { folder, kept }: PictureSource): Buffer | string {
  const notFound = REFUSALS.fileNotFound({ what: REFUSALS.pictureRefused(), src });
  const name = keptName(src);
  if (name !== undefined) return kept(name) ?? notFound;
  if (folder === undefined && !isAbsolute(src)) return REFUSALS.noFolder();
  const file = resolve(folder ?? "/", src);
  try {
    const info = statSync(file);
    return info.isFile() && info.size <= MAX_PICTURE_BYTES ? readFileSync(file) : REFUSALS.tooLarge({ src });
  } catch {
    return notFound;
  }
}

export function pictureBody(body: string, source: PictureSource): PicturedBody {
  const tags = htmlTags(body);
  const other = otherFileRefusal(tags);
  if (other) return { ok: false, refusal: other };

  const read = new Map<string, { name: string; id: string; sha256: string; width: number; height: number }>();
  const copies = new Map<string, KeptCopy>();
  const pictures: CardPicture[] = [];
  // Pictures in one `<figure class="inf-pictures">` are a group; a lone one is a group of its own.
  const groups = new Map<HtmlTag, number>();
  const figures: { tag: HtmlTag; group: boolean }[] = [];
  let total = 0;
  let text = "";
  let at = 0;
  for (const tag of tags) {
    if (tag.name === "figure") {
      if (tag.closes) figures.pop();
      else figures.push({ tag, group: valueOf(tag, "class").split(/\s+/).includes("inf-pictures") });
    }
    const src = valueOf(tag, "src");
    if (tag.name !== "img" || tag.closes || src === "" || (isUrl(src) && keptName(src) === undefined)) continue;
    const alt = valueOf(tag, "alt");
    if (alt === "") return { ok: false, refusal: REFUSALS.needsAltText({ src }) };
    let picture = read.get(src);
    if (!picture) {
      const bytes = bytesOf(src, source);
      if (typeof bytes === "string") return { ok: false, refusal: bytes };
      const format = readPicture(bytes);
      if (!format) return { ok: false, refusal: REFUSALS.notAPicture({ src }) };
      const sha256 = createHash("sha256").update(bytes).digest("hex");
      const id = sha256.slice(0, 32);
      const name = keptName(src) ?? `${id}/${readableName(src)}.${format.format.extension}`;
      if (!copies.has(name)) total += bytes.length;
      if (total > MAX_CARD_PICTURE_BYTES) return { ok: false, refusal: REFUSALS.tooMuch() };
      copies.set(name, { name, bytes });
      picture = { name, id, sha256, ...format.size };
      read.set(src, picture);
    }
    const { name, id, sha256, width, height } = picture;
    const figure = figures.at(-1);
    const groupOf = figure?.group ? figure.tag : tag;
    const group = groups.get(groupOf) ?? groups.size;
    groups.set(groupOf, group);
    pictures.push({ id, sha256, alt, width, height, group });
    text += body.slice(at, tag.start) + withAttributes(body, tag, { src: `${KEPT_SCHEME}${name}`, width: String(width), height: String(height) });
    at = tag.end;
  }
  return { ok: true, body: text + body.slice(at), pictures, copies: [...copies.values()] };
}

/** A card's kept pictures in the body's order, each with the file it is; `pathOf` gives a file name's path. */
export function picturesOf({ card }: SavedCard, pathOf: (name: string) => string): CardPictureFile[] {
  return htmlTags(card.body).flatMap((tag) => {
    const src = valueOf(tag, "src");
    const name = tag.name === "img" && !tag.closes ? keptName(src) : undefined;
    const kept = name === undefined ? undefined : card.pictures?.find(({ id }) => name.startsWith(id));
    return name !== undefined && kept ? [{ src, path: pathOf(name), alt: valueOf(tag, "alt"), width: kept.width, height: kept.height }] : [];
  });
}
