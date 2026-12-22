// Reads the parameters of a call to Crew's API: whoever calls, a wrong shape is `invalid-params` with the
// field's name.

import type { JsonValue } from "pomade-kit/protocol";
import { HostError } from "pomade-kit/sdk";

import type { Caller } from "../cards/api.ts";

export type Params = Record<string, unknown>;

export const invalid = (message: string): never => {
  throw new HostError("invalid-params", message);
};

export function paramsOf(params: JsonValue): Params {
  return typeof params === "object" && params !== null && !Array.isArray(params) ? params : invalid("The parameters are not an object.");
}

export function textOf(params: Params, name: string): string | undefined {
  const value = params[name];
  if (value === undefined || typeof value === "string") return value;
  return invalid(`${name} is not text.`);
}

export const neededText = (params: Params, name: string): string => textOf(params, name) ?? invalid(`${name} is missing.`);

export function limitOf({ limit }: Params): { limit?: number } {
  if (limit === undefined) return {};
  return Number.isInteger(limit) && (limit as number) > 0 ? { limit: limit as number } : invalid("limit is not a whole number above 0.");
}

export function callerOf(params: Params): Caller | undefined {
  if (params.caller === undefined) return undefined;
  const caller = paramsOf(params.caller as JsonValue);
  return { tabId: neededText(caller, "tabId"), projectId: neededText(caller, "projectId") };
}

/** Types say `undefined` where JSON has nothing, so an answer crosses as JSON writes it. */
export const asJson = (value: object): JsonValue => JSON.parse(JSON.stringify(value)) as JsonValue;
