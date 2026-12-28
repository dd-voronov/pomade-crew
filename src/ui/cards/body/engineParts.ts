// How the parts of a card look that an engine draws by itself: the foot of a merge card, a plan's chart and steps, what a
// button sends where a project lives, and the asks of one card. Infinitary's rules
// (`src/renderer/src/plugins/frames/frameStylesheet.ts`, MIT: LICENSE beside this file) for the engine's classes, on the
// token names `style.ts` maps.

export const ENGINE_PARTS = `
  .inf-quote-k { display: block; font-size: var(--text-xs); color: var(--fg-3); text-transform: uppercase; margin-bottom: 2px; }
  .inf-facts { display: flex; flex-wrap: wrap; gap: var(--space-2) var(--space-4); }
  * + .inf-facts { border-top: 1px solid var(--line-1); padding-top: var(--space-2); margin: var(--space-3) 0 0; }
  .inf-fact { display: flex; flex-direction: column; min-width: 0; max-width: 100%; }
  .inf-fact-k { font-size: var(--text-xs); color: var(--fg-3); text-transform: uppercase; white-space: nowrap; }
  .inf-fact-v { font-size: var(--text-sm); color: var(--fg-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .inf-fact-v a { text-decoration: none; }
  .inf-fact-v a:hover { text-decoration: underline; }
  .inf-fact[data-fact="batch"] .inf-fact-v { white-space: normal; overflow-wrap: anywhere; }
  .inf-facts > .inf-check-verdict { flex-basis: 100%; min-width: 0; margin: 0; padding: 0; border: 0; font-size: var(--text-sm); }
  .inf-check-verdict summary { overflow-wrap: anywhere; }
  .inf-check-verdict summary > span:last-child { color: var(--fg-2); }
  .inf-check-evidence { white-space: pre-wrap; overflow-wrap: anywhere; color: var(--fg-3); }
  .inf-facts > .inf-check-outside { flex-basis: 100%; min-width: 0; margin: calc(-1 * var(--space-1)) 0 0; font-size: var(--text-sm); color: var(--fg-2); overflow-wrap: anywhere; }
  .inf-facts > .inf-merge-closes { flex-basis: 100%; min-width: 0; margin: 0; font-size: var(--text-sm); color: var(--fg-2); }
  .inf-facts > .inf-foot-line { flex-basis: 100%; min-width: 0; max-width: none; margin: 0; display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--space-1) var(--space-5); }
  .inf-foot-states { flex: 1 1 auto; display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--space-1) var(--space-5); min-width: 0; }
  .inf-foot-state { box-sizing: content-box; max-width: 100%; overflow: hidden; text-overflow: ellipsis; padding: 0 3px; margin: 0 -3px; font-size: var(--text-sm); color: var(--fg-2); white-space: nowrap; border-radius: var(--radius-s); }
  .inf-foot-state[data-level="problem"], .inf-foot-state[data-level="warn"] { color: var(--fg-1); font-weight: 500; }
  .inf-foot-state .inf-fact-dot { margin-inline-end: 6px; }
  .inf-foot-alone .inf-foot-v { display: inline-block; }
  .inf-foot-alone .inf-foot-v::first-letter { text-transform: uppercase; }
  .inf-foot-age { font-weight: 400; color: var(--fg-3); }
  .inf-foot-line a, .inf-foot-why a { text-decoration: none; }
  .inf-foot-line a:hover, .inf-foot-why a:hover { text-decoration: underline; }
  .inf-foot-rest { display: none; order: 1; flex: none; width: 0; min-width: 100%; font-size: var(--text-xs); color: var(--fg-3); overflow-wrap: anywhere; }
  .inf-foot-state:focus-visible + .inf-foot-rest, .inf-foot-state:has(:focus-visible) + .inf-foot-rest { display: block; }
  .inf-foot-ref { min-width: 0; max-width: 100%; display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px var(--space-4); font-family: var(--font-mono); font-size: var(--text-xs); color: var(--fg-3); white-space: nowrap; }
  .inf-foot-ref > span { max-width: 100%; overflow: hidden; text-overflow: ellipsis; }
  .inf-facts > .inf-foot-needs { flex-basis: 100%; min-width: 0; display: grid; gap: 6px; padding-inline-start: var(--space-4); }
  .inf-foot-why { margin: 0; font-size: var(--text-sm); color: var(--fg-2); max-width: 76ch; overflow-wrap: anywhere; }
  .inf-foot-why a { white-space: nowrap; }
  .inf-foot-needs > .inf-check-verdict { min-width: 0; max-width: none; margin: 0; padding: 0; border: 0; font-size: var(--text-sm); }
  .inf-foot-needs > details.inf-check-verdict > summary { max-width: none; border-radius: var(--radius-s); display: grid; grid-template-columns: auto max-content minmax(0, 1fr); align-items: center; gap: var(--space-2); font-weight: 400; padding: 0 var(--space-1); margin: 0 calc(-1 * var(--space-1)); }
  .inf-foot-needs > details.inf-check-verdict[open] > summary { margin-bottom: var(--space-1); }
  .inf-foot-needs > p.inf-check-verdict { display: grid; grid-template-columns: max-content minmax(0, 1fr); align-items: center; gap: var(--space-2); padding-inline-start: 13px; }
  .inf-foot-needs .inf-check-v { color: var(--fg-1); white-space: nowrap; }
  .inf-foot-needs .inf-check-verdict .inf-check-name { min-width: 0; font-size: var(--text-xs); color: var(--fg-3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .inf-foot-needs details.inf-check-verdict[open] .inf-check-name { white-space: normal; overflow-wrap: anywhere; }
  .inf-foot-needs .inf-check-evidence { margin: 0; margin-inline-start: 13px; color: var(--fg-2); max-width: 76ch; }
  .inf-foot-needs > .inf-check-outside { min-width: 0; margin: -2px 0 0; margin-inline-start: 13px; font-size: var(--text-sm); color: var(--fg-2); max-width: 76ch; overflow-wrap: anywhere; }
  .inf-followups { margin: var(--space-3) 0 0; }
  .inf-followups-k { font-size: var(--text-xs); color: var(--fg-3); text-transform: uppercase; margin-bottom: 2px; }
  .inf-followup { display: flex; flex-wrap: wrap; align-items: baseline; column-gap: var(--space-2); font-size: var(--text-sm); line-height: 1.8; }
  .inf-followup-key { flex: none; font-family: var(--font-mono); font-size: var(--text-xs); color: var(--fg-3); }
  .inf-followup-title { flex: 1 1 0; min-width: 8em; color: var(--fg-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .inf-followup-word { margin-inline-start: auto; text-align: end; color: var(--fg-3); }
  .inf-followup[data-followup="hold"] .inf-followup-word { color: var(--warning-text); }
  .inf-plan-parts { margin: var(--space-4) 0; }
  .inf-plan-parts-k { font-weight: var(--fw-semibold); color: var(--fg-1); }
  .inf-plan-parts ol:not(.inf-gantt-rows) { list-style: none; margin: var(--space-2) 0 0; padding: 0; }
  .inf-plan-parts ol:not(.inf-gantt-rows) > li { display: grid; grid-template-columns: auto minmax(0, 1fr); column-gap: var(--space-2); align-items: baseline; }
  .inf-plan-parts ol:not(.inf-gantt-rows) > li + li { margin-top: var(--space-2); }
  .inf-plan-part-n { font-size: var(--text-sm); line-height: 20px; }
  .inf-gantt-rows { list-style: none; max-width: none; margin: 0 0 var(--space-1); padding: 22px 0 0; border-bottom: 1px solid var(--line-1); display: grid; grid-template-columns: auto minmax(0, 1fr) minmax(0, 0.62fr); column-gap: var(--space-3); }
  @media (max-width: 420px) { .inf-gantt-rows { grid-template-columns: auto minmax(0, 1fr) minmax(0, 0.4fr); } }
  .inf-gantt-rows > li { --inf-gantt-y: 18px; grid-column: 1 / -1; display: grid; grid-template-columns: subgrid; align-items: start; margin: 0; padding: var(--space-2) 0; }
  .inf-gantt-rows > li + li { border-top: 1px solid var(--line-1); }
  .inf-gantt-rows > li > div { min-width: 0; }
  [data-inf-plan-step] > .inf-plan-part-n { color: var(--badge-fg); }
  .inf-plan-parts strong { color: var(--fg-1); font-weight: 500; }
  .inf-gantt-rows > li > div > strong { display: block; }
  .inf-plan-parts p { margin: 0; font-size: var(--text-sm); line-height: 18px; color: var(--fg-2); }
  .inf-plan-parts ul { margin: 0; padding-inline-start: var(--space-4); font-size: var(--text-sm); color: var(--fg-2); }
  .inf-plan-parts ul > li { margin: 0; }
  .inf-plan-part-out { color: var(--fg-3); }
  /* From row to row without a break, over the space between them. */
  .inf-gantt-rows > li > .inf-gantt { position: relative; align-self: stretch; margin-block: calc(-1 * var(--space-2)); border-inline-start: 1px solid var(--accent); }
  .inf-gantt > i { position: absolute; display: block; box-sizing: border-box; }
  .inf-gantt-axis { position: absolute; inset-inline-start: 0; bottom: 100%; margin-bottom: 4px; font-size: var(--text-xs); line-height: 1.3; color: var(--badge-fg); white-space: nowrap; }
  .inf-gantt-bar { top: calc(var(--inf-gantt-y) - 5px); height: 10px; border: 1px solid var(--line-2); border-radius: var(--radius-s); background: var(--bg-3); }
  .inf-gantt-step { border-color: var(--accent); background: var(--accent-dim); }
  .inf-gantt-if { border-style: dashed; }
  .inf-gantt-tick { top: calc(var(--inf-gantt-y) - 8px); height: 16px; width: 2px; margin-inline-start: -1px; background: var(--fg-2); }
  .inf-gantt-mark { top: calc(var(--inf-gantt-y) - 5px); width: 10px; height: 10px; margin-inline-start: -5px; background: var(--fg-2); transform: rotate(45deg); }
  .inf-gantt-v { width: 0; top: 0; bottom: 0; border-inline-start: 1px dashed var(--fg-3); }
  .inf-gantt-from { top: calc(var(--inf-gantt-y) + 5px); }
  .inf-gantt-to { bottom: auto; height: var(--inf-gantt-y); }
  .inf-gantt-h { top: var(--inf-gantt-y); height: 0; border-top: 1px dashed var(--fg-3); }
  /* What the marks mean and the note on the bars go on in one line. */
  .inf-plan-parts:has(> .inf-gantt-rows), .inf-plan-parts > :has(> .inf-gantt-rows) { display: flex; flex-wrap: wrap; column-gap: var(--space-3); }
  :is(.inf-plan-parts, .inf-plan-parts > *) > :is(.inf-plan-parts-k, .inf-gantt-rows) { flex: 0 0 100%; }
  .inf-plan-parts .inf-gantt-key { display: contents; }
  .inf-plan-parts :is(.inf-gantt-key > span, .inf-gantt-note) { margin-top: var(--space-1); font-size: var(--text-xs); line-height: 18px; color: var(--fg-2); }
  .inf-gantt-key > span { display: inline-flex; align-items: center; gap: var(--space-1); }
  .inf-gantt-key i { display: inline-block; box-sizing: border-box; }
  .inf-gantt-key-wait { width: 14px; height: 0; border-top: 1px dashed var(--fg-3); }
  .inf-gantt-key-tick { width: 2px; height: 12px; background: var(--fg-2); }
  .inf-gantt-key-if { width: 18px; height: 10px; border: 1px dashed var(--line-2); border-radius: var(--radius-s); background: var(--bg-3); }
  .inf-gantt-key-outside { width: 8px; height: 8px; margin-inline: 1px; background: var(--fg-2); transform: rotate(45deg); }
  .inf-plan-steps { margin: var(--space-3) 0; padding: var(--space-2) var(--space-3); border: 1px solid var(--line-1); border-radius: var(--radius-m); color: var(--fg-2); }
  .inf-plan-steps p { margin: 0; }
  .inf-plan-steps-k { color: var(--warning-text); }
  .inf-plan-steps ul { margin: var(--space-1) 0 0; padding-inline-start: var(--space-4); }
  .inf-plan-steps li + li { margin-top: var(--space-2); }
  .inf-plan-steps li > span { color: var(--fg-1); }
  .inf-plan-parts label.inf-plan-careful { display: block; width: fit-content; margin: 6px 0 0; padding: 0 0 0 24px; border: 0; background: none; font-size: var(--text-sm); line-height: 20px; }
  .inf-plan-careful > input { margin-inline-start: -24px; }
  .inf-plan-parts .inf-plan-careful-why { padding-inline-start: 24px; }
  .inf-plan-critique { margin: var(--space-4) 0; padding: var(--space-1) var(--space-3); border-radius: var(--radius-m); background: var(--bg-2); color: var(--fg-1); font-size: var(--text-sm); }
  .crew-unseen { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .inf-fact-dot { vertical-align: -1px; margin-inline-end: var(--space-1); }
  .inf-fact-rounds { vertical-align: -1px; margin-inline-start: var(--space-2); }
  .inf-fact-held { color: var(--danger-text); margin-inline-start: var(--space-1); }
  .inf-call { margin: var(--space-3) 0 0; padding: var(--space-2) var(--space-3); border: 1px solid var(--line-1); border-radius: var(--radius-m); }
  .inf-call-k { font-size: var(--text-xs); color: var(--fg-3); text-transform: uppercase; margin-bottom: 2px; }
  .inf-call-line { font-family: var(--font-mono); font-size: var(--text-sm); color: var(--fg-1); overflow-wrap: anywhere; }
  .inf-call pre { margin: var(--space-1) 0 0; padding: var(--space-2); background: var(--bg-1); border-radius: var(--radius-s); max-height: 240px; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; }
  .inf-call ul { margin: var(--space-1) 0 0; }
  .inf-call li[data-inf-skip="check"] { color: var(--warning-text); }
  .inf-call-gap details { border: 0; padding: 0; margin: var(--space-2) 0 0; }
  .inf-call-gap fieldset label + details { margin: var(--space-1) 0 var(--space-2); margin-inline-start: var(--space-5); }
  .inf-call-gap dt { font-size: var(--text-xs); color: var(--fg-3); text-transform: uppercase; margin-top: var(--space-2); }
  .inf-call-gap dd { margin: var(--space-1) 0 0; color: var(--fg-2); }
  .inf-call-gap dd.inf-mono { color: var(--fg-1); }
  .inf-call p { margin: var(--space-1) 0 0; font-size: var(--text-sm); }
  .inf-asks { list-style: none; margin: var(--space-3) 0; padding: 0; counter-reset: inf-runs inf-out inf-all; display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--space-2); }
  .inf-ask { counter-increment: inf-runs inf-all; margin: 0; padding: var(--space-2) var(--space-3); border: 1px solid var(--line-1); border-inline-start: 3px solid var(--ok); border-radius: var(--radius-m); background: var(--bg-1); transition: opacity var(--dur-med) ease, border-color var(--dur-med) ease; }
  .inf-ask:has(input:not(:checked)) { counter-increment: inf-out inf-all; border-inline-start-color: var(--line-2); background: transparent; }
  .inf-ask-removes { border-inline-start-color: var(--warn); }
  .inf-ask-removes .inf-ask-name { color: var(--warning-text); }
  .inf-ask-head { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; column-gap: var(--space-2); row-gap: var(--space-1); min-width: 0; }
  .inf-ask-n { font-family: var(--font-mono); font-size: var(--text-xs); color: var(--fg-3); min-width: 1.2em; }
  .inf-ask-name { font-weight: 500; color: var(--fg-1); min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .inf-ask-call { white-space: normal; overflow-wrap: anywhere; }
  .inf-ask-joined { font-size: var(--text-xs); color: var(--badge-fg); background: var(--accent-dim); border-radius: var(--radius-s); padding: 0 var(--space-1); white-space: nowrap; grid-row: 2; grid-column: 2; justify-self: start; }
  .inf-ask-out { grid-row: 1; grid-column: 3; display: inline-flex; align-items: center; gap: var(--space-1); font-size: var(--text-sm); color: var(--fg-2); white-space: nowrap; cursor: pointer; }
  .inf-ask-input { box-sizing: border-box; width: 100%; max-width: none; margin: var(--space-2) 0 0; padding: var(--space-1) var(--space-2); background: var(--bg-0); border-radius: var(--radius-s); font-family: var(--font-mono); font-size: var(--text-sm); color: var(--fg-1); white-space: pre-wrap; overflow-wrap: anywhere; }
  dl.inf-ask-input { display: grid; grid-template-columns: auto minmax(0, 1fr); column-gap: var(--space-3); }
  .inf-ask-input dt { color: var(--fg-3); }
  .inf-ask-input dd { margin: 0; overflow-wrap: anywhere; }
  .inf-ask-why { margin: var(--space-1) 0 0; font-size: var(--text-sm); color: var(--fg-2); }
  .inf-ask:has(input:not(:checked)) :is(.inf-ask-name, .inf-ask-input, .inf-ask-why) { opacity: 0.45; text-decoration: line-through; text-decoration-color: var(--fg-3); }
  .inf-asks-tally { margin: 0; padding: 0 var(--space-1); font-size: var(--text-sm); color: var(--fg-2); }
  .inf-asks-tally::before { content: counter(inf-runs) attr(data-of) counter(inf-all) attr(data-ticked); white-space: pre; }
  .inf-build { margin: 0; padding: var(--space-2) var(--space-3); border: 1px solid var(--line-1); border-inline-start: 3px solid var(--accent); border-radius: var(--radius-m); background: var(--bg-1); }
  .inf-build-facts { margin: var(--space-1) 0 0; font-size: var(--text-sm); color: var(--fg-2); }
  .inf-build-choice { display: flex; flex-wrap: wrap; gap: var(--space-1) var(--space-3); margin: var(--space-2) 0 0; }
  .inf-build-choice legend { font-size: var(--text-sm); }
  .inf-build-choice label { font-size: var(--text-sm); }
  .inf-build-always { margin-top: var(--space-2); font-size: var(--text-sm); }
  .inf-asks-buttons { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: var(--space-1) var(--space-3); margin: 0 0 var(--space-2); font-size: var(--text-sm); }
  .inf-asks-buttons dt { color: var(--fg-1); font-weight: 500; }
  .inf-asks-buttons dd { margin: 0; color: var(--fg-2); }
  .inf-asks-buttons > div { display: contents; }

  /* The short options of a setting stand in one line as far as they fit. */
  fieldset > .inf-row { flex-wrap: wrap; }
  /* The box that lets an ask through stands in its row's corner, and is no option row of a question. */
  .inf-ask .inf-ask-head > .inf-ask-out { margin: 0; padding: 0; border: 0; background: none; }
  .inf-ask-head > .inf-ask-out > input { float: none; margin: 0; }
`;
