// A runbook's `runbook.json` as Crew reads it, typed from Infinitary's `runbookManifestSchema`
// (`src/shared/runbooks.ts`) with the fields its card sections and reader offers declare. The reading
// is strict, as upstream's is: an unknown field, or a field of another kind, is refused with its path.

export const RUNBOOK_PLACES = ["project", "personal"] as const;
export type RunbookPlace = (typeof RUNBOOK_PLACES)[number];

/** The closed facts of a task that may select a crew section. A section with no selector always serves. */
export type RunbookMatch = {
  kind?: string[];
  place?: RunbookPlace[];
  delivery?: string[];
  care?: string[];
  backend?: string[];
  project?: string[];
  /** Whether the task is a side-effect task. */
  sideEffect?: boolean[];
  /** Whether the task is an unsafe data reader. */
  reader?: boolean[];
};

/** What a crew section asks every story to give: a section id, or ids any one of which answers it. */
export type CardSectionAsk = string | string[];

export type RunbookSection = {
  file: string;
  when?: RunbookMatch;
  asks?: CardSectionAsk[];
};

export const CARD_SECTION_PLACES = ["why", "what-changed", "before-after", "checked", "how-it-was-checked", "heading"] as const;
export type CardSectionPlace = (typeof CARD_SECTION_PLACES)[number];
export const CARD_SECTION_RECORDS = ["live-validation", "checked", "verification"] as const;
export type CardSectionRecord = (typeof CARD_SECTION_RECORDS)[number];

export type CardSectionDeclaration = {
  id: string;
  title: string;
  place: CardSectionPlace;
  order?: number;
  from?: CardSectionRecord;
  schema: string;
  card: string;
  pullRequest: string;
  partials?: Record<string, string>;
  foot?: { label: string; value: string; count: string; rest?: string };
};

export const RUNBOOK_WAKES = ["pull-request-comments", "heartbeat"] as const;
export type RunbookWake = (typeof RUNBOOK_WAKES)[number];
export const RUNBOOK_OFFERS = ["batched-pull-requests", "cleanup-look", "fseventsd-watch"] as const;
export type RunbookOffer = (typeof RUNBOOK_OFFERS)[number];

export type ReaderOfferChoice = {
  id: string;
  label: string;
  help: string;
  effect: string;
  stands?: true;
  picked?: true;
};

export type ReaderOfferDeclaration = {
  id: string;
  label: string;
  legend: string;
  always?: string;
  kind: string;
  internalStep?: true;
  result?: string;
  brief: string;
  choices: ReaderOfferChoice[];
};

export type RunbookManifest = {
  id: string;
  name: string;
  description: string;
  author?: string;
  version?: string;
  panels?: string[];
  firstmate?: string;
  firstmateWhen?: string;
  crew?: RunbookSection | RunbookSection[];
  skills?: string;
  parts?: string;
  projects?: string[];
  replaces?: string;
  naming?: { pattern: string; message: string; compose?: string; footer?: string };
  startsOff?: true;
  wakes?: RunbookWake[];
  offers?: RunbookOffer[];
  cardSections?: CardSectionDeclaration[];
  readerOffers?: ReaderOfferDeclaration[];
};

export class RunbookManifestError extends Error {}

type Reader = (value: unknown, path: string) => unknown;
type Fields = Record<string, { read: Reader; optional?: boolean }>;

const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function fail(path: string, wanted: string): never {
  throw new RunbookManifestError(`${path || "the manifest"}: expected ${wanted}`);
}

const text =
  (pattern?: RegExp): Reader =>
  (value, path) => {
    if (typeof value !== "string" || (pattern && !pattern.test(value))) fail(path, pattern ? `text matching ${pattern}` : "text");
    return value;
  };
const nonEmptyText: Reader = (value, path) => {
  if (typeof value !== "string" || value.length === 0) fail(path, "non-empty text");
  return value;
};
const integer =
  (min: number, max: number): Reader =>
  (value, path) => {
    if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) fail(path, `an integer from ${min} to ${max}`);
    return value;
  };
const exactly =
  (wanted: true): Reader =>
  (value, path) => {
    if (value !== wanted) fail(path, String(wanted));
    return value;
  };
const oneOf =
  (words: readonly string[]): Reader =>
  (value, path) => {
    if (typeof value !== "string" || !words.includes(value)) fail(path, `one of ${words.join(", ")}`);
    return value;
  };
const boolean: Reader = (value, path) => {
  if (typeof value !== "boolean") fail(path, "true or false");
  return value;
};
const listOf =
  (item: Reader, min = 0, max = Number.POSITIVE_INFINITY): Reader =>
  (value, path) => {
    if (!Array.isArray(value) || value.length < min || value.length > max) fail(path, `a list of ${min} to ${max} items`);
    return value.map((entry, index) => item(entry, `${path}[${index}]`));
  };
const recordOf =
  (item: Reader, key: RegExp): Reader =>
  (value, path) => {
    if (typeof value !== "object" || value === null || Array.isArray(value)) fail(path, "an object");
    return Object.fromEntries(
      Object.entries(value).map(([name, entry]) => {
        if (!key.test(name)) fail(`${path}.${name}`, `a name matching ${key}`);
        return [name, item(entry, `${path}.${name}`)];
      }),
    );
  };
const either =
  (first: Reader, second: Reader): Reader =>
  (value, path) => {
    try {
      return first(value, path);
    } catch (error) {
      if (!(error instanceof RunbookManifestError)) throw error;
      return second(value, path);
    }
  };
