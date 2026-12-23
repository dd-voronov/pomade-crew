// Holds the engine's npm packages to Infinitary's pnpm lockfile: the versions it names, read without a YAML parser
// (the file is written by pnpm, two spaces a level), and the check that an npm lockfile installs no other.

/** `name@version(peers)` → its name and version. */
function named(key) {
  const bare = key.replace(/^'|'$/g, "").replace(/\(.*$/, "");
  const at = bare.lastIndexOf("@");
  return { name: bare.slice(0, at), version: bare.slice(at + 1) };
}

function section(lines, title) {
  const from = lines.indexOf(`${title}:`) + 1;
  const to = lines.findIndex((line, index) => index >= from && /^\S/.test(line));
  return lines.slice(from, to < 0 ? undefined : to);
}

/**
 * What Infinitary's lockfile says: `direct` the version of each package the project names itself, `versions` every
 * version of each package, `needs` for each `name@version` the version of each package it was given.
 */
export function readPnpmLock(text) {
  const lines = text.split("\n");
  const direct = new Map();
  let name;
  for (const line of section(lines, "importers")) {
    // The first importer is the project itself.
    if (/^ {2}\S/.test(line) && !/^ {2}'?\.'?:/.test(line)) break;
    const entry = /^ {6}(\S+):$/.exec(line);
    if (entry) name = entry[1].replace(/^'|'$/g, "");
    const version = /^ {8}version: (\S+)$/.exec(line);
    if (version) direct.set(name, version[1].replace(/^'|'$/g, "").replace(/\(.*$/, ""));
  }
  const versions = new Map();
  const needs = new Map();
  let into;
  let listing = false;
  for (const line of section(lines, "snapshots")) {
    const key = /^ {2}(\S.*?):(?: \{\})?$/.exec(line);
    if (key) {
      const each = named(key[1]);
      versions.set(each.name, (versions.get(each.name) ?? new Set()).add(each.version));
      into = needs.get(`${each.name}@${each.version}`) ?? new Map();
      needs.set(`${each.name}@${each.version}`, into);
      continue;
    }
    if (/^ {4}\S/.test(line)) listing = /^ {4}(dependencies|optionalDependencies):$/.test(line);
    const need = /^ {6}(\S+): (\S+)$/.exec(line);
    if (need && listing) into.set(need[1].replace(/^'|'$/g, ""), need[2].replace(/^'|'$/g, "").replace(/\(.*$/, ""));
  }
  return { direct, versions, needs };
}

/** Whether a need is an alias (`string-width-cjs: string-width@4.2.3`), which names its version itself. */
const isAlias = (version) => /^[@a-z].*@/i.test(version);

/** npm's `overrides` that give every package below `names` the version Infinitary has it in. */
export function overridesFor(names, { direct, versions, needs }) {
  const alone = (name) => versions.get(name)?.size === 1;
  /** The rules for what `key` needs in one of several versions, each with the rules for its own needs in it. */
  const below = (key, inside) =>
    Object.fromEntries(
      [...(needs.get(key) ?? [])]
        .filter(([name, version]) => !isAlias(version) && !alone(name))
        .map(([name, version]) => {
          const next = `${name}@${version}`;
          return [name, inside.includes(next) ? version : { ".": version, ...below(next, [...inside, next]) }];
        }),
    );
  const overrides = {};
  const seen = new Set();
  const visit = (key) => {
    if (seen.has(key)) return;
    seen.add(key);
    const at = key.lastIndexOf("@");
    const [name, version] = [key.slice(0, at), key.slice(at + 1)];
    // npm applies one rule to a package, so its own version (`.`) and those below it stand in one.
    const rule = { ...(alone(name) && !names.includes(name) ? { ".": version } : {}), ...below(key, [key]) };
    if (Object.keys(rule).length > 0) overrides[alone(name) ? name : key] = rule;
    for (const [need, given] of needs.get(key) ?? []) visit(isAlias(given) ? given : `${need}@${given}`);
  };
  for (const name of names) visit(`${name}@${direct.get(name)}`);
  return Object.fromEntries(Object.entries(overrides).sort(([a], [b]) => (a < b ? -1 : 1)));
}

/** Where an npm lockfile gives a package another version of something than Infinitary's lockfile does. */
export function strangers({ packages }, { direct, needs }) {
  /** What `name` is for the package at `path`, found as Node looks for it. */
  const found = (path, name) => {
    for (let from = path; ; from = from.slice(0, Math.max(0, from.lastIndexOf("node_modules/") - 1))) {
      const there = packages[`${from ? `${from}/` : ""}node_modules/${name}`];
      if (there || from === "") return there;
    }
  };
  const other = [];
  for (const [path, { name, version, dependencies, devDependencies, optionalDependencies, peerDependencies }] of Object.entries(packages)) {
    const own = path === "" ? undefined : `${name ?? path.slice(path.lastIndexOf("node_modules/") + 13)}@${version}`;
    const given = own === undefined ? direct : needs.get(own);
    if (given === undefined) {
      other.push(`${own} is not in it`);
      continue;
    }
    for (const need of Object.keys({ ...dependencies, ...devDependencies, ...optionalDependencies, ...peerDependencies })) {
      const there = found(path, need);
      const wanted = given.get(need)?.replace(/^.*(?!^)@/, "");
      if (there && wanted && there.version !== wanted) other.push(`${own ?? "the engine"} gets ${need}@${there.version}, not ${wanted}`);
    }
  }
  return other;
}
