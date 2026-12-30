// Writes built scripts in plain ASCII, each letter past it as `\uXXXX`. V8 keeps a loaded script's whole source in memory,
// and Node reads an ES module at one byte a letter only while all of it is ASCII: one dash in a comment makes the
// source of the engine, 21 million letters, take 42 MB in place of 21, in every process that loads it.

const PAST = /(\\*)([^\0-\x7f])/g;

/**
 * The escape means the same letter in a string, a template, a regular expression, a name and a comment. In a `String.raw`
 * it stays six letters, which mean that letter only to a `RegExp` made of it: no other raw text may have letters past ASCII.
 */
export const asciiOf = (code) =>
  // A letter after a backslash (`"\→"`) is that letter, so the backslash goes.
  code.replace(PAST, (_, slashes, letter) => `${slashes.length % 2 === 1 ? slashes.slice(1) : slashes}\\u${letter.charCodeAt(0).toString(16).padStart(4, "0")}`);

export const asciiScripts = () => ({
  name: "ascii-scripts",
  generateBundle: {
    // After every plugin that prints a chunk.
    order: "post",
    handler(_options, bundle) {
      for (const file of Object.values(bundle)) if (file.type === "chunk") file.code = asciiOf(file.code);
    },
  },
});
