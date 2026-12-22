// Crew's stand-in for the `typebox/schema` package, which checks a task's typed result against the JSON Schema
// its start gave. It reads the keywords below and refuses a schema with any other, so nothing a starter asks
// for goes unchecked. The messages are typebox's.

export type XSchema = Readonly<Record<string, unknown>>;

export type SchemaError = { instancePath: string; params: Record<string, unknown>; message: string };

/** Keywords that check nothing. */
const NOTES: ReadonlySet<string> = new Set(["$schema", "$id", "$comment", "title", "description", "default", "examples", "format"]);

const TYPES: Readonly<Record<string, (value: unknown) => boolean>> = {
  string: (value) => typeof value === "string",
  boolean: (value) => typeof value === "boolean",
  number: (value) => Number.isFinite(value),
  integer: (value) => Number.isInteger(value),
  null: (value) => value === null,
  array: (value) => Array.isArray(value),
  object: (value) => isObject(value),
};

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Two JSON values, whatever the order of an object's keys. */
function same(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((item, index) => same(item, b[index]));
  if (isObject(a) && isObject(b)) {
    const names = Object.keys(a);
    return names.length === Object.keys(b).length && names.every((name) => Object.hasOwn(b, name) && same(a[name], b[name]));
  }
  return a === b;
}

const refuse = (words: string): never => {
  throw new Error(words);
};
const schemaIn = (value: unknown, keyword: string): XSchema | boolean => (typeof value === "boolean" || isObject(value) ? value : refuse(`${keyword} holds no schema`));
const schemasIn = (value: unknown, keyword: string): (XSchema | boolean)[] =>
  Array.isArray(value) && value.length > 0 ? value.map((each) => schemaIn(each, keyword)) : refuse(`${keyword} is not a list of schemas`);
const namedSchemas = (value: unknown, keyword: string): [string, XSchema | boolean][] =>
  isObject(value) ? Object.entries(value).map(([name, each]) => [name, schemaIn(each, `${keyword}.${name}`)]) : refuse(`${keyword} is not an object of schemas`);
const numberIn = (value: unknown, keyword: string): number => (typeof value === "number" ? value : refuse(`${keyword} is not a number`));

type Check = (value: unknown, at: string) => SchemaError[];

const segment = (name: string): string => name.replaceAll("~", "~0").replaceAll("/", "~1");

