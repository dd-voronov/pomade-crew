
/**
 * The files `generate_image` reads and writes on the crewmate's own computer
 * (docs/image-generation.md): a reference picture is read, and the made
 * picture written, only inside the crewmate's working copy or task folder,
 * and the picture never replaces a file.
 */

/** The most reference pictures one call sends. */
export const MAX_REFERENCES = 5;
