import { describe, expect, it } from "vitest";

import { blocksOf, directionsIn, spansOf } from "./documentBlocks";

describe("a text as a document", () => {
  it("knows headings, wrapped lines, lists in lists, code, quotes, tables and rules", () => {
    const text = ["---", "name: x", "---", "# Me", "", "One line,", "wrapped.", "", "- First", "  goes on", "  - Inside", "1. Counted", "- [x] Done", "", "```sh", "# no heading", "```", "> Said", "> so", "", "| A | B |", "|---|:-:|", "| `a|b` | 2 \\| 3 |", "", "***"].join("\n");
    expect(blocksOf(text, true)).toEqual([
      { kind: "code", text: "name: x" },
      { kind: "heading", level: 1, words: "Me" },
      { kind: "words", words: "One line, wrapped." },
      { kind: "list", items: [{ words: "First goes on", depth: 0, mark: "•" }, { words: "Inside", depth: 1, mark: "•" }, { words: "Counted", depth: 0, mark: "1." }, { words: "Done", depth: 0, mark: "☑" }] },
      { kind: "code", text: "# no heading" },
      { kind: "quote", words: "Said so" },
      { kind: "table", head: ["A", "B"], rows: [["`a|b`", "2 | 3"]] },
      { kind: "line" },
    ]);
  });

  it("keeps each line where its writer ended it", () => {
    expect(blocksOf("One.\nTwo.\n\nThree.", false)).toEqual([{ kind: "words", words: "One.\nTwo." }, { kind: "words", words: "Three." }]);
  });

  it("loses no word of a fence that never ends, nor takes HTML for anything but words", () => {
    expect(blocksOf("Before\n~~~\n<b>in</b>", true)).toEqual([{ kind: "words", words: "Before" }, { kind: "code", text: "<b>in</b>" }]);
    expect(spansOf("<script>x</script>")).toEqual([{ kind: "plain", text: "<script>x</script>" }]);
  });

  it("knows strong, soft, code and links in a line, and leaves names with underscores and lone stars", () => {
    expect(spansOf("**Load `a*b`** and *so* [here](x.md), some_file_name, 2 * 3 * 4, ``a`b``")).toEqual([
      { kind: "strong", text: "Load `a*b`" }, { kind: "plain", text: " and " }, { kind: "soft", text: "so" }, { kind: "plain", text: " " }, { kind: "link", text: "here", url: "x.md" },
      { kind: "plain", text: ", some_file_name, 2 * 3 * 4, " }, { kind: "code", text: "a`b" },
    ]);
  });

  it("reads each direction out of its line, and leaves other lines as they are", () => {
    expect(directionsIn('Standing directions.\n{"id":"d:d-1","scope":"private","project":"private","text":"Short cards."}\n{broken')).toEqual(["Standing directions.", { id: "d:d-1", text: "Short cards.", about: "d:d-1 · private" }, "{broken"]);
  });
});
