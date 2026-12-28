// The chart of a question's options. An author weighs them under two headings or more in a `<table data-inf-tradeoff>`:
// a row an option, named by its value in `data-inf-option`, and in each heading's cell a `data-inf-level`. What the table
// says and which question it belongs to follow Infinitary (`src/shared/tradeoffChart.ts`, MIT: LICENSE beside this file).
//
// The chart stands in the place of the options and is made of them: each option's own label and control move into its
// tile, so what an option does in a plain list it does there. The table is folded where it was written.
//
// - Two headings are a plane, the first up and the second across. Three or more are a figure on each tile.
// - Where the tiles have no room for that, each takes the whole width and says its levels in lines.
// - A table that does not stand for every option of one question draws nothing: the options and the table stay as written.

/** No figure is drawn in a chart narrower than this. */
const FIGURES_MIN = 400;
/** The narrowest tile with a figure. */
const TILE_MIN = 160;
/** What a tile has around its figure, and the space between two tiles. */
const TILE_SIDES = 14;
const TILE_GAP = 8;
/** An option's words on the plane take no more lines than this. */
const LINES_MAX = 6;
/** What a tile of the plane has over and under its words. */
const PLANE_AIR = 8;
/** A figure with more corners than this says nothing. */
const CORNERS_MAX = 8;
const RADIUS = 34;

