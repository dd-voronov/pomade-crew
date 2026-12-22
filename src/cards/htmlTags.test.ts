// Reading a body's tags where a browser would, and rewriting one tag without touching the rest.

import { expect, it } from "vitest";

import { htmlTags, withAttributes } from "./htmlTags.ts";

const found = (html: string): string[] => htmlTags(html).map(({ name, closes, attributes }) => `${closes ? "/" : ""}${name}${[...attributes.values()].map(({ name: key, value }) => ` ${key}=${value}`).join("")}`);

it.each([
  ["quotes of each kind and none", `<img src="a b.png" alt='x "y"' width=3>`, [`img src=a b.png alt=x "y" width=3`]],
  ["any case, line breaks and spaces round the sign", `<IMG\n SRC = "a.png"\tALT>`, ["img src=a.png alt="]],
  ["a > inside a value", `<img alt="a > b" src=c.png>`, ["img alt=a > b src=c.png"]],
  ["a value that ends in a slash, and a closed tag", `<a href=x/><br/>`, ["a href=x/", "br"]],
  ["character references", `<img alt="Tom &amp; &#74;o &#x41; &eacute; &#x110000;">`, ["img alt=Tom & Jo A &eacute; &#x110000;"]],
  ["the first of two same attributes", `<img src=a.png src=b.png>`, ["img src=a.png"]],
  ["a data- name that ends in src", `<img data-src=a.png>`, ["img data-src=a.png"]],
  ["an attribute after a stray slash or an empty value", `<img / src= alt=a>`, ["img src=alt=a"]],
  ["comments, declarations and a bare <", `<!doctype html><!-- <img src=a> --> 1 < 2 <?x <b?><i>`, ["i"]],
  ["text elements", `<style>a::before{content:"<img src=a>"}</style><script>"<img src=b>"</script><i>`, ["style", "/style", "script", "/script", "i"]],
  ["a title with no end tag, as an svg may have", `<svg><title/><g></g></svg>`, ["svg", "title", "g", "/g", "/svg"]],
  ["a tag and a comment the text ends in", `<p><img src="a`, ["p"]],
])("reads %s", (_what, html, tags) => {
  expect(found(html)).toEqual(tags);
});

it("rewrites and adds attributes, keeping every other byte", () => {
  const rewritten = (html: string): string => {
    const [tag] = htmlTags(html);
    if (!tag) throw new Error("no tag");
    return withAttributes(html, tag, { src: "kept:a", width: "2" });
  };
  expect(rewritten(`<img  alt='caf&eacute;' src="a.png"  data-x>`)).toBe(`<img  alt='caf&eacute;' src="kept:a"  data-x width="2">`);
  expect(rewritten(`<img src=a.png width=900 />`)).toBe(`<img src="kept:a" width="2" />`);
  expect(rewritten(`<IMG WIDTH='9' SRC='a.png'>`)).toBe(`<IMG width="2" src="kept:a">`);
});

it("reads a large body in one pass", () => {
  expect(htmlTags("<".repeat(200_000))).toEqual([]);
  expect(htmlTags(`<img src="${"a".repeat(1_000_000)}">`)).toHaveLength(1);
  expect(htmlTags("<title>".repeat(20_000))).toHaveLength(20_000);
});
