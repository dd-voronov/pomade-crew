import { expect, it } from "vitest";

import { resultRefusal, resultSchemaRefusal } from "../process/ported/core/tasks/taskResult.ts";
import { Errors, type XSchema } from "../process/local/typeboxSchema.ts";

const messages = (schema: XSchema, value: unknown): string[] => Errors(schema, value)[1].map(({ instancePath, message }) => `${instancePath}: ${message}`);

it.each<[string, XSchema, unknown, unknown, string]>([
  ["type", { type: "string" }, "a", 1, "must be string"],
  ["types", { type: ["string", "null"] }, null, 1, "must be either string or null"],
  ["integer", { type: "integer" }, 2, 2.5, "must be integer"],
  ["enum", { enum: ["a", { b: 1 }] }, { b: 1 }, "c", "must be equal to one of the allowed values"],
  ["const", { const: [1, 2] }, [1, 2], [2, 1], "must be equal to constant"],
  ["minimum", { minimum: 3 }, 3, 2, "must be >= 3"],
  ["exclusiveMaximum", { exclusiveMaximum: 3 }, 2, 3, "must be < 3"],
  ["minLength", { minLength: 2 }, "ab", "a", "must not have fewer than 2 characters"],
  ["maxItems", { maxItems: 1 }, [1], [1, 2], "must not have more than 1 items"],
  ["uniqueItems", { uniqueItems: true }, [1, 2], [1, 1], "must not have duplicate items"],
  ["pattern", { pattern: "^a" }, "ab", "b", 'must match pattern "^a"'],
  ["anyOf", { anyOf: [{ type: "string" }, { type: "null" }] }, null, 1, "must match a schema in anyOf"],
  ["oneOf", { oneOf: [{ minimum: 1 }, { minimum: 5 }] }, 2, 6, "must match exactly one schema in oneOf"],
  ["allOf", { allOf: [{ minimum: 1 }, { maximum: 5 }] }, 2, 6, "must be <= 5"],
  ["not", { not: { type: "null" } }, 1, null, "must not be valid"],
  ["additionalProperties", { properties: { a: {} }, additionalProperties: false }, { a: 1 }, { b: 1 }, "must not have additional properties"],
])("checks %s", (_keyword, schema, fits, fails, message) => {
  expect(messages(schema, fits)).toEqual([]);
  expect(messages(schema, fails)).toEqual([`: ${message}`]);
});

it("names where in the value the trouble is", () => {
  const schema = { type: "object", properties: { rows: { type: "array", items: { type: "object", required: ["n"], properties: { n: { type: "number" } } } } } };
  expect(messages(schema, { rows: [{ n: 1 }, {}, { n: "2" }] })).toEqual(["/rows/1: must have required properties n", "/rows/2/n: must be number"]);
});

it("refuses a schema with a keyword it does not read, wherever that is", () => {
  expect(resultSchemaRefusal({ type: "object", properties: { a: { $ref: "#/b" } } })).toBe("result_schema is not a JSON Schema the host can check: it does not read the keyword $ref.");
  expect(resultSchemaRefusal({ type: "object", properties: { a: { type: "text" } } })).toContain('there is no type "text"');
  expect(resultSchemaRefusal({ type: "object", properties: { a: { type: "string", description: "A" } } })).toBeUndefined();
});

it("gives the ported refusal of a result its field", () => {
  const schema = { type: "object", required: ["seconds"], properties: { seconds: { type: "integer" } } };
  expect(resultRefusal(schema, {})).toContain("seconds");
  expect(resultRefusal(schema, { seconds: "ten" })).toContain("must be integer");
  expect(resultRefusal(schema, { seconds: 10 })).toBeUndefined();
});