/** An object whose every field is named: an unknown field is refused, as upstream's strict objects do. */
const strict =
  (fields: Fields): Reader =>
  (value, path) => {
    if (typeof value !== "object" || value === null || Array.isArray(value)) fail(path, "an object");
    const object = value as Record<string, unknown>;
    for (const name of Object.keys(object)) if (!(name in fields)) fail(`${path}.${name}`, "a field the manifest knows");
    const read: Record<string, unknown> = {};
    for (const [name, field] of Object.entries(fields)) {
      if (object[name] === undefined) {
        if (!field.optional) fail(`${path}.${name}`, "a value");
        continue;
      }
      read[name] = field.read(object[name], `${path}.${name}`);
    }
    return read;
  };

const sectionId = text(ID);
const match = strict({
  kind: { read: listOf(text()), optional: true },
  place: { read: listOf(oneOf(RUNBOOK_PLACES)), optional: true },
  delivery: { read: listOf(text()), optional: true },
  care: { read: listOf(text()), optional: true },
  backend: { read: listOf(text()), optional: true },
  project: { read: listOf(text()), optional: true },
  sideEffect: { read: listOf(boolean), optional: true },
  reader: { read: listOf(boolean), optional: true },
});
const section = strict({
  file: { read: text() },
  when: { read: match, optional: true },
  asks: { read: listOf(either(sectionId, listOf(sectionId, 1, 8)), 0, 8), optional: true },
});
const cardSection = strict({
  id: { read: sectionId },
  title: { read: nonEmptyText },
  place: { read: oneOf(CARD_SECTION_PLACES) },
  order: { read: integer(0, 1000), optional: true },
  from: { read: oneOf(CARD_SECTION_RECORDS), optional: true },
  schema: { read: nonEmptyText },
  card: { read: nonEmptyText },
  pullRequest: { read: nonEmptyText },
  partials: { read: recordOf(nonEmptyText, /^[A-Za-z0-9_-]+$/), optional: true },
  foot: {
    read: strict({
      label: { read: nonEmptyText },
      value: { read: nonEmptyText },
      count: { read: nonEmptyText },
      rest: { read: nonEmptyText, optional: true },
    }),
    optional: true,
  },
});
const messageKey = text(/^[A-Za-z][A-Za-z0-9]*$/);
const offerChoice = strict({
  id: { read: text(ID) },
  label: { read: messageKey },
  help: { read: messageKey },
  effect: { read: text() },
  stands: { read: exactly(true), optional: true },
  picked: { read: exactly(true), optional: true },
});
const readerOffer = strict({
  id: { read: text(ID) },
  label: { read: messageKey },
  legend: { read: messageKey },
  always: { read: messageKey, optional: true },
  kind: { read: text() },
  internalStep: { read: exactly(true), optional: true },
  result: { read: text(), optional: true },
  brief: { read: text() },
  choices: { read: listOf(offerChoice, 2, 5) },
});
const manifest = strict({
  id: { read: text(ID) },
  name: { read: nonEmptyText },
  description: { read: text() },
  author: { read: nonEmptyText, optional: true },
  version: { read: nonEmptyText, optional: true },
  panels: { read: listOf(text()), optional: true },
  firstmate: { read: text(), optional: true },
  firstmateWhen: { read: nonEmptyText, optional: true },
  crew: { read: either(section, listOf(section)), optional: true },
  skills: { read: text(), optional: true },
  parts: { read: text(), optional: true },
  projects: { read: listOf(text()), optional: true },
  replaces: { read: text(), optional: true },
  naming: {
    read: strict({
      pattern: { read: text() },
      message: { read: text() },
      compose: { read: text(), optional: true },
      footer: { read: text(), optional: true },
    }),
    optional: true,
  },
  startsOff: { read: exactly(true), optional: true },
  wakes: { read: listOf(oneOf(RUNBOOK_WAKES)), optional: true },
  offers: { read: listOf(oneOf(RUNBOOK_OFFERS)), optional: true },
  cardSections: { read: listOf(cardSection, 0, 8), optional: true },
  readerOffers: { read: listOf(readerOffer, 0, 8), optional: true },
});

/** The manifest a parsed `runbook.json` holds; throws a `RunbookManifestError` naming the first path that is wrong. */
export function parseRunbookManifest(json: unknown): RunbookManifest {
  return manifest(json, "") as RunbookManifest;
}

/** A manifest's crew sections as a list, whichever way it wrote them. */
export function crewSectionsOf(runbook: RunbookManifest): RunbookSection[] {
  if (runbook.crew === undefined) return [];
  return Array.isArray(runbook.crew) ? runbook.crew : [runbook.crew];
}

/**
 * The files and folders of a runbook the manifest names, relative to its folder: guide, crew sections,
 * skills and parts folders, card section files, reader offer files. Panels are the app's own and are
 * not listed.
 */
export function filesNamedBy(runbook: RunbookManifest): string[] {
  const named = [runbook.firstmate, runbook.skills, runbook.parts, ...crewSectionsOf(runbook).map((entry) => entry.file)];
  for (const declared of runbook.cardSections ?? []) {
    named.push(declared.schema, declared.card, declared.pullRequest, ...Object.values(declared.partials ?? {}), declared.foot?.rest);
  }
  for (const offer of runbook.readerOffers ?? []) named.push(offer.result, offer.brief);
  return named.filter((path): path is string => path !== undefined);
}
