// Which words of a card may be files, where they stand, and how the found ones are drawn.

import { expect, it } from "vitest";

import { isWrittenPath, namesInMarkup, namesInText, piecesOf, withFileLinks, wordsInProse, writtenPaths } from "./fileNames.ts";

const inHtml = (html: string): string[] => wordsInProse({ body: html });
const inText = (text: string): string[] => wordsInProse({ lines: [text] });

it.each([
  ["a name and a path, with the marks around them left out", `See docs/plan.md, "notes.md" (or limits.md). Then **README.md**!`, ["docs/plan.md", "notes.md", "limits.md", "README.md"]],
  ["a line number", "It is at src/timer.ts:42:7 and src/bell.ts:9.", ["src/timer.ts", "src/bell.ts"]],
  ["a dot file, and names in any script", "Change .gitignore and Заметки/план.md", [".gitignore", "Заметки/план.md"]],
  ["what only looks like a name, which the search decides", "e.g. node.js 1.2.3 v0.31.0 and/or", ["e.g", "node.js", "and/or"]],
  ["no web address, e-mail address or pattern", "https://example.com/a.md www.example.com/b.md nora@example.com docs/*.md src/**/x.ts $HOME/a.md .../b.md", []],
  ["a name with spaces in backticks alone, and the names in it", "`My plan.md` and My other.md", ["My plan.md", "plan.md", "other.md"]],
  ["a name with no extension in backticks alone", "`LICENSE` and Makefile", ["LICENSE"]],
  ["a command in backticks, by the names in it too", "`cat docs/plan.md`", ["cat docs/plan.md", "docs/plan.md"]],
  ["a Markdown link to a file and none to a page", "[the plan](docs/My%20plan.md#goal), [b](<docs/b c.md>), [site](https://example.com/x.md), [top](#top)", ["docs/My plan.md", "docs/b c.md"]],
  ["no code block", "Run:\n```sh\ncat a.md\n```\nthen read b.md", ["b.md"]],
])("in text finds %s", (_what, text, words) => {
  expect(inText(text)).toEqual(words);
});

it.each([
  ["text, code spans and an author's links", `<p>In plan.md, <code>docs/a b.md</code> and <a href="docs/c%20d.md">that one</a></p>`, ["plan.md", "docs/a b.md", "docs/a", "b.md", "docs/c d.md"]],
  ["character references", `<p>&quot;a.md&quot;&nbsp;b.md</p><code>R&amp;D.md</code>`, ["a.md", "b.md", "R&D.md"]],
  ["nothing in code blocks, controls, drawings, comments and links to pages", `<pre><code>a.md</code></pre><script>"b.md"</script><!-- c.md --><textarea>d.md</textarea><svg><text>e.md</text></svg><button>f.md</button><a href="https://example.com">g.md</a>`, []],
  ["the labels of a question", `<label><input type="radio" value="a.md"> Keep b.md</label>`, ["b.md"]],
  ["a fence over several paragraphs", "<p>```<br>a.md</p><p>b.md<br>```</p><p>c.md</p>", ["c.md"]],
])("in html finds %s", (_what, html, words) => {
  expect(inHtml(html)).toEqual(words);
});

it("tells of a path that is not there, and of no word that is none", () => {
  for (const path of ["docs/plan.md", "/Users/me/ws/plan.md", "../a/b.ts", "a/.env"]) expect(isWrittenPath(path), path).toBe(true);
  for (const word of ["plan.md", "./plan.md", "and/or", "origin/main", "example.com/page.html", "docs/plan", "docs/"]) expect(isWrittenPath(word), word).toBe(false);
  // The names inside a span that is a file say nothing.
  expect(writtenPaths(namesInText("`docs/my dir/plan.md` `cat docs/gone.md`"), (word) => word === "docs/my dir/plan.md")).toEqual(["docs/gone.md"]);
});

const LINKS = [
  { name: "docs/plan.md", paths: ["quiz/docs/plan.md"] },
  { name: "README.md", paths: ["quiz/README.md", "quiz/docs/README.md"] },
];

it("draws the found names as numbered links and leaves every other byte", () => {
  expect(withFileLinks(`<p>See <code>docs/plan.md</code>, README.md:3 &amp; gone.md.</p>`, LINKS)).toBe(
    `<p>See <code><a href="#" data-crew-file="0" data-crew-whole title="quiz/docs/plan.md">docs/plan.md</a></code>, <a href="#" data-crew-file="1" title="2 files have this name">README.md:3</a> &amp; gone.md.</p>`,
  );
  expect(withFileLinks(`<code>cat docs/plan.md</code>`, LINKS)).toBe(`<code>cat <a href="#" data-crew-file="0" title="quiz/docs/plan.md">docs/plan.md</a></code>`);
  expect(withFileLinks(`<a class="x" href="docs/plan.md">the plan</a> <a href="gone.md">old</a> <a href="https://example.com">site</a>`, LINKS)).toBe(
    `<a class="x" href="#" data-crew-file="0" title="quiz/docs/plan.md">the plan</a> <a href="gone.md" data-crew-no-file="">old</a> <a href="https://example.com">site</a>`,
  );
  const plain = `<p>docs/other.md</p><!-- docs/plan.md --><pre>docs/plan.md</pre>`;
  expect(withFileLinks(plain, LINKS)).toBe(plain);
  expect(withFileLinks(`<p>docs/plan.md</p>`, [{ name: "docs/plan.md", paths: ['a"><b>.md'] }])).toContain('title="a&quot;&gt;&lt;b&gt;.md"');
});

it("shows a Markdown link by its label, and a linked code span without its backticks", () => {
  const span = "In `docs/plan.md`, not `gone.md`";
  expect(piecesOf(span, namesInText(span), LINKS).map(({ text: words }) => words)).toEqual(["In ", "docs/plan.md", ", not `gone.md`"]);
  const text = "Read [the plan](docs/plan.md) first";
  expect(piecesOf(text, namesInText(text), LINKS).map(({ text: words, link }) => [words, link])).toEqual([["Read ", undefined], ["the plan", 0], [" first", undefined]]);
});

it("reads a large body in one pass", () => {
  for (const text of ["[".repeat(60_000), "`".repeat(60_001), "a".repeat(60_000), "a.".repeat(30_000), "a/".repeat(30_000), "<p>".repeat(20_000), "a@".repeat(30_000)]) {
    // The best of three: a busy machine makes one of them slow, not all.
    const took = [1, 2, 3].map(() => {
      const start = performance.now();
      namesInMarkup(text);
      return performance.now() - start;
    });
    expect(Math.min(...took), text.slice(0, 4)).toBeLessThan(500);
  }
});
