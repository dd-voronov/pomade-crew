// The index entries of the refusals of a card's pictures: what an agent reads when a file its card's body
// names cannot be kept, rendered with made-up inputs.

import { PORTED_WORDS as PICTURES } from "../ported/core/pi/cardImages.ts";
import type { WordEntry } from "./types.ts";

const SRC = "shots/quiz-timer.png";

const refusal = (name: keyof typeof PICTURES, occasion: string, render: () => string): WordEntry => ({
  name: `PORTED_WORDS.${name}`,
  module: "core/pi/cardImages.ts",
  receiver: "crewmate",
  occasion,
  step: 2,
  render,
});

export const CARD_PICTURE_ENTRIES: readonly WordEntry[] = [
  refusal("pictureRefused", "How the refusal of a picture's file begins.", () => PICTURES.pictureRefused()),
  refusal("fileNotFound", "A card's body names a picture there is no file for.", () => PICTURES.fileNotFound({ what: PICTURES.pictureRefused(), src: SRC })),
  refusal("needsAltText", "A picture named by path has no alt text.", () => PICTURES.needsAltText({ src: SRC })),
  refusal("tooLarge", "A picture's file is no regular file, or too large.", () => PICTURES.tooLarge({ src: SRC })),
  refusal("notAPicture", "A picture's file is not a whole PNG, JPEG or WebP.", () => PICTURES.notAPicture({ src: SRC })),
  refusal("tooMuch", "A card's pictures are too large together.", () => PICTURES.tooMuch()),
  refusal("noFolder", "A body names a picture by a relative path, and the call names no folder it starts from.", () => PICTURES.noFolder()),
  refusal("demoRefused", "How the refusal of a demo recording begins.", () => PICTURES.demoRefused()),
  refusal("noDemos", "A card's body names a demo recording, which Crew does not play.", () => PICTURES.noDemos({ what: PICTURES.demoRefused() })),
  refusal("noSounds", "A card's body names a sound clip, which Crew does not play.", () => PICTURES.noSounds()),
  refusal("noDataFiles", "A card's body names a data file, which Crew does not keep.", () => PICTURES.noDataFiles()),
];
