// Checks a call's arguments against its tool's JSON Schema, before the card's own checks read them: the
// subset of JSON Schema `emit_card`'s parameters are written in.

export type JsonSchema = {
  readonly type?: string;
  readonly const?: unknown;
  readonly enum?: readonly unknown[];
  readonly anyOf?: readonly JsonSchema[];
  readonly items?: JsonSchema;
  readonly properties?: Readonly<Record<string, JsonSchema>>;
  readonly required?: readonly string[];
  readonly additionalProperties?: boolean;
  readonly minimum?: number;
  readonly description?: string;
};

const TYPE_WORDS: Readonly<Record<string, string>> = {
  string: "text",
  integer: "a whole number",
  number: "a number",
  boolean: "true or false",
  array: "a list",
  object: "an object",
};

function isType(type: string, value: unknown): boolean {
  switch (type) {
    case "string":
    case "boolean":
      return typeof value === type;
    case "integer":
      return Number.isInteger(value);
    case "number":
      return Number.isFinite(value);
    case "array":
      return Array.isArray(value);
    case "object":
      return typeof value === "object" && value !== null && !Array.isArray(value);
    default:
      throw new TypeError(`A parameter type this check does not read: ${type}`);
  }
}

/** The one member of a union meant by the value: the one whose constant fields it has. */
function meantMember(members: readonly JsonSchema[], value: unknown): JsonSchema | undefined {
  if (!isType("object", value)) return undefined;
  const fields = value as Record<string, unknown>;
  return members.find((member) => {
    const constants = Object.entries(member.properties ?? {}).filter(([, field]) => field.const !== undefined);
    return constants.length > 0 && constants.every(([name, field]) => fields[name] === field.const);
  });
}

/** What is wrong with `value`, naming where; undefined when it has the schema's shape. */
export function shapeProblem(schema: JsonSchema, value: unknown, at = ""): string | undefined {
  const where = at === "" ? "the call" : at;
  if (schema.anyOf) {
    if (schema.anyOf.some((member) => shapeProblem(member, value, at) === undefined)) return undefined;
    const meant = meantMember(schema.anyOf, value);
    if (meant) return shapeProblem(meant, value, at);
    const kinds = schema.anyOf.flatMap(({ properties }) => (properties?.kind?.const === undefined ? [] : [String(properties.kind.const)]));
    return kinds.length > 0 ? `${where}: its kind must be one of ${kinds.join(", ")}` : `${where} has none of the shapes it may have`;
  }
  if (schema.const !== undefined) return value === schema.const ? undefined : `${where} must be ${JSON.stringify(schema.const)}`;
  if (schema.enum) return schema.enum.includes(value) ? undefined : `${where} must be one of ${schema.enum.join(", ")}`;
  if (schema.type === undefined) return undefined;
  if (!isType(schema.type, value)) return `${where} must be ${TYPE_WORDS[schema.type] ?? schema.type}`;
  if (schema.minimum !== undefined && (value as number) < schema.minimum) return `${where} must be at least ${schema.minimum}`;
  if (schema.type === "array" && schema.items) {
    for (const [index, item] of (value as unknown[]).entries()) {
      const problem = shapeProblem(schema.items, item, `${at}[${index}]`);
      if (problem) return problem;
    }
  }
  if (schema.type === "object") {
    const fields = value as Record<string, unknown>;
    const under = (name: string): string => (at === "" ? name : `${at}.${name}`);
    const missing = (schema.required ?? []).find((name) => fields[name] === undefined);
    if (missing !== undefined) return `${under(missing)} is missing`;
    const known = schema.properties;
    for (const [name, field] of Object.entries(fields)) {
      const own = known && Object.hasOwn(known, name) ? known[name] : undefined;
      if (own) {
        const problem = shapeProblem(own, field, under(name));
        if (problem) return problem;
      } else if (known && schema.additionalProperties !== true) return `${under(name)} is no field of ${where}`;
    }
  }
  return undefined;
}