/** Reads a schema whole, so one that cannot be checked is refused whatever the value is. */
function checkOf(schema: XSchema | boolean): Check {
  if (typeof schema === "boolean") return (_value, at) => (schema ? [] : [{ instancePath: at, params: {}, message: "must not have a value" }]);
  const checks: Check[] = [];
  const when = (holds: (value: unknown) => boolean, message: string, params: Record<string, unknown> = {}): void => {
    checks.push((value, at) => (holds(value) ? [] : [{ instancePath: at, params, message }]));
  };
  const bound = (keyword: string, measure: (value: unknown) => number | undefined, holds: (size: number, limit: number) => boolean, words: (limit: number) => string): void => {
    if (schema[keyword] === undefined) return;
    const limit = numberIn(schema[keyword], keyword);
    when((value) => {
      const size = measure(value);
      return size === undefined || holds(size, limit);
    }, words(limit));
  };
  const known = new Set(["type", "enum", "const", "anyOf", "oneOf", "allOf", "not", "properties", "required", "additionalProperties", "items", "pattern", "uniqueItems", ...BOUNDS.map(([keyword]) => keyword), ...NOTES]);
  const strange = Object.keys(schema).find((keyword) => !known.has(keyword));
  if (strange !== undefined) refuse(`it does not read the keyword ${strange}`);

  if (schema.type !== undefined) {
    const types = (Array.isArray(schema.type) ? schema.type : [schema.type]).map((type) => (typeof type === "string" && Object.hasOwn(TYPES, type) ? type : refuse(`there is no type ${JSON.stringify(type)}`)));
    when((value) => types.some((type) => TYPES[type]?.(value)), types.length === 1 ? `must be ${types[0]}` : `must be either ${types.join(" or ")}`);
  }
  if (schema.enum !== undefined) {
    const values = Array.isArray(schema.enum) ? (schema.enum as unknown[]) : refuse("enum is not a list");
    when((value) => values.some((each) => same(each, value)), "must be equal to one of the allowed values");
  }
  if (Object.hasOwn(schema, "const")) when((value) => same(schema.const, value), "must be equal to constant");
  if (schema.required !== undefined) {
    const names = Array.isArray(schema.required) && schema.required.every((name) => typeof name === "string") ? (schema.required as string[]) : refuse("required is not a list of names");
    checks.push((value, at) => {
      const missing = isObject(value) ? names.filter((name) => !Object.hasOwn(value, name)) : [];
      return missing.length > 0 ? [{ instancePath: at, params: { requiredProperties: missing }, message: `must have required properties ${missing.join(", ")}` }] : [];
    });
  }
  const properties = schema.properties === undefined ? [] : namedSchemas(schema.properties, "properties").map(([name, each]) => [name, checkOf(each)] as const);
  checks.push((value, at) => (isObject(value) ? properties.flatMap(([name, check]) => (Object.hasOwn(value, name) ? check(value[name], `${at}/${segment(name)}`) : [])) : []));
  if (schema.additionalProperties !== undefined) {
    const names = new Set(properties.map(([name]) => name));
    const more = schemaIn(schema.additionalProperties, "additionalProperties");
    const check = checkOf(more);
    checks.push((value, at) => {
      const others = isObject(value) ? Object.entries(value).filter(([name]) => !names.has(name)) : [];
      if (more === false) return others.length > 0 ? [{ instancePath: at, params: { additionalProperties: others.map(([name]) => name) }, message: "must not have additional properties" }] : [];
      return others.flatMap(([name, each]) => check(each, `${at}/${segment(name)}`));
    });
  }
  if (schema.items !== undefined) {
    const check = checkOf(schemaIn(schema.items, "items"));
    checks.push((value, at) => (Array.isArray(value) ? value.flatMap((item, index) => check(item, `${at}/${index}`)) : []));
  }
  if (schema.uniqueItems === true) when((value) => !Array.isArray(value) || value.every((item, index) => !value.slice(0, index).some((before) => same(before, item))), "must not have duplicate items");
  if (schema.pattern !== undefined) {
    const pattern = typeof schema.pattern === "string" ? new RegExp(schema.pattern, "u") : refuse("pattern is not text");
    when((value) => typeof value !== "string" || pattern.test(value), `must match pattern "${pattern.source}"`);
  }
  for (const [keyword, measure, holds, words] of BOUNDS) bound(keyword, measure, holds, words);
  for (const keyword of ["anyOf", "oneOf"] as const) {
    if (schema[keyword] === undefined) continue;
    const members = schemasIn(schema[keyword], keyword).map(checkOf);
    const fits = (value: unknown): number => members.filter((check) => check(value, "").length === 0).length;
    if (keyword === "anyOf") when((value) => fits(value) > 0, "must match a schema in anyOf");
    else when((value) => fits(value) === 1, "must match exactly one schema in oneOf");
  }
  if (schema.allOf !== undefined) checks.push(...schemasIn(schema.allOf, "allOf").map(checkOf));
  if (schema.not !== undefined) {
    const check = checkOf(schemaIn(schema.not, "not"));
    when((value) => check(value, "").length > 0, "must not be valid");
  }
  return (value, at) => checks.flatMap((check) => check(value, at));
}

type Bound = readonly [keyword: string, measure: (value: unknown) => number | undefined, holds: (size: number, limit: number) => boolean, words: (limit: number) => string];

const amount = (value: unknown): number | undefined => (typeof value === "number" ? value : undefined);
const length = (value: unknown): number | undefined => (typeof value === "string" ? [...value].length : undefined);
const count = (value: unknown): number | undefined => (Array.isArray(value) ? value.length : undefined);
const fields = (value: unknown): number | undefined => (isObject(value) ? Object.keys(value).length : undefined);
const atLeast = (size: number, limit: number): boolean => size >= limit;
const atMost = (size: number, limit: number): boolean => size <= limit;

const BOUNDS: readonly Bound[] = [
  ["minimum", amount, atLeast, (limit) => `must be >= ${limit}`],
  ["maximum", amount, atMost, (limit) => `must be <= ${limit}`],
  ["exclusiveMinimum", amount, (size, limit) => size > limit, (limit) => `must be > ${limit}`],
  ["exclusiveMaximum", amount, (size, limit) => size < limit, (limit) => `must be < ${limit}`],
  ["minLength", length, atLeast, (limit) => `must not have fewer than ${limit} characters`],
  ["maxLength", length, atMost, (limit) => `must not have more than ${limit} characters`],
  ["minItems", count, atLeast, (limit) => `must not have fewer than ${limit} items`],
  ["maxItems", count, atMost, (limit) => `must not have more than ${limit} items`],
  ["minProperties", fields, atLeast, (limit) => `must not have fewer than ${limit} properties`],
  ["maxProperties", fields, atMost, (limit) => `must not have more than ${limit} properties`],
];

/** Whether the value fits, and what is wrong with it; throws for a schema this check does not read. */
export function Errors(schema: XSchema, value: unknown): [boolean, SchemaError[]] {
  const errors = checkOf(schema)(value, "");
  return [errors.length === 0, errors];
}
