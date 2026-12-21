import { describe, expect, it } from "vitest";

import { shapeProblem } from "./callShape.ts";
import { CARD_CALL } from "./cardCall.ts";

const problem = (call: unknown): string | undefined => shapeProblem(CARD_CALL.parameters, call);
const actions = (...list: unknown[]) => ({ title: "Buy flour?", body: "<p>Low.</p>", actions: list });

describe("the shape of an emit_card call", () => {
  it.each([
    ["a note", { title: "Flour is low", body: "<p>Low.</p>" }],
    ["a merge with its risk and steps", { ...actions({ id: "merge", effect: { kind: "merge", after: "close" } }), risk: { blast: { level: "low", why: "One." } }, required_actions: [{ id: "x", any: 1 }] }],
    ["a put-off with fields of its own", actions({ id: "later", label: "Later", until: { kind: "date", at: "2027-01-01T09:00:00Z" } })],
  ])("passes %s", (_name, call) => {
    expect(problem(call)).toBeUndefined();
  });

  it.each([
    ["no object", "x", "the call must be an object"],
    ["no title", { body: "x" }, "title is missing"],
    ["a number for text", { title: 3 }, "title must be text"],
    ["a word outside the list", { title: "x", width: "huge" }, "width must be one of wide, full"],
    ["a number too low", { title: "x", answers_message: 0 }, "answers_message must be at least 1"],
    ["a field the call does not have", { title: "x", colour: "red" }, "colour is no field of the call"],
    ["a parameter Crew does not offer", { title: "x", files: ["a.txt"] }, "files is no field of the call"],
    ["an item's missing field", actions({ label: "Buy" }), "actions[0].id is missing"],
    ["a field of the effect meant", actions({ id: "a", effect: { kind: "merge", after: "later" } }), "actions[0].effect.after must be one of close, continue"],
    ["an effect there is not", actions({ id: "a", effect: { kind: "launch" } }), "actions[0].effect: its kind must be one of merge, settle, request_write, open"],
  ])("tells %s", (_name, call, words) => {
    expect(problem(call)).toBe(words);
  });
});

it("names the command an agent can run, in its words and its parameters'", () => {
  const words = JSON.stringify(CARD_CALL);
  expect(words).toContain("pomade-crew-card emit");
  expect(words.replaceAll("pomade-crew-card", "")).not.toContain("crew-card-axi emit");
});