/** Spliced into the bridge before the questions are dressed; it reads `wordsOf`. */
export const OPTIONS_CHART_SCRIPT = `
  const LEVELS = { low: 1, medium: 2, high: 3 };
  const TOLD = ["", "low", "medium", "high"];
  const make = (tag, name, words) => {
    const made = document.createElement(tag);
    if (name) made.className = name;
    if (words !== undefined) made.textContent = words;
    return made;
  };
  const isBlank = (node) => node.nodeType === Node.COMMENT_NODE || node.nodeName === "BR" || (node.nodeType === Node.TEXT_NODE && node.data.trim() === "");

  /** The headings, and each option's levels with the author's words on them; undefined for a table that names no option in a row. */
  const readWeighed = (table) => {
    const [head, ...body] = table.rows;
    const headings = head ? [...head.cells].slice(1).map(wordsOf) : [];
    if (headings.length < 2 || headings.some((heading) => heading === "") || body.length < 2) return undefined;
    const rows = new Map();
    for (const { dataset, cells } of body) {
      const levels = [...cells].slice(1).map((cell) => LEVELS[(cell.dataset.infLevel || "").trim().toLowerCase()]);
      if (!dataset.infOption || rows.has(dataset.infOption) || levels.length !== headings.length || levels.some((level) => level === undefined)) return undefined;
      rows.set(dataset.infOption, { levels, why: [...cells].slice(1).map(wordsOf) });
    }
    return { headings, rows };
  };
  /** The fieldset around the table, else the last one before it, else the whole body. */
  const askedIn = (table) => table.closest("fieldset")
    || [...document.querySelectorAll("fieldset")].filter((set) => set.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING).at(-1)
    || document.body;
  /** All an author wrote for one option and for no other: its label, or the element around it and more words. */
  const partOf = (control, scope, table) => {
    const label = control.labels[0];
    if (!label || wordsOf(label) === "") return undefined;
    const holdsOne = (element) => element !== scope && element !== document.body && !element.contains(table) && element.querySelectorAll('[type="radio"], [type="checkbox"]').length === 1;
    let part = label.contains(control) ? label : control;
    while (part.parentElement && holdsOne(part.parentElement)) part = part.parentElement;
    for (;;) {
      const inner = [...part.childNodes].filter((node) => !isBlank(node));
      if (part === label || inner.length !== 1 || inner[0].nodeType !== Node.ELEMENT_NODE) break;
      part = inner[0];
    }
    return part.contains(label) && part.contains(control) ? part : undefined;
  };
  /** The control and its words: the label around both, else the element that holds them. */
  const optionOf = (control) => {
    const [label] = control.labels;
    let option = label;
    while (!option.contains(control)) option = option.parentElement;
    return option;
  };
  /** The options the rows stand for, in the author's order; undefined unless they are all that one question offers. */
  const weighedOptions = (table, rows) => {
    const scope = askedIn(table);
    const byName = new Map();
    for (const control of scope.querySelectorAll('[type="radio"][name], [type="checkbox"][name]')) {
      if (!control.hasAttribute("data-inf-write-in")) byName.set(control.name, [...(byName.get(control.name) || []), control]);
    }
    const fitting = [...byName.values()].filter((controls) => controls.length === rows.size && new Set(controls.map(({ value }) => value)).size === rows.size && controls.every(({ value }) => rows.has(value)));
    if (fitting.length !== 1) return undefined;
    const options = fitting[0].map((control) => ({ control, part: partOf(control, scope, table), ...rows.get(control.value) }));
    const parts = options.map(({ part }) => part);
    if (parts.some((part) => !part || part.closest(".crew-chart") || part.parentNode !== parts[0].parentNode)) return undefined;
    // Words between two options may be about one of them, and would lose their place.
    for (let node = parts[0]; node !== parts.at(-1); node = node.nextSibling) {
      const isWriteInPart = node.nodeType === Node.ELEMENT_NODE && node.querySelector("[data-inf-write-in]");
      if (!parts.includes(node) && !isBlank(node) && !isWriteInPart && node !== table) return undefined;
    }
    return options;
  };

  /** Puts the tiles on the plane. Those of one place stand under each other, and all keep the author's order in the document. */
  const putOnPlane = (tiles, options) => {
    const at = ({ levels }) => levels[0] + "/" + levels[1];
    const inPlace = (place) => options.filter((option) => at(option) === place).length;
    let row = 1;
    for (const y of [3, 2, 1]) {
      const deep = Math.max(1, ...[1, 2, 3].map((x) => inPlace(y + "/" + x)));
      for (const x of [1, 2, 3]) {
        const place = y + "/" + x;
        const cell = make("i", "crew-cell");
        cell.setAttribute("aria-hidden", "true");
        cell.style.gridArea = row + " / " + x + " / span " + deep;
        tiles.prepend(cell);
        options.filter((option) => at(option) === place).forEach(({ tile }, index, { length }) => {
          tile.style.gridArea = (row + index) + " / " + x + " / span " + (index === length - 1 ? deep - index : 1);
        });
      }
      row += deep;
    }
  };

  const drawn = (parent, name, attributes, words) => {
    const made = document.createElementNS("http://www.w3.org/2000/svg", name);
    for (const [key, value] of Object.entries(attributes)) made.setAttribute(key, value);
    if (words !== undefined) made.textContent = words;
    parent?.append(made);
    return made;
  };
  /** Where each heading's corner is and its name goes, and how wide the figure is with them. */
  const planFigure = (headings) => {
    const pen = document.createElement("canvas").getContext("2d");
    pen.font = "11px " + getComputedStyle(document.body).fontFamily;
    const corners = headings.map((heading, index) => {
      const angle = -Math.PI / 2 + (index * 2 * Math.PI) / headings.length;
      const [x, y] = [Math.cos(angle), Math.sin(angle)];
      const side = Math.abs(x) < 0.1 ? "middle" : x > 0 ? "right" : "left";
      return { heading, x, y, side, wide: Math.ceil(pen.measureText(heading).width), isLow: y > 0.3 };
    });
    const widest = (some) => Math.max(0, ...some.map(({ wide }) => wide));
    const low = (side) => widest(corners.filter((corner) => corner.isLow && corner.side === side));
    const beside = corners.filter(({ isLow, side }) => !isLow && side !== "middle").map(({ x, wide }) => 2 * (Math.abs(x) * (${RADIUS} + 7) + wide));
    const isTwoDeep = corners.some(({ isLow, side }) => isLow && side === "middle") && corners.some(({ isLow, side }) => isLow && side !== "middle");
    return { corners, isTwoDeep, width: Math.ceil(Math.max(2 * ${RADIUS}, widest(corners.filter(({ side }) => side === "middle")), low("left") + low("right") + 6, ...beside)) };
  };
  const figureOf = ({ corners, isTwoDeep, width }, levels) => {
    const points = (reach) => corners.map(({ x, y }, index) => (x * reach(index)).toFixed(1) + "," + (y * reach(index)).toFixed(1)).join(" ");
    const foot = Math.max(...corners.map(({ y }) => y)) * ${RADIUS};
    const height = Math.ceil(50 + foot + (isTwoDeep ? 34 : 18));
    const svg = drawn(undefined, "svg", { class: "crew-figure", viewBox: [-width / 2, -50, width, height].join(" "), width, height, "aria-hidden": "true" });
    for (const part of [1, 2, 3]) drawn(svg, "polygon", { class: "crew-grid", points: points(() => (${RADIUS} * part) / 3) });
    for (const { x, y } of corners) drawn(svg, "line", { class: "crew-grid", x1: 0, y1: 0, x2: (x * ${RADIUS}).toFixed(1), y2: (y * ${RADIUS}).toFixed(1) });
    drawn(svg, "polygon", { class: "crew-shape", points: points((index) => (${RADIUS} * levels[index]) / 3) });
    for (const { heading, x, y, side, isLow } of corners) {
      // Under the figure a name starts at its edge, where it has room.
      const place = side === "middle"
        ? { x: 0, y: y < 0 ? -41 : foot + (isTwoDeep ? 30 : 14), "text-anchor": "middle" }
        : isLow
          ? { x: side === "right" ? width / 2 : -width / 2, y: foot + 14, "text-anchor": side === "right" ? "end" : "start" }
          : { x: x * ${RADIUS + 7}, y: y * ${RADIUS + 7} + 4, "text-anchor": side === "right" ? "start" : "end" };
      drawn(svg, "text", place, heading);
    }
    return svg;
  };

  /** How many tiles stand side by side: as many as have room, and the last row not left half empty. */
  const columnsFor = (count, wide, room) => {
    const most = Math.min(count, Math.floor((room + ${TILE_GAP}) / (Math.max(${TILE_MIN}, wide + ${TILE_SIDES}) + ${TILE_GAP})));
    const empty = (columns) => (columns - (count % columns)) % columns;
    const some = Array.from({ length: Math.max(0, most - 1) }, (_, index) => most - index);
    return some.find((columns) => empty(columns) === 0) ?? some.find((columns) => empty(columns) === 1) ?? most;
  };

  const lays = [];
  /** Once the options have their marks, and whenever the room is another. */
  const layCharts = () => {
    for (const { chart, lay } of lays) {
      lay();
      new ResizeObserver(lay).observe(chart);
    }
  };
  const drawChart = (table) => {
    const weighed = readWeighed(table);
    const options = weighed && weighedOptions(table, weighed.rows);
    if (!options) return;
    const { headings } = weighed;
    const isPlane = headings.length === 2;
    const figure = isPlane || headings.length > ${CORNERS_MAX} ? undefined : planFigure(headings);
    const chart = make("div", "crew-chart");
    const tiles = make("div", "crew-tiles");
    options[0].part.before(chart);
    // The bar beside what is new is the chart's: in a tile it would stand among the others.
    const news = [table, ...options.map(({ part }) => part)].flatMap((element) => [element, ...element.querySelectorAll("[data-crew-new]")]).filter((element) => element.hasAttribute("data-crew-new"));
    chart.toggleAttribute("data-crew-new", news.length > 0);
    for (const element of news) element.removeAttribute("data-crew-new");
    for (const option of options) {
      const { control, part, levels, why } = option;
      while (part.nextSibling && part.nextSibling.nodeName === "BR") part.nextSibling.remove();
      const said = headings.map((heading, index) => heading + ": " + TOLD[levels[index]] + (why[index] ? ", " + why[index] : ""));
      const tile = make("div", "crew-tile");
      optionOf(control).classList.add("crew-option");
      tile.title = said.join("\\n");
      control.setAttribute("aria-description", said.join(". "));
      const lines = make("div", "crew-levels");
      lines.setAttribute("aria-hidden", "true");
      headings.forEach((heading, index) => {
        const bar = make("span", "crew-level");
        for (const step of [1, 2, 3]) bar.append(make("i", step <= levels[index] ? "crew-on" : ""));
        lines.append(make("span", "", heading), bar);
      });
      if (figure) tile.append(figureOf(figure, levels));
      tile.append(part, lines);
      tiles.append(tile);
      option.tile = tile;
    }
    if (isPlane) {
      putOnPlane(tiles, options);
      const [up, across] = [make("div", "crew-axis", "↑ " + headings[0]), make("div", "crew-axis crew-across", headings[1] + " →")];
      for (const axis of [up, across]) axis.setAttribute("aria-hidden", "true");
      chart.append(up, tiles, across);
    } else chart.append(tiles);
    if (!table.closest("details") || table.closest("details").contains(chart)) {
      const fold = make("details", "crew-table");
      const across = make("div");
      table.before(fold);
      across.append(table);
      fold.append(make("summary", "", "Why, as a table"), across);
    }

    let width = 0;
    /** Its longest word or mark has room, and its words are not a tower. */
    const fits = ({ tile }) => {
      const wide = tile.offsetWidth;
      tile.style.width = "min-content";
      const least = tile.offsetWidth;
      tile.style.width = "";
      return least <= wide && isLow(tile);
    };
    const isLow = (tile) => tile.clientHeight <= ${LINES_MAX} * parseFloat(getComputedStyle(tile).lineHeight) + ${PLANE_AIR};
    const lay = () => {
      if (chart.clientWidth === width || chart.clientWidth === 0) return;
      width = chart.clientWidth;
      if (isPlane) {
        chart.dataset.form = "plane";
        if (!options.every(fits)) chart.dataset.form = "lines";
        return;
      }
      const columns = figure && width >= ${FIGURES_MIN} ? columnsFor(options.length, figure.width, width) : 0;
      chart.dataset.form = columns > 1 ? "figures" : "lines";
      tiles.style.setProperty("--columns", String(columns));
    };
    lays.push({ chart, lay });
  };
  const drawCharts = () => {
    for (const table of document.querySelectorAll("table[data-inf-tradeoff]")) drawChart(table);
    addEventListener("click", ({ target }) => {
      const tile = target.closest?.(".crew-tile");
      const control = tile?.querySelector('[type="radio"], [type="checkbox"]');
      // A press on the option's own words is the browser's to follow.
      if (!control || control.disabled || target.closest("label, a, input, textarea, button, summary")) return;
      control.click();
      control.focus({ preventScroll: true });
    });
  };
`;

