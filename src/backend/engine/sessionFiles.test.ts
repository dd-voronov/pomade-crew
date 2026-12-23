import { describe, expect, it } from "vitest";

import { FILE_BYTES } from "../../engine/sessionApi.ts";
import { sessionFiles } from "./sessionFiles.ts";

const PNG = Buffer.concat([Buffer.from("\x89PNG\r\n\x1a\n", "latin1"), Buffer.alloc(20)]);
const base64 = (bytes: Buffer | string): string => Buffer.from(bytes).toString("base64");

describe("the files that go with the Owner's words", () => {
  it("are put together from their parts: a picture by its bytes, anything else as a file", () => {
    const files = sessionFiles();
    files.part({ id: "a", at: 0, data: base64(PNG.subarray(0, 12)) });
    files.part({ id: "a", at: 12, data: base64(PNG.subarray(12)) });
    files.part({ id: "b", at: 0, data: base64("name,price") });
    const chosen = [{ id: "a", name: "shelf.txt" }, { id: "b", name: "prices.png" }];
    expect(files.of(chosen)).toEqual({ images: [{ mimeType: "image/png", data: base64(PNG), name: "shelf.txt" }], attachedFiles: [{ name: "prices.png", data: base64("name,price") }] });
    files.drop(chosen);
    expect(() => files.of(chosen)).toThrow("shelf.txt did not arrive whole");
  });

  it("start over when sent again, and are refused out of order or too large", () => {
    const files = sessionFiles();
    files.part({ id: "a", at: 0, data: base64("old") });
    files.part({ id: "a", at: 0, data: base64("new") });
    expect(files.of([{ id: "a", name: "a.txt" }]).attachedFiles).toEqual([{ name: "a.txt", data: base64("new") }]);
    expect(() => files.part({ id: "a", at: 9, data: base64("x") })).toThrow("in order");
    expect(() => files.part({ id: "b", at: 0, data: base64(Buffer.alloc(FILE_BYTES + 1)) })).toThrow("larger");
  });

  it("are dropped when their words never come", () => {
    let now = 0;
    const files = sessionFiles(() => now);
    files.part({ id: "a", at: 0, data: base64("old") });
    now = 11 * 60_000;
    files.part({ id: "b", at: 0, data: base64("new") });
    expect(() => files.of([{ id: "a", name: "a.txt" }])).toThrow();
  });
});
