// What a card's body may do: nothing but show. The body is HTML an agent wrote, drawn as it is, with no
// sanitizer; these constants are the boundary. The policy is Infinitary's (`src/shared/plugins/containment.ts`,
// MIT: LICENSE beside this file), narrower in two places: no typeface is loaded, and a picture comes only as
// a `data:` address, since Pomade serves an app no address for a file of the workspace.

/** Scripts, and nothing else: no origin, no popup, no form, no way out of the frame. */
export const FRAME_SANDBOX = "allow-scripts";

/** Each would break the containment; the test holds that none is given. */
export const FORBIDDEN_SANDBOX_TOKENS = [
  "allow-same-origin",
  "allow-popups",
  "allow-popups-to-escape-sandbox",
  "allow-top-navigation",
  "allow-top-navigation-by-user-activation",
  "allow-top-navigation-to-custom-protocols",
  "allow-modals",
  "allow-downloads",
  "allow-forms",
  "allow-presentation",
  "allow-pointer-lock",
  "allow-orientation-lock",
  "allow-storage-access-by-user-activation",
];

/** The one source a body's pictures load from: their own bytes, in the document. */
export const IMAGE_SOURCE = "data:";

/**
 * The body document's policy. Only the scripts with these hashes run, which are Crew's; every other way to the network
 * inherits `default-src 'none'`. A frame's own policy does not stop it from navigating itself, so Crew's page
 * allows its frames no address (`frame-src` in `index.html`).
 */
export const bodyPolicy = (...scripts: readonly string[]): string =>
  `default-src 'none'; style-src 'unsafe-inline'; img-src ${IMAGE_SOURCE}; script-src ${scripts.map((hash) => `'${hash}'`).join(" ")}`;
