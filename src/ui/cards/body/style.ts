// The style sheet of a card's body: the kit's tokens, the names Infinitary's authors write mapped onto them,
// and how plain markup looks. The classes and marks an author may use (`inf-…`, `data-inf-…`) and the rules
// for pictures, tables, quotes and folds are Infinitary's (`src/renderer/src/plugins/frames/frameStylesheet.ts`
// and `src/renderer/src/cards/prototypeSrcdoc.ts`, MIT: LICENSE beside this file); questions, spacing and
// type are Crew's.

import tokens from "pomade-kit/tokens.css?raw";

import { ENGINE_PARTS } from "./engineParts";
import { OPTIONS_CHART } from "./optionsChart";

/** Infinitary's token names, which the card guide tells authors to draw with, as Pomade's tokens. */
const AUTHOR_TOKENS = `
  :root {
    --fg-1: var(--text); --fg-2: var(--text-muted); --fg-3: var(--text-faint);
    --bg-0: var(--panel-raised); --bg-1: var(--bg); --bg-2: var(--panel); --bg-3: var(--active-bg);
    --line-1: var(--border); --line-2: var(--border-strong); --idle: var(--text-faint);
    --accent-dim: var(--accent-soft); --accent-strong: var(--accent-active); --on-accent: var(--accent-contrast);
    --ok-dim: var(--ok-soft); --warn: var(--warning); --warn-dim: var(--warning-soft); --danger-dim: var(--danger-soft);
    --text-xs: var(--fs-xs); --text-sm: var(--fs-sm); --text-base: var(--fs-base); --text-body: var(--text);
    --text-md: var(--fs-lg); --text-lg: var(--fs-lg); --text-xl: var(--fs-xl); --text-display: 28px;
    --font-text: var(--font-ui); --leading-body: 20px; --leading-tight: 1.3;
    --radius-xs: 2px; --radius-s: var(--radius-sm); --radius-m: var(--radius-md); --radius-l: var(--radius-lg); --radius-pill: 999px;
    --space-7: 48px; --space-8: 64px; --space-9: 96px;
    --surface-card: var(--panel-raised); --surface-input: var(--panel-raised);
    --dur-quick: var(--dur-fast); --dur-med: 360ms; --dur-slow: 700ms; --ease-out: var(--ease);
  }
  /* Muted words on a soft fill, which takes contrast from them in a dark theme. */
  :root { --muted-on-tint: var(--text-muted); }
  :root[data-theme="dark"] { --muted-on-tint: color-mix(in srgb, var(--text) 35%, var(--text-muted)); }
  @media (prefers-reduced-motion: reduce) { :root { --dur-fast: 0ms; --dur-med: 0ms; --dur-slow: 0ms; } }
`;

