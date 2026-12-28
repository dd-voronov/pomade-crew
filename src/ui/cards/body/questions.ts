// The part of the bridge that reads a body's questions: its plain form controls, by their `name`. What counts
// as an answer, a default, a write-in and a change follows Infinitary (`src/shared/plugins/frameFormScript.ts`
// and `frameTagScript.ts`, MIT: LICENSE beside this file).
//
// - A question with a control marked `required` must be answered. Its `data-inf-recommended` option is tagged
//   "Recommended" and picks nothing.
// - A question that is not required and marks an option may be skipped: the option is its "Default", drawn as
//   a hollow ring while the question is untouched, and is sent marked `skipped`.
// - The ticks of a careful review that an engine puts on a plan's parts are one question. Those it recommends are ticked
//   already, and tagged so.
// - `data-inf-current` tags what is in place already, "As built". It never joins the answer.
// - A `data-inf-write-in` option opens a field of its own while it is picked. Its words are the answer's
//   `written`; the option itself is never a value.

/** The most a user may write in a question's own field, Infinitary's; the kit refuses an answer with more than 4000. */
const WRITTEN_MAX = 500;

/** How long the question an arrow went to is marked. */
const MARKED_MS = 1600;
/** What is seen over and under it, in pixels. */
const HERE_AIR = 8;

