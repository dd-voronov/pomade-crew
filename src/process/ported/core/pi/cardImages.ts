/**
 * Pictures by reference (card pictures, phase 2 of the locked plan; captain's
 * rounds 1-4 on `fm3000-card-images-proposal-s1`). A picture is markup: an
 * `<img src="<working-copy path>" alt="<what it proves>">` wherever it belongs
 * in the body, and several inside `<figure class="inf-pictures">` are one
 * group. The host walks the body with the parser the card lint uses, verifies
 * every picture that names a working-copy path, copies the verified bytes
 * under the task, and rewrites ONLY that tag's `src` (to the frame scheme's
 * `images` host), `width` and `height` (from the file's own header) - every
 * other byte of the body stays verbatim. One failure refuses the card.
 *
 * A picture named by a URL - a `data:` picture the body carries itself, or
 * any other scheme - is not a working-copy path and is left exactly as
 * written: the body renders verbatim and the frame is the boundary (captain
 * decision 2026-09-15, direction C), which loads `data:` and the host's own
 * copies and nothing else.
 *
 * A demo recording (docs/card-authoring.md "Demo recordings") is markup too:
 * `<figure data-inf-demo="<path to an MP4 or a GIF>">` holding exactly one `<img>`, its
 * poster - a frame of the recording - and usually a `<figcaption>`. The host
 * verifies the recording and its poster as one attachment: the poster as any
 * picture, the recording's boxes (`readDemoVideo`), the poster's shape
 * against the recording's, and frames decoded from its start, middle and end
 * by the host's isolated probe (`MediaProbe`). A recording that is a GIF -
 * the single-play fallback when no MP4 could be made - is read instead by
 * `readDemoGif`, whose walk decodes every frame and refuses a loop
 * instruction, and goes through no probe. It copies the recording beside
 * the pictures and rewrites only that figure's `data-inf-demo` (to the frame
 * scheme's `media` host), `data-inf-demo-duration` (from the file) and
 * `data-inf-demo-sound` (`true` when the MP4 keeps a sound track; an
 * author's own mark on a silent one becomes `false`). A recording is never named by a
 * URL: one that is refuses the card.
 *
 * A sound clip (docs/card-authoring.md "Sound clips") is markup too:
 * `<figure data-inf-sound="<path to an M4A, MP3 or WAV>">`, usually with a
 * `<figcaption>`. The host reads the clip by its own bytes (`readSoundClip`)
 * and decodes it at its start, middle and end in the same isolated probe,
 * with its sound off, copies it beside the demo recordings and rewrites only
 * that figure's `data-inf-sound` (to the frame scheme's `media` host) and
 * `data-inf-sound-duration` (from the file). The body never loads it: the
 * card's own chrome plays it on the captain's press. A clip has no length
 * limit, only a size limit, and is never named by a URL.
 *
 * A project's font (docs/card-authoring.md "Fonts by reference") is markup
 * too: a `url()` naming a font file inside an `@font-face` rule of a
 * `<style>` element (`./fontFaces`). The host checks the file's own
 * structure (`readFont`), loads all of a card's fonts in its own font
 * engine (`TypefaceProbe`), copies each beside the pictures under a name its
 * own bytes give it, and rewrites only that `url()` (to the frame scheme's
 * `typefaces` host). A font named by a URL is left as written, as a
 * picture is: the frame loads none.
 *
 * A card's data file (docs/card-authoring.md "Data by reference") is markup
 * too: a `<script type="application/json" src="<path>">` names a JSON file,
 * such as the map part's data. The host checks it is UTF-8 JSON within
 * `MAX_DATA_FILE_BYTES`, copies it beside the pictures under a name its own
 * bytes give it, and rewrites only that `src` (to `cardDataUrl`). No host of
 * the frame scheme serves it and a frame loads nothing by it: the body's own
 * script asks the bridge for the text (`inf.data`). One named by a URL is
 * left as written.
 */

export const MAX_PICTURE_BYTES = 8 * 1024 * 1024;
/** The only cap on a card's pictures and recordings: their total size. There is no count cap. */
export const MAX_CARD_PICTURE_BYTES = 64 * 1024 * 1024;
const SOUND_REFUSED = "Card sound refused";
const DATA_REFUSED = "Card data refused";

// The words this file writes inline in its mechanism, as data: each one the upstream expression
// as it is, a function of what it reads (docs/ARCHITECTURE.md, "Lifted words").
export const PORTED_WORDS = {
  // upstream line 425
  fileNotFound: ({ what, src }: { what: string; src: string }) =>
    `${what}: file not found: ${src}`,
  // upstream line 447
  needsAltText: ({ src }: { src: string }) =>
    `Card picture refused: ${src} needs alt text saying what it proves.`,
  // upstream line 449
  pictureRefused: () =>
  "Card picture refused",
  // upstream line 453
  tooLarge: ({ src }: { src: string }) =>
      `Card picture refused: ${src} must be a regular file no larger than ${MAX_PICTURE_BYTES / 1024 / 1024}MB.`,
  // upstream line 464
  notAPicture: ({ src }: { src: string }) =>
  `Card picture refused: ${src} is not a structurally valid PNG, JPEG or WebP.`,
  // upstream line 500
  demoRefused: () =>
  "Card demo refused",
  // upstream line 535
  noDemos: ({ what }: { what: string }) =>
      `${what}: this app cannot play a recording here to check it, so show still pictures instead.`,
  // upstream line 586
  noSounds: () =>
      `${SOUND_REFUSED}: this app cannot play a sound clip here to check it, so describe it in words instead.`,
  // upstream line 938
  noFolder: () =>
          "Card picture refused: there is no working copy here to name a picture from; draw the figure in the body instead.",
  // upstream line 952
  noDataFiles: () =>
            `${DATA_REFUSED}: this task cannot keep data files.`,
  // upstream line 964
  tooMuch: () =>
      `Card picture refused: a card's pictures, recordings, sound clips, fonts and data files may total at most ${MAX_CARD_PICTURE_BYTES / 1024 / 1024}MB; show fewer or smaller ones.`,
};