const MARKUP = `
  * { box-sizing: border-box; }
  html { overflow: hidden; }
  body {
    /* Room for the outline of a part at its edge; the frame is that much larger (CardBody.module.css). */
    display: flow-root; margin: 0; padding: 4px; overflow-wrap: break-word;
    font: var(--fs-base) / 20px var(--font-ui); color: var(--text-muted); background: transparent;
    -webkit-font-smoothing: antialiased;
  }
  ::selection, ::highlight(crew-selecting) { background-color: var(--selection); }
  ::highlight(crew-found) { background-color: var(--accent-tint-strong); }
  ::highlight(crew-found-here) { background-color: var(--accent); color: var(--accent-contrast); }
  :focus-visible { outline: 2px solid var(--focus-ring); outline-offset: -2px; }
  [data-crew-inset] { float: right; }
  /* A bar beside what is new, in the card's margin, which the frame reaches into (CardView.module.css). */
  [data-crew-bars] body { padding-left: 12px; }
  [data-crew-new] { position: relative; }
  [data-crew-new]::before { content: ""; position: absolute; top: 1px; bottom: 1px; left: -10px; width: 2px; border-radius: 2px; background: var(--accent); }
  li[data-crew-new]::before { left: -30px; }
  body > :not([data-crew-inset]):is(:first-child, [data-crew-inset] + *) { margin-top: 0; }
  body > :last-child { margin-bottom: 0; }

  h1, h2, h3, h4, h5, h6 { margin: var(--space-4) 0 var(--space-2); font-size: var(--fs-base); font-weight: var(--fw-semibold); line-height: 20px; color: var(--text); }
  h1, h2 { font-size: var(--fs-lg); }
  h5, h6 { font-size: var(--fs-sm); color: var(--text-muted); }
  p, ul, ol, pre, blockquote, figure, dl, table, details { margin: 0 0 var(--space-3); }
  ul, ol { padding-inline-start: 20px; }
  li + li { margin-top: var(--space-1); }
  li > :last-child { margin-bottom: 0; }
  strong, b { font-weight: var(--fw-semibold); color: var(--text); }
  small { font-size: var(--fs-sm); }
  hr { margin: var(--space-4) 0; border: 0; border-top: 1px solid var(--border); }
  a { color: var(--badge-fg); text-decoration: underline; text-underline-offset: 2px; }
  del { background: var(--danger-soft); color: var(--danger-text); }
  ins { background: var(--ok-soft); color: var(--ok-text); text-decoration: none; }
  mark { padding: 0 var(--space-1); border-radius: 2px; background: var(--accent-soft); color: var(--text); }
  code, .inf-mono { font-family: var(--font-mono); font-size: var(--fs-sm); color: var(--text); }
  code { padding: 0 var(--space-1); border-radius: var(--radius-sm); background: var(--active-bg); }
  /* A file's name is a link in the words around it, whatever its author set it in. */
  code:has(> a[data-crew-whole]) { padding: 0; background: none; font: inherit; }
  a[data-crew-no-file] { color: inherit; text-decoration: none; cursor: text; }
  pre {
    display: flow-root; padding: var(--space-2) var(--space-3); border-radius: var(--radius-md); background: var(--panel);
    font: var(--fs-sm) / 18px var(--font-mono); color: var(--text); white-space: pre-wrap; overflow-wrap: anywhere;
  }
  pre code { padding: 0; background: none; }
  kbd { padding: 0 var(--space-1); border: 1px solid var(--border-strong); border-bottom-width: 2px; border-radius: var(--radius-sm); background: var(--bg); font-family: var(--font-mono); font-size: var(--fs-xs); color: var(--text); }
  blockquote { display: flow-root; padding-inline-start: var(--space-3); border-inline-start: 2px solid var(--border-strong); }
  blockquote > :last-child { margin-bottom: 0; }

  details { display: flow-root; padding: var(--space-2) var(--space-3); border: 1px solid var(--border); border-radius: var(--radius-md); }
  summary { display: flex; align-items: center; gap: var(--space-2); list-style: none; color: var(--text); font-weight: var(--fw-medium); cursor: pointer; }
  summary::-webkit-details-marker { display: none; }
  summary::before { content: ""; flex: none; border-inline-start: 5px solid var(--text-faint); border-block: 4px solid transparent; transition: transform var(--dur-fast) var(--ease); }
  summary:hover::before { border-inline-start-color: var(--text); }
  details[open] > summary { margin-bottom: var(--space-2); }
  details[open] > summary::before { transform: rotate(90deg); }
  details > :last-child { margin-bottom: 0; }

  figure { display: flow-root; }
  figcaption { margin-top: var(--space-1); font-size: var(--fs-xs); line-height: 16px; color: var(--text-faint); }
  svg { max-width: 100%; height: auto; color: var(--text-muted); fill: currentColor; font-family: var(--font-ui); font-size: var(--fs-sm); }
  /* An inherited fill closes an open bend into a triangle. */
  svg :is(path, polyline, line):not([fill]):not([style*="fill"]) { fill: none; }
  :is(body, figure, details) > svg { display: block; }
  img { display: block; max-width: 100%; height: auto; max-height: 360px; object-fit: contain; border: 1px solid var(--border); border-radius: var(--radius-md); background: var(--bg); }
  [data-crew-picture][tabindex] { cursor: zoom-in; }
  /* As wide as its height allows: a tall one keeps its shape. */
  img[data-crew-picture] { width: auto; }
  :is(body, details) > :is(img, svg) { margin: 0 0 var(--space-3); }

  /* A group of pictures: the first large, the rest thumbnails, the fifth followed by a count of the others. */
  .inf-pictures { display: flex; flex-wrap: wrap; align-items: flex-start; column-gap: var(--space-2); position: relative; counter-reset: more; }
  .inf-pictures > img { flex: none; margin: 0 0 var(--space-2); }
  .inf-pictures > img:first-of-type { order: -2; }
  .inf-pictures::before { content: ""; order: -1; flex: 0 0 100%; height: 0; }
  .inf-pictures > img:nth-of-type(n+2) { width: 88px; height: 60px; max-height: none; object-fit: cover; object-position: top; border-radius: var(--radius-sm); }
  .inf-pictures > img:nth-of-type(n+7) { position: absolute; width: 1px; height: 1px; margin: 0; border: 0; overflow: hidden; clip-path: inset(50%); counter-increment: more; }
  .inf-pictures:has(> img:nth-of-type(7))::after {
    content: "+" counter(more); flex: 1 1 0; min-width: 28px; max-width: 88px; height: 60px; display: flex; align-items: center; justify-content: center;
    border: 1px solid var(--border); border-radius: var(--radius-sm); background: var(--bg); font: var(--fs-sm) / 1 var(--font-mono); color: var(--text);
  }
  .inf-pictures > figcaption { order: 1; flex: 0 0 100%; margin: 0; }

  /* A table as wide as the body; a wider one scrolls sideways in its own box. */
  table { width: 100%; border-collapse: collapse; }
  body > table:not([style]) { display: block; overflow-x: auto; container-type: inline-size; }
  body > table:not([style])::before { content: ""; display: table-caption; inline-size: 100cqi; }
  th, td { padding: var(--space-2); border-bottom: 1px solid var(--border); text-align: start; vertical-align: top; }
  th { font-weight: var(--fw-medium); color: var(--text); }

  .inf-muted { color: var(--text-faint); }
  .inf-row { display: flex; align-items: center; gap: var(--space-2); }
  .inf-grid { display: grid; gap: var(--space-2); }
  .inf-panel { display: flow-root; padding: var(--space-3); border: 1px solid var(--border); border-radius: var(--radius-md); }
  .inf-panel > :last-child { margin-bottom: 0; }
  blockquote.inf-lit { padding: var(--space-2) var(--space-3); border-inline-start: 2px solid var(--accent); border-radius: var(--radius-sm); background: var(--accent-soft); color: var(--text); }
  [data-inf-copy] { display: flow-root; margin: 0 0 var(--space-3); padding: var(--space-2) var(--space-3); border: 1px solid var(--border); border-radius: var(--radius-md); background: var(--bg); color: var(--text); }
  [data-inf-copy]:not(:has(> :is(p, div, pre, br, ul, ol, dl, table, blockquote, figure, details))) { white-space: pre-wrap; overflow-wrap: anywhere; }
  [data-inf-copy] > :last-child { margin-bottom: 0; }
  [data-inf-wording] { display: grid; gap: var(--space-2); }
  [data-inf-wording] > blockquote { margin: 0; white-space: pre-wrap; }
  [data-inf-wording] > [data-inf-before] { border-inline-start-color: var(--danger); }
  [data-inf-wording] > [data-inf-after] { border-inline-start-color: var(--ok); }
  [data-inf-new] { position: relative; }
  [data-inf-new]::before { content: "New"; position: absolute; top: var(--space-1); inset-inline-start: var(--space-1); z-index: 1; padding: 0 var(--space-1); border-radius: var(--radius-sm); background: var(--accent-soft); font: var(--fs-xs) / 16px var(--font-ui); color: var(--badge-fg); }
  /* Over a picture it takes a corner; over text it would hide words, so there it has a line of its own. */
  [data-inf-new]:not(:has(img, svg, video, canvas, iframe))::before { position: static; display: block; width: fit-content; margin-bottom: var(--space-1); }
  :root:not([data-theme="dark"]) [data-inf-theme="dark"], :root[data-theme="dark"] [data-inf-theme="light"] { display: none; }
`;

