// Crew's stand-in for the `typebox` package, which the ported tool data builds its parameters
// with. Upstream a builder returns JSON Schema that the model runtimes serve; here it returns the
// same plain JSON Schema as data, for Crew to read, and nothing else: no validation, no compiler.

/** A JSON Schema, as the builders below write it. */
export type TSchema = { readonly [keyword: string]: unknown };
/** An object's schema: its properties and which of them are required. */
export type TObject = TSchema & {
  readonly type: "object";
  readonly properties: Readonly<Record<string, TSchema>>;
  readonly required?: readonly string[];
};
/** A schema written by hand, standing for a value of type `T`. */
export type TUnsafe<T> = TSchema & { readonly [VALUE]?: T };
/** The value a schema stands for: upstream's static type, which Crew never reads. */
export type Static<T> = T extends TUnsafe<infer V> ? V : unknown;

declare const VALUE: unique symbol;
/** Marks a property schema optional for the object that holds it; never part of the schema. */
const OPTIONAL = Symbol("optional");

type Options = Readonly<Record<string, unknown>>;

function isOptional(schema: TSchema): boolean {
  return (schema as { [OPTIONAL]?: true })[OPTIONAL] === true;
}

export const Type = {
  Object(properties: Readonly<Record<string, TSchema>>, options: Options = {}): TObject {
    const required = Object.keys(properties).filter((key) => !isOptional(properties[key] ?? {}));
    return { type: "object", properties, ...(required.length > 0 ? { required } : {}), ...options };
  },
  Optional<T extends TSchema>(schema: T): T {
    return { ...schema, [OPTIONAL]: true };
  },
  String(options: Options = {}): TSchema {
    return { type: "string", ...options };
  },
  Boolean(options: Options = {}): TSchema {
    return { type: "boolean", ...options };
  },
  Integer(options: Options = {}): TSchema {
    return { type: "integer", ...options };
  },
  Number(options: Options = {}): TSchema {
    return { type: "number", ...options };
  },
  Null(options: Options = {}): TSchema {
    return { type: "null", ...options };
  },
  Literal(value: string | number | boolean, options: Options = {}): TSchema {
    return { const: value, ...options };
  },
  Array(items: TSchema, options: Options = {}): TSchema {
    return { type: "array", items, ...options };
  },
  Union(members: readonly TSchema[], options: Options = {}): TSchema {
    return { anyOf: members, ...options };
  },
  Unsafe<T>(schema: TSchema): TUnsafe<T> {
    return schema;
  },
};
