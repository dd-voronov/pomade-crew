// Crew's exceptions to what Infinitary writes for its agents: `engine-exceptions/<topic>.json`, each one a text as
// Infinitary has it at the pin, Crew's in its place, and why. They go in before the word map and the patches. A text
// is found by its words, so it survives a newer Infinitary that moves it; one that changed there is named here with its reason.

import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** Every topic's exceptions. `files` are the paths at the pin that hold the text, each once, or `times` as often. */
export function readExceptions(folder) {
  if (!existsSync(folder)) return [];
  return readdirSync(folder)
    .filter((name) => name.endsWith(".json"))
    .sort()
    .flatMap((name) => JSON.parse(readFileSync(join(folder, name), "utf8")).map((each) => ({ ...each, topic: name })));
}

const short = (text) => JSON.stringify(text.length > 90 ? `${text.slice(0, 90)}…` : text);

/** Puts them into the tree at `dir`; throws with every one that does not fit. */
export function applyExceptions(dir, exceptions) {
  const wrong = [];
  for (const { topic, files, upstream, crew, reason, times = 1 } of exceptions) {
    const say = (what) => wrong.push(`${topic}: ${what}: ${short(upstream)} (${reason})`);
    if (!reason) say("no reason");
    for (const file of files) {
      const path = join(dir, file);
      const text = existsSync(path) ? readFileSync(path, "utf8") : undefined;
      const found = text === undefined || upstream === "" ? 0 : text.split(upstream).length - 1;
      if (found !== times) say(text === undefined ? `no file ${file}` : `${found} times in ${file}`);
      else writeFileSync(path, text.replaceAll(upstream, () => crew));
    }
  }
  if (wrong.length > 0) throw new Error(`exceptions that don't fit Infinitary at the pin:\n${wrong.join("\n")}`);
}