/** A question is a `fieldset`: its legend, then a bordered row an option. */
const QUESTIONS = `
  fieldset { min-width: 0; margin: var(--space-4) 0 var(--space-3); padding: 0; border: 0; }
  legend { margin-bottom: var(--space-2); padding: 0; font-weight: var(--fw-semibold); color: var(--text); }
  input, select, textarea { font: inherit; color: var(--text); }
  :is(input:not([type="radio"], [type="checkbox"], [type="range"]), select, textarea) { max-width: 100%; padding: 5px var(--space-3); border: 1px solid var(--border-strong); border-radius: var(--radius-md); background: var(--panel-raised); }
  textarea { display: block; width: 100%; min-height: 64px; resize: vertical; }
  input[type="range"] { accent-color: var(--accent); }
  :is(input, textarea)::placeholder { color: var(--text-faint); }

  /* An option is one paragraph with a hanging indent, so its words and marks flow as text beside its control. */
  label:has(> :is([type="radio"], [type="checkbox"])) {
    display: flow-root; padding: 7px var(--space-3) 7px 39px; border: 1px solid var(--border); border-radius: var(--radius-md); color: var(--text); cursor: pointer;
  }
  label:has(> :is([type="radio"], [type="checkbox"])) + label { margin-top: var(--space-2); }
  label + br:has(+ label) { display: none; }
  label:has(> :is([type="radio"], [type="checkbox"])) :is(small, .inf-muted) { color: var(--text-muted); }
  :is([type="radio"], [type="checkbox"]) { appearance: none; flex: none; width: 16px; height: 16px; margin: 2px var(--space-3) 0 0; border: 1px solid var(--border-strong); border-radius: 50%; background: var(--panel-raised); cursor: inherit; }
  [type="checkbox"] { border-radius: var(--radius-sm); }
  label > :is([type="radio"], [type="checkbox"]) { float: inline-start; margin-inline: -28px 0; }

  label:has(> :is([type="radio"], [type="checkbox"]):checked) { border-color: var(--accent); background: var(--accent-soft); }
  label:has(> :is([type="radio"], [type="checkbox"]):checked) :is(small, .inf-muted) { color: var(--muted-on-tint); }
  [type="radio"]:checked { border: 5px solid var(--accent); }
  [type="checkbox"]:checked { border-color: var(--accent); background: var(--accent); }
  [type="checkbox"]:checked::before { content: ""; display: block; width: 100%; height: 100%; background: var(--accent-contrast); mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 14 14' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M3 7.5 6 10.5 11 4.5'/%3E%3C/svg%3E"); }
  /* The ring goes around the row: on the control it would look like a default's. */
  label > :is([type="radio"], [type="checkbox"]):focus-visible { outline: none; }
  label:has(> :is([type="radio"], [type="checkbox"]):focus-visible) { outline: 2px solid var(--focus-ring); outline-offset: -2px; }
  /* What is sent if the question is left alone. */
  input[data-crew-default] { border: 2px solid var(--accent); }

  label[data-crew-tag]::after, label[data-crew-current]::before {
    display: inline-block; height: 16px; padding: 0 var(--space-1); border: 1px solid var(--border-strong); border-radius: var(--radius-sm);
    font: var(--fw-medium) var(--fs-xs) / 14px var(--font-ui); color: var(--text-muted); vertical-align: 1px; white-space: nowrap;
  }
  label[data-crew-tag]::after { content: attr(data-crew-tag); }
  /* A space goes at the end of a line, and a margin does not: a mark that has a line of its own starts where the words do. */
  .crew-gap { word-spacing: var(--space-1); }
  label[data-crew-current]::before { content: "As built"; margin-inline-end: var(--space-1); }
  .crew-select-mark { display: block; margin-top: var(--space-1); font-size: var(--fs-sm); color: var(--text-muted); }

  /* The field of a "Something else": under its option, from where the option's words start. */
  .crew-write-in { min-height: 0; max-height: 72px; margin: var(--space-2) 0 0; field-sizing: content; resize: none; }
  label + .crew-write-in { width: calc(100% - 39px); margin-inline-start: 39px; }
  .crew-write-in[hidden] { display: none; }
  .crew-write-in + label { margin-top: var(--space-2); }
  legend { transition: background-color var(--dur-fast) var(--ease), box-shadow var(--dur-fast) var(--ease); }
  fieldset[data-crew-here] > legend, label[data-crew-here] { border-radius: 2px; background: var(--accent-soft); box-shadow: 0 0 0 4px var(--accent-soft); }
  fieldset[data-crew-wanted] > legend::after, label[data-crew-wanted]::before { content: "Needs an answer"; margin-inline: var(--space-2); font-size: var(--fs-sm); font-weight: var(--fw-medium); color: var(--warning-text); }
  label[data-crew-wanted]::before { float: inline-end; margin-inline-end: 0; }
  select + .crew-written { margin-top: var(--space-1); }
  .crew-written { display: block; color: var(--text-muted); white-space: pre-wrap; }
  [data-crew-locked] :is(label, input, select, textarea, button) { cursor: default; }
  [data-crew-picks] label:has(> :is([type="radio"], [type="checkbox"]):not(:checked)) { opacity: 0.6; }

  button { height: 28px; padding: 0 var(--space-3); border: 1px solid var(--border-strong); border-radius: var(--radius-sm); background: var(--panel-raised); font: var(--fw-medium) var(--fs-sm) / 1 var(--font-ui); color: var(--text); }
  button:disabled { opacity: 0.5; }
`;

const AFTER_MERGE = `
  [data-crew-after-merge] { display: flow-root; padding: var(--space-2) var(--space-3); border-radius: var(--radius-md); background: var(--warning-soft); color: var(--muted-on-tint); }
  [data-crew-after-merge="end"] { margin-top: var(--space-4); }
  [data-crew-after-merge="start"] { margin-bottom: var(--space-3); }
  [data-crew-after-merge] :is(p, ul) { margin: 0; }
  [data-crew-after-merge] ul { margin-top: var(--space-1); padding-inline-start: var(--space-4); }
  [data-crew-after-merge] li + li { margin-top: var(--space-2); }
  [data-crew-after-merge] li > span { color: var(--text); }
  [data-crew-after-merge] section + section { margin-top: var(--space-3); }
  [data-crew-lead] { font-weight: var(--fw-medium); color: var(--text); }
  [data-crew-lead="captain"] { color: var(--warning-text); }
`;

export const BODY_STYLE = [tokens, AUTHOR_TOKENS, MARKUP, QUESTIONS, OPTIONS_CHART, AFTER_MERGE, ENGINE_PARTS].join("\n");
