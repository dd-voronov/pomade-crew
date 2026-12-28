import { describe, expect, it } from "vitest";

import { askedWords, writtenBy } from "./askedWords";

const of = (more: object) => askedWords({ at: 1, text: "Make the code easy to find", ...more });

describe("where a card's work came from", () => {
  it("is named by what the Owner did", () => {
    expect(of({})).toEqual({ lead: "You asked", words: "Make the code easy to find", more: "" });
    expect(of({ kind: "said" }).lead).toBe("You said");
    expect(of({ kind: "replied", card: "Which fee?" })).toMatchObject({ lead: "You replied", more: "On the card “Which fee?”" });
    expect(of({ kind: "chose", choice: "Do it", card: "Which fee?", through: 2 })).toEqual({ lead: "You chose", words: "Do it · Make the code easy to find", more: "On the card “Which fee?” · Through 2 tasks" });
    expect(of({ kind: "chose", choice: "Do it", text: "" }).words).toBe("Do it");
  });

  it("is named as nobody's words where it is none", () => {
    expect(of({ kind: "automation", text: "Weekly check" })).toMatchObject({ lead: "Run by an automation", words: "Weekly check" });
    expect(of({ kind: "from", key: "SHOP-4", text: "Codes at checkout" })).toMatchObject({ lead: "From SHOP-4", words: "Codes at checkout" });
  });

  it("says so when the message was pictures alone", () => {
    expect(of({ text: " \n" }).words).toBe("A picture");
  });
});

describe("the model that wrote a card", () => {
  it("is its family in the head, and whole for the pointer", () => {
    expect(writtenBy({ model: "Claude Opus 5.6", modelEffort: "medium" })).toEqual({ name: "Opus", effort: "medium", hint: "Written by Opus 5.6, medium effort" });
    expect(writtenBy({ model: "Claude Fable 5", modelEffort: "xhigh" })).toMatchObject({ name: "Fable", effort: "extra high" });
  });

  it("stays as it is where it is not Claude's, and has no effort that nobody chose", () => {
    expect(writtenBy({ model: "Other 2", modelEffort: "default" })).toEqual({ name: "Other 2", effort: "", hint: "Written by Other 2" });
    expect(writtenBy({})).toBeUndefined();
  });
});