export const OPTIONS_CHART = `
  .crew-chart { flex: 1 0 100%; grid-column: 1 / -1; min-width: 0; margin: 0 0 var(--space-2); }
  .crew-chart:last-child { margin-bottom: 0; }
  .crew-table + .crew-chart { margin-top: var(--space-2); }
  .crew-axis { color: var(--text-muted); font-size: var(--fs-xs); line-height: 16px; }
  .crew-across { text-align: end; }

  .crew-tile { min-width: 0; border: 1px solid var(--border); border-radius: var(--radius-md); background: var(--panel-raised); color: var(--text); cursor: pointer; }
  html:not([data-crew-locked]) .crew-tile:hover { border-color: var(--border-strong); }
  .crew-tile:has(:checked), html:not([data-crew-locked]) .crew-tile:has(:checked):hover { border-color: var(--accent); background: var(--accent-soft); }
  .crew-tile:has(:is([type="radio"], [type="checkbox"]):focus-visible) { outline: 2px solid var(--focus-ring); outline-offset: 1px; }
  [data-crew-locked] .crew-tile { cursor: default; }
  [data-crew-picks] .crew-tile:not(:has(:checked)) { opacity: 0.6; }
  .crew-tile > :is(p, li, div):not(.crew-levels) { margin: 0; list-style: none; }
  .crew-tile .crew-option { display: block; margin: 0; border: 0; padding: var(--crew-air) var(--crew-end) var(--crew-air) var(--crew-start); }
  /* The ring, the tint and the fading are the tile's. */
  .crew-tile .crew-option { outline: none !important; background: none !important; opacity: 1 !important; }
  .crew-tile .crew-option :is([type="radio"], [type="checkbox"]) { float: inline-start; }
  /* More an author wrote on an option stands under its words. */
  .crew-tile :has(> .crew-option) { padding: 0 var(--crew-end) var(--crew-air) var(--crew-start); }
  .crew-tile :has(> .crew-option) > .crew-option { margin: 0 calc(-1 * var(--crew-end)) calc(-1 * var(--crew-air)) calc(-1 * var(--crew-start)); }
  :is(ul, ol):has(> .crew-chart) { padding: 0; list-style: none; }

  /* The plane, and the figures. */
  :is([data-form="plane"], [data-form="figures"]) .crew-tile { --crew-air: 4px; --crew-start: 25px; --crew-end: 7px; font-size: var(--fs-sm); line-height: 18px; }
  :is([data-form="plane"], [data-form="figures"]) .crew-option :is([type="radio"], [type="checkbox"]) { width: 12px; height: 12px; margin: 3px 0 0 -18px; }
  :is([data-form="plane"], [data-form="figures"]) .crew-option [type="radio"]:checked { border-width: 4px; }
  :is([data-form="plane"], [data-form="figures"]) .crew-levels { display: none; }

  [data-form="plane"] > .crew-tiles { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); margin: var(--space-1) 0; border: solid var(--border-strong); border-width: 0 0 1px 1px; }
  .crew-cell { min-height: 52px; border: dashed var(--border); border-width: 1px 1px 0 0; }
  [data-form="plane"] .crew-tile { align-self: center; margin: 6px 5px 5px; overflow-wrap: normal; }
  @media (max-width: 420px) {
    [data-form="plane"] .crew-tile { --crew-start: 21px; --crew-end: 3px; margin: 4px 4px 3px 3px; }
    [data-form="plane"] .crew-option :is([type="radio"], [type="checkbox"]) { margin-left: -17px; }
    /* The longest mark is wider than the words' column: it starts under the control. */
    [data-form="plane"] label[data-crew-tag="Recommended"]::after { display: block; width: fit-content; margin: 2px 0 1px -17px; padding: 0 3px; font-size: 10px; }
  }

  [data-form="figures"] > .crew-tiles { display: grid; grid-template-columns: repeat(var(--columns), minmax(0, 1fr)); gap: ${TILE_GAP}px; }
  [data-form="figures"] .crew-tile { padding: var(--space-2) 0 var(--space-1); }
  .crew-figure { display: none; }
  [data-form="figures"] .crew-figure { display: block; margin: 0 auto; }
  .crew-figure .crew-grid { fill: none; stroke: var(--border); }
  .crew-figure .crew-shape { fill: var(--accent-soft); stroke: var(--accent); stroke-width: 1.5; stroke-linejoin: round; }
  .crew-tile:has(:checked) .crew-grid { stroke: var(--border-strong); }
  .crew-tile:has(:checked) .crew-shape { fill: var(--accent-tint-strong); }
  .crew-figure text { fill: var(--text-muted); font-size: 11px; }
  .crew-tile:has(:checked) .crew-figure text { fill: var(--muted-on-tint); }
  /* Neither is a part of its own to a comment. */
  .crew-figure, .crew-levels { pointer-events: none; }

  /* Each option over the whole width, its levels under its words. */
  [data-form="lines"] :is(.crew-axis, .crew-cell) { display: none; }
  [data-form="lines"] .crew-tile { --crew-air: 7px; --crew-start: 39px; --crew-end: var(--space-3); }
  [data-form="lines"] .crew-option :is([type="radio"], [type="checkbox"]) { margin: 2px 0 0 -28px; }
  [data-form="lines"] .crew-tile + .crew-tile { margin-top: var(--space-2); }
  .crew-levels { display: grid; grid-template-columns: fit-content(70%) max-content; align-items: center; gap: 2px var(--space-3); margin: -3px var(--space-3) 9px 39px; color: var(--text-muted); font-size: var(--fs-xs); line-height: 16px; }
  .crew-tile:has(:checked) .crew-levels { color: var(--muted-on-tint); }
  .crew-level { display: flex; gap: 2px; }
  .crew-level > i { width: 18px; height: 4px; border-radius: 1px; background: var(--border); }
  .crew-tile:has(:checked) .crew-level > i { background: var(--border-strong); }
  .crew-level > .crew-on { background: var(--text-muted); }
  .crew-tile:has(:checked) .crew-level > .crew-on { background: var(--accent); }

  /* The author's table stays, one press away. */
  details.crew-table { margin: var(--space-2) 0 0; padding: 0; border: 0; }
  .crew-table > summary { width: fit-content; color: var(--text-muted); font-size: var(--fs-sm); font-weight: var(--fw-normal); }
  .crew-table > summary:hover { color: var(--text); }
  .crew-table > div { overflow-x: auto; }
  .crew-table table { margin: 0; font-size: var(--fs-sm); line-height: 18px; }
  .crew-table :is(th, td) { padding: 5px var(--space-2) 5px 0; }
  [data-inf-tradeoff] [data-inf-level]::before { display: block; color: var(--text-faint); font-size: var(--fs-xs); line-height: 16px; }
  [data-inf-tradeoff] [data-inf-level="high" i]::before { content: "High"; }
  [data-inf-tradeoff] [data-inf-level="medium" i]::before { content: "Medium"; }
  [data-inf-tradeoff] [data-inf-level="low" i]::before { content: "Low"; }
`;