/** Spliced into the bridge, where it reads `root`, `send`, `reveal` and `locked`. */
export const QUESTIONS_SCRIPT = `
  const touched = new Set();
  const fields = new Map();
  const kindOf = (control) => {
    if (control.tagName === "SELECT") return "select";
    if (control.tagName === "TEXTAREA") return "text";
    const type = (control.getAttribute("type") || "text").toLowerCase();
    if (["radio", "checkbox", "hidden"].includes(type)) return type;
    return ["submit", "button", "reset", "image", "file"].includes(type) ? "" : "text";
  };
  const wordsOf = (node) => (node?.textContent || "").replace(/\\s+/g, " ").trim().slice(0, 500);
  const labelOf = (control) => [...(control.labels || [])].map(wordsOf).join(" ").trim();
  const isMarked = ({ element }) => element.hasAttribute("data-inf-recommended");
  const isWriteIn = ({ element }) => element.hasAttribute("data-inf-write-in");

  /** The options of a control: itself when it is a radio or a checkbox, a select's own. */
  const optionsOf = (control) => {
    const kind = kindOf(control);
    if (kind === "select") return [...control.options].map((element) => ({ element, control, value: element.value, label: wordsOf(element), picked: element.selected, preset: element.defaultSelected }));
    if (kind === "radio" || kind === "checkbox") return [{ element: control, control, value: control.value, label: labelOf(control), picked: control.checked, preset: control.defaultChecked }];
    return [];
  };
  const pick = ({ element }, on) => { if (element.tagName === "OPTION") element.selected = on; else element.checked = on; };

  /** The questions in the body's order. A control that is off asks nothing. */
  const questions = () => {
    const byName = new Map();
    for (const control of document.querySelectorAll("input[name], select[name], textarea[name]")) {
      if (!control.name || !kindOf(control) || (!locked && control.matches(":disabled"))) continue;
      const question = byName.get(control.name) || { name: control.name, controls: [], required: false };
      question.controls.push(control);
      question.required ||= control.required;
      byName.set(control.name, question);
    }
    return [...byName.values()].map((question) => ({ ...question, options: question.controls.flatMap(optionsOf) }));
  };
  /** The ticks an engine puts on a plan's parts. */
  const isTicks = ({ controls }) => controls.every((control) => control.closest(".inf-plan-careful"));
  const maySkip = (question) => !question.required && question.options.some(isMarked);
  const isSkipped = (question) => maySkip(question) && !touched.has(question.name) && !question.options.some((option) => option.picked && (option.value !== "" || isWriteIn(option)));

  /** What the card proposes: the marked options, else those written as picked, else what a select opens on. */
  const proposedOf = ({ options }) => {
    const offered = options.filter((option) => !isWriteIn(option));
    const marked = offered.some(isMarked);
    const proposed = offered.filter((option) => (marked ? isMarked(option) : option.preset));
    const first = options[0];
    if (proposed.length === 0 && first?.element.tagName === "OPTION" && !first.control.multiple && !isWriteIn(first)) proposed.push(first);
    return proposed.filter(({ value }) => value !== "");
  };

  const answerOf = (question) => {
    const { name, controls, options } = question;
    const proposed = proposedOf(question);
    const labelled = (chosen) => ({ values: chosen.map(({ value }) => value), labels: chosen.map(({ value, label }) => label || value) });
    if (isSkipped(question)) return { name, ...labelled(proposed), changed: false, skipped: true };
    const row = options.find((option) => option.picked && isWriteIn(option));
    const written = row ? fields.get(row.element).value.trim() : "";
    const { values, labels } = labelled(options.filter((option) => option.picked && option.value !== "" && !isWriteIn(option)));
    const before = proposed.map(({ value }) => value);
    for (const control of controls) {
      if (!["text", "hidden"].includes(kindOf(control))) continue;
      if (control.defaultValue) before.push(control.defaultValue);
      if (control.value) { values.push(control.value); labels.push(""); }
    }
    // Where the card only recommends, a question left alone is not a change; a set of ticks emptied by hand is.
    const chose = !options.some(isMarked) || values.length > 0 || (touched.has(name) && controls.some((control) => kindOf(control) === "checkbox"));
    const changed = written !== "" || (chose && JSON.stringify([...values].sort()) !== JSON.stringify(before.sort()));
    return { name, values, ...(labels.some(Boolean) ? { labels } : {}), changed, ...(written ? { written } : {}) };
  };
  const isAnswered = (answer) => !answer.skipped && (answer.values.length > 0 || answer.written !== undefined);
  const unanswered = () => questions().filter((question) => question.required && !isAnswered(answerOf(question)));
  /** What the user goes through: neither a value the card brings along nor the ticks, which have their answer. */
  const asked = () => questions().filter((question) => !isTicks(question) && question.controls.some((control) => kindOf(control) !== "hidden"));
  const report = (seq) => {
    const given = asked().map(answerOf);
    const counts = { all: given.length, picked: given.filter(isAnswered).length, defaults: given.filter(({ skipped }) => skipped).length };
    send({ type: "answers", answers: questions().map(answerOf), unanswered: unanswered().length, counts, ...(seq === undefined ? {} : { seq }) });
  };

  const legendOf = (control) => wordsOf(control.closest("fieldset")?.querySelector(":scope > legend"));
  /** The marks that stay as they are, and the field of each write-in option. */
  const dressOnce = () => {
    for (const question of questions()) {
      const word = maySkip(question) && !isTicks(question) ? "Default" : "Recommended";
      for (const option of question.options) {
        const { element, control } = option;
        if (element === control) {
          for (const label of control.labels) {
            if (isMarked(option)) {
              label.dataset.crewTag = word;
              label.append(Object.assign(document.createElement("span"), { className: "crew-gap", textContent: " " }));
            }
            if (element.hasAttribute("data-inf-current")) label.dataset.crewCurrent = "";
          }
        }
        if (!isWriteIn(option) || locked) continue;
        const field = document.createElement("textarea");
        field.className = "crew-write-in";
        field.rows = 1;
        field.maxLength = ${WRITTEN_MAX};
        field.placeholder = "Say what you want instead";
        const asked = legendOf(control) || (element === control ? "" : labelOf(control));
        field.setAttribute("aria-label", asked ? "Your own answer to: " + asked : "Your own answer");
        field.hidden = true;
        fields.set(element, field);
        (element === control ? control.closest("label") || control.labels[0] || control : control).after(field);
      }
      for (const select of question.controls.filter((control) => kindOf(control) === "select")) {
        for (const [mark, lead] of [["data-inf-recommended", word], ["data-inf-current", "As built"]]) {
          const marked = [...select.options].filter((option) => option.hasAttribute(mark));
          if (marked.length === 0) continue;
          const line = document.createElement("span");
          line.className = "crew-select-mark";
          line.textContent = lead + ": " + marked.map(wordsOf).join(", ");
          select.after(line);
        }
      }
    }
  };
  /** The marks that follow what is picked. */
  const dress = () => {
    if (locked) return;
    for (const question of questions()) {
      const skipped = isSkipped(question);
      for (const option of question.options) {
        option.element.toggleAttribute("data-crew-default", skipped && isMarked(option));
        const field = fields.get(option.element);
        if (field) field.hidden = !option.picked;
      }
      if (!question.required || isAnswered(answerOf(question))) holderOf(question).removeAttribute("data-crew-wanted");
    }
  };
  const holderOf = ({ controls: [control] }) => control.closest("fieldset") || control.labels?.[0] || control;

  /** Puts answers given before into the questions that still have the same name and options. */
  const fill = (answers) => {
    const byName = new Map(questions().map((question) => [question.name, question]));
    for (const { name, values, written, changed, skipped } of answers) {
      const question = byName.get(name);
      // A skipped question is shown as untouched while it can still be answered.
      if (!question || (skipped && !locked)) continue;
      const { options, controls } = question;
      const texts = controls.filter((control) => ["text", "hidden"].includes(kindOf(control)));
      if (!locked && !changed && options.length === 0) continue;
      const row = written ? options.find(isWriteIn) : undefined;
      const known = texts.length > 0 || options.some((option) => !isWriteIn(option) && values.includes(option.value));
      if (values.length > 0 ? !known : written && !row) continue;
      for (const option of options) pick(option, isWriteIn(option) ? option === row : values.includes(option.value));
      texts.forEach((control, index) => { control.value = values[index] || ""; });
      if (changed || values.length > 0) touched.add(name);
      if (!row) continue;
      if (!locked) { fields.get(row.element).value = written; continue; }
      const said = document.createElement("span");
      said.className = "crew-written";
      said.textContent = written;
      const label = row.element === row.control ? row.control.closest("label") : null;
      if (label) label.append(said); else row.control.after(said);
    }
    dress();
  };

  const unfold = (holder) => {
    for (let around = holder.closest("details"); around; around = around.parentElement.closest("details")) around.open = true;
  };

  /** The name of the question the user is at. */
  let here;
  let shine;
  /** Shows another question. The keyboard stays where it is, on the arrow that was pressed. */
  const step = (to) => {
    const all = asked();
    if (all.length === 0) return;
    const at = all.findIndex(({ name }) => name === here);
    const after = all.map((_, index) => all[(at + 1 + index) % all.length]);
    const next = to === "previous" ? all.at(at < 0 ? -1 : at - 1) : (to === "unpicked" && after.find((question) => !isAnswered(answerOf(question)))) || after[0];
    here = next.name;
    const holder = holderOf(next);
    for (const marked of document.querySelectorAll("[data-crew-here]")) marked.removeAttribute("data-crew-here");
    holder.setAttribute("data-crew-here", "");
    clearTimeout(shine);
    shine = setTimeout(() => holder.removeAttribute("data-crew-here"), ${MARKED_MS});
    unfold(holder);
    reveal(holder, ${HERE_AIR});
  };
  const comeTo = ({ target }) => {
    const question = asked().find(({ controls }) => controls.some((control) => control === target || [...control.options || [control]].some((option) => fields.get(option) === target)));
    if (question) here = question.name;
  };

  /** Marks the first question that still needs an answer and puts the keyboard in it. */
  const showUnanswered = () => {
    const question = unanswered()[0];
    if (!question) return;
    const holder = holderOf(question);
    holder.setAttribute("data-crew-wanted", "");
    unfold(holder);
    const row = question.options.find((option) => option.picked && isWriteIn(option));
    (row ? fields.get(row.element) : question.controls[0]).focus({ preventScroll: true });
    reveal(holder);
  };

  const changedBy = ({ target }) => {
    if (locked || !(target instanceof Element)) return;
    const question = questions().find(({ controls }) => controls.includes(target));
    if (question && !touched.has(question.name)) {
      // The first tick in a set that may be skipped joins its defaults, so none is dropped unseen.
      const alone = !question.options.some((option) => option.element !== target && option.picked);
      if (kindOf(target) === "checkbox" && target.checked && maySkip(question) && alone) question.options.filter(isMarked).forEach((option) => pick(option, true));
      touched.add(question.name);
    }
    dress();
    report();
  };
  const openWriteIn = ({ target }) => {
    const row = target.tagName === "SELECT" ? target.selectedOptions[0] : target;
    const field = fields.get(row);
    if (field && !field.hidden) field.focus();
  };
  const startQuestions = () => {
    dressOnce();
    dress();
    addEventListener("input", changedBy);
    addEventListener("change", changedBy);
    addEventListener("change", openWriteIn);
    addEventListener("focusin", comeTo);
  };
`;
