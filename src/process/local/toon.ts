// Crew's stand-in for the `@toon-format/toon` package: writes plain data as TOON, the format
// Infinitary's commands answer in. An object is `key: value` lines; a list of plain values one line,
// `key[2]: a,b`; a list of objects with the same plain fields a table, `key[2]{id,title}:` and a row a
// line; any other list a `- ` line an item. Text is quoted where it could be read as something else.
// It writes only: Crew reads no TOON.

type Row = Record<string, unknown>;

const isPlain = (value: unknown): boolean => value === null || typeof value !== "object";
const isRow = (value: unknown): value is Row => typeof value === "object" && value !== null && !Array.isArray(value);

/** What text must be quoted for: a word or number of another type, a mark of the format, an edge space. */
const NEEDS_QUOTES = /^$|^\s|\s$|^(?:true|false|null)$|^-|^[+]?\d|^\.\d|[:"\\[\]{},\u0000-\u001f\u007f]/;

function plain(value: unknown): string {
  if (typeof value === "string") return NEEDS_QUOTES.test(value) ? JSON.stringify(value) : value;
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "null";
  return typeof value === "boolean" ? String(value) : "null";
}

const keyText = (key: string): string => (/^[A-Za-z_][\w.]*$/.test(key) ? key : JSON.stringify(key));

/** The fields every item of a list shares when it can be a table; undefined when it cannot. */
function tableFields(items: readonly unknown[]): string[] | undefined {
  const [first] = items;
  if (!isRow(first)) return undefined;
  const fields = Object.keys(first);
  const same = items.every(
    (item) => isRow(item) && Object.keys(item).length === fields.length && fields.every((field) => field in item && isPlain(item[field])),
  );
  return same && fields.length > 0 ? fields : undefined;
}

const indented = (lines: readonly string[]): string[] => lines.map((line) => `  ${line}`);

function listLines(name: string, items: readonly unknown[]): string[] {
  const head = `${name}[${items.length}]`;
  if (items.every(isPlain)) return [items.length === 0 ? `${head}:` : `${head}: ${items.map(plain).join(",")}`];
  const fields = tableFields(items);
  if (fields) {
    const rows = items.map((item) => fields.map((field) => plain((item as Row)[field])).join(","));
    return [`${head}{${fields.map(keyText).join(",")}}:`, ...indented(rows)];
  }
  return [`${head}:`, ...indented(items.flatMap(itemLines))];
}

function itemLines(item: unknown): string[] {
  const lines = Array.isArray(item) ? listLines("", item) : isRow(item) ? objectLines(item) : [plain(item)];
  const [first, ...rest] = lines;
  return [first === undefined ? "-" : `- ${first}`, ...indented(rest)];
}

function objectLines(data: Row): string[] {
  return Object.entries(data)
    .filter(([, value]) => value !== undefined)
    .flatMap(([key, value]) => {
      if (Array.isArray(value)) return listLines(keyText(key), value);
      if (isRow(value)) return [`${keyText(key)}:`, ...indented(objectLines(value))];
      return [`${keyText(key)}: ${plain(value)}`];
    });
}

export function encode(data: Row): string {
  return objectLines(data).join("\n");
}
