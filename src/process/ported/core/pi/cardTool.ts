import {
  LIVE_ATTACHMENT_LABEL_MAX,
} from "@shared/cards";
import { servedNumber } from "@shared/i18n/format";
import { PLAN_PART_GOAL_MAX } from "@shared/planParts";
import { TASK_BROWSER_REQUEST_MAX } from "@shared/taskBrowser";
import { SHORT_TITLE_MAX, SHORT_TITLE_WORDS, TASK_TITLE_MAX } from "@shared/taskTitle";
import { Type } from "../../../local/typebox.ts";
import { type AppToolWordsMode, appTool } from "../axi/appToolWords";
import { browserCommand } from "../browser/commandWords";
import {
  CREWMATE_EMIT_CARD_DESCRIPTION,
  FIRSTMATE_EMIT_CARD_DESCRIPTION,
} from "../prompts/cardContract";
import {
  STEP_OWN_CARD,
  STEP_SITE_FIELD,
  STEP_TERMINAL_FIELD,
  STEP_WAITS,
} from "../prompts/requiredActionWords";

/**
 * The card surface (decision D-9): a custom Pi tool through which an agent
 * emits cards - one shape, its actions carrying effects (cards/tasks/agents
 * P1). The description IS the card contract (`src/core/prompts/
 * cardContract.ts`, contract v2.0) plus the caller's role addendum, and the
 * crewmate's tool is one entry of the crewmate tool spec
 * (`../session/tools.ts`) that both runtimes generate their tool from, so
 * the two cannot drift.
 *
 * Trap to respect: Pi's `tools` allowlist gates custom tools too - the
 * session must list "emit_card" or the tool is silently disabled.
 */

export const EMIT_CARD_TOOL_NAME = "emit_card";
export const CLOSE_CARD_TOOL_NAME = "close_card";

export function closeCardToolDescription(mode?: AppToolWordsMode): string {
  return [
    `Withdraw a card of YOUR OWN that is no longer valid or necessary, by the id ${appTool("emit_card", mode)} returned.`,
    "Never withdraw a note emitted as this turn's answer.",
    "Close a decision only when the choice no longer applies, as obsolete, never to answer for the captain.",
    // Someone else's card is said by close_card's own refusal, which names
    // revising it or replying on it (docs/card-threads.md, "Shared cards").
  ].join(" ");
}


/** The crewmate's emit_card description: the contract plus the merge card. */
export const EMIT_CARD_TOOL_DESCRIPTION = CREWMATE_EMIT_CARD_DESCRIPTION;

/**
 * The Firstmate persona's emit_card description: the contract plus attach
 * first (task-system P1) and steer-not-answer (WI-12). A crewmate's cards
 * attach to its own task by construction, so its description stays without
 * them, and so does its schema.
 */
export const FIRSTMATE_EMIT_CARD_TOOL_DESCRIPTION = FIRSTMATE_EMIT_CARD_DESCRIPTION;


/**
 * The first mate's card is never a plan card: it declares no parts or plan
 * steps a prerequisite could name, the host refuses a step's `when` there and
 * reads no `now`, so its copy leaves those words out (docs/orchestrator-contract.md,
 * "The fixed-context budget"). The terminal and site fields, a step's waits
 * and its own card are its required-actions guide's (`requiredActionWords.ts`).
 * Every other word is the crewmate's.
 */
export function requiredActionsDescription(role: EmitCardRole): string {
  const crewmate = role === "crewmate";
  // i18n-exempt: a tool description served to the first mate and its crew
  const declaring = crewmate
    ? `, ${STEP_TERMINAL_FIELD}, ${STEP_SITE_FIELD}, and on a plan card's step only, when? {question, values}. ${STEP_WAITS} Merge never performs them; only the captain can. ${STEP_OWN_CARD}`
    : ". Optional terminal and site fields, a step's wait and its own card: the required-actions guide. Merge never performs them; only the captain can.";
  // i18n-exempt: a tool description served to the first mate and its crew
  return `Required on merge cards, [] when none. Display-only obligations: id (stable kebab-case), optional sharedId (explicitly shared outstanding action), target, title (imperative), consequence, instructions (list), whyOnlyYou (one line, at most 100 characters, naming what the crew lacks), criterion, prerequisites (task keys${crewmate ? ", or a plan card's part or step ids" : ""}, [] when none), completion (manual with label, device-version with deviceId and minVersion, or terminal)${declaring} Check available access and tools first, and whether the criterion already holds: declare no step already done. Declare only the captain's own part, such as a device in hand, a payment or a click only they can make, and ask for consent, not manual work, when consent is all you lack. Crew work goes in the story's afterMerge, website work a task's browser can do included: that task's browser asks for the sign-in it needs, so the sign-in is never declared. For crew work an open task already does, name that task's key in your report instead of declaring it or listing it in afterMerge; a captain step another task also needs is still declared, with that step's sharedId.${crewmate ? " A plan card declares its steps only the captain can give the same way, which wait for approval, not a merge; a crewmate's step with now: true on a card without a merge goes up on its own card at once instead, such as an administrator command a look needs before any approval." : ""} The first mate may declare immediately required actions on a non-merge card.`;
}


export type EmitCardRole = "crewmate" | "firstmate";


/**
 * The yes the app keeps (INF-3170 piece 2): a top-level parameter, so a
 * Claude crewmate reads it whole.
 */
export const ALLOWS_PARAM =
  "Mark the yes action of a consent ask: action names an ordinary action with no effect, covers says what a yes allows, as the card asks it. The captain's own click on it is recorded and served as already allowed to later turns of this task, its reviewer, a stronger-model retry and a takeover of its work, so none asks again. gate, for a call the action gate stopped, names the action key its refusal gave: the app shows the captain that exact call and its yes lets it run once; a key the gate has not stopped on this task is refused.";

/**
 * The standing yes beside a kept write's send (docs/forge.md, "A yes that
 * still stands"): a top-level parameter, so a Claude crewmate reads it
 * whole. When to offer it is the crewmate's judgment; the host checks only
 * that the card sends one kept write where the project lives.
 */
export function standingParam(mode?: AppToolWordsMode): string {
  // i18n-exempt: a tool description served to a crewmate
  return `Only on a card asking to send one write kept by ${appTool("github_write", mode)} on your project, with at most one other action: the host adds another button, Yes, and make it standing, beside its send. Offer it when the task record, the rule's notes or your Already allowed list show the captain approved this same kind of write before. covers is the standing direction in the captain's voice, naming the kind of write and where, such as: Post replies to reporters on this project's issues. That click sends this write and asks the first mate to keep covers as a project direction heard from this card, so later writes it covers go with no card, naming it as ${appTool("github_write", mode)} allowance.`;
}

/**
 * The summary of what changed since the captain's last merge card
 * (INF-3715): a top-level parameter, so a Claude crewmate reads it whole.
 * It says what the summary is for and who reads it, and leaves the words to
 * the crewmate: no sections, length or required items.
 */
export const SINCE_SEEN_PARAM =
  "If the captain saw an earlier merge card, summarize changes since in your words. Only the captain reads it.";

/**
 * The saved-story rule, said once (INF-416 piece J). A top-level parameter,
 * so a Claude crewmate reads it whole. The prompt, the brief and the other
 * tools do not restate it.
 */
export function savedStoryRule(mode?: AppToolWordsMode): string {
  return [
    `The saved-story rule, said once: every branch and local-only change uses ${appTool("prepare_change", mode)}'s story (${appTool("show_merge_card", mode)} prepares, publishes and shows it; the rest applies where it is not served).`,
    `Pass the current revision as presentation here and to ${appTool("open_change", mode)} with its saved title and one merge action (no body, body_file, risk or required_actions; autonomy on merges from it). A host-identified upstream contribution shows its published presentation as a note without actions.`,
    `Local-only skips ${appTool("open_change", mode)}: prepare then show. Other branches publish with ${appTool("open_change", mode)}; host uses it at green.`,
    "After a push, show the same presentation (host republishes at that version). Changed words or a later local-only/plain-branch commit need a new revision (same base/title, updated verification) published before the card.",
    "After the merge click, a same-version story revision keeps approval: publish it without another merge card; only another commit needs one.",
  ].join(" ");
}


/**
 * Files for the captain on a crewmate's card (docs/card-authoring.md, "Files
 * for the captain"). A top-level parameter, so a Claude crewmate reads it whole.
 */
export const CARD_FILES_PARAM = [
  "Files for the captain to open, edit, attach or send (absolute or working-copy-relative paths, <=1 GB each); app keeps copies and Save moves them to Downloads.",
  "Never give a path instead (least of all on another computer or in temp/evidence folders). A revision's list replaces the card's.",
  // i18n-exempt: a parameter description served only to the crewmate's model
  "A merge card's files go in its story's files instead.",
].join(" ");


/**
 * docs/task-graph.md, "An approved plan's chain". The careful-tick sentence
 * repeats the card contract's rule for plan cards because, in the plan-chain
 * evaluation, planners that read a plan-card rule only in the card contract
 * missed it on every two-part card; emit_card refuses a careful question
 * written in the body all the same (`carefulAskRefusal`).
 */
export const PLAN_PARTS_DESCRIPTION = `Only on an answer task's plan card: the tasks its approval files, each {id (kebab-case), title (at most ${TASK_TITLE_MAX} characters), short_title (its name in at most ${SHORT_TITLE_WORDS} words and ${SHORT_TITLE_MAX} characters, in the title's language), goal (at most ${servedNumber(PLAN_PART_GOAL_MAX)} characters), repo? (project name, the plan's own when absent), kind (what it delivers: implement, fix or chore ships a change through its project's delivery; research, reproduce, retrieval or plan, a read-only plan of its own, finds something out, changes nothing and opens no pull request), when? {question, values}: filed only when the captain's answer holds one, review? (why you recommend a careful review of it), needs: [{on: a part id, step id or task key, moment: approved (default: it needs that work's code, files or output) or merged (only when something outside its working copy must see that work merged or released), why: what must see it, required with merged}], [] when none, waits_for?: {integration, event, filter?, why: a few words read after Waiting for, such as the runtime library's 1.8.0 release}: an outside event as an Automation rule names it, such as another project's release, which the part also waits for, moment?: tag with moment_tag?: a tag name expression, such as ^v[0-9], as update_task sets them: it starts only once a tag, matching moment_tag when given, holds the work it needs merged}. A step's prerequisites may name part ids. The app draws a careful review tick on each change part's row, one part included, ticked for a part with a review; an answer part takes no review and no merged need on it; the body asks no careful question. The first mate's one start_plan files them all.`;


/**
 * The browser button, on the emit_card of a crewmate whose task has its own
 * browser (docs/task-browser.md, "From a card"); every other crewmate's
 * schema, and the Firstmate's, go without it. Its rules ride its own
 * description, which a Claude model reads.
 */
export const BROWSER_BUTTON_DESCRIPTION = [
  `Optional: label (<=${LIVE_ATTACHMENT_LABEL_MAX} chars) for a button under the card opening this task's browser to watch.`,
  "It never answers or closes the card.",
  `Needs a browser opened with ${browserCommand("open <url>")} (reopens if stopped); for a local server, pass --start '<command>' --within <seconds> (wakes you once on failure).`,
].join(" ");

/**
 * The page a crewmate's browser button opens from its task's project
 * (docs/task-browser.md, "A page from the project"). Its rules ride its own
 * description, which a Claude model reads.
 */
export const BROWSER_PAGE_DESCRIPTION = [
  "Optional (only beside browser_button): project .html/.htm working-copy-relative path (no .. or symlink) opened by the button.",
  "Serves only project files (opens current file or says missing); needs no open browser; never beside browser_handoff.",
].join(" ");

/** The label the request's description gives as its example of the captain's step to sign in. */
export const BROWSER_SIGN_IN_STEP = "Open browser and sign in";

/**
 * The request for the captain to take over the browser, on the same
 * crewmate's emit_card (docs/task-browser.md, "Asking for help"). Its rules
 * ride the top-level description, which a Claude model reads.
 */
export const BROWSER_HANDOFF_DESCRIPTION = [
  "Optional: ask the captain to take over this task's browser for what only a person should do - a sign-in, a code, a payment - never in a card reply.",
  `Give site (host), reason (why) and after (next step), each <=${TASK_BROWSER_REQUEST_MAX} chars.`,
  `A hand-off is a decision naming site and why, with exactly one action whose effect is { kind: "open", target: "browser" }, labeled as their step such as ${BROWSER_SIGN_IN_STEP}, beside one such as Leave waiting.`,
  "The app pauses your browser until control returns (resuming you once, earlier refs gone); put steps and values to copy in the body.",
  // i18n-exempt: served to a crewmate; a link pasted in the address field is kept nowhere (docs/task-browser.md, "Typing an address").
  "While the captain holds the browser they can type or paste an address there, so never ask for a link in a reply.",
  `Returning control gives the signed-in site, never permission to buy, pay or submit something that matters; ${browserCommand("stop")} withdraws a waiting request.`,
  // What a purchase review names lives in the browser's home view and the
  // help of the commands that press (`BROWSER_RULES.review`), read when the
  // work reaches a purchase; this keeps who makes it (INF-6570's budget card).
  "A purchase, booking or other submission that commits the captain is the captain's to make: prepare it up to its last step and ask here, with the card as its review; your browser's home view says what a review names.",
].join(" ");

/**
 * The handoff's sign-in mark (docs/task-browser.md, "Signed-in sites"): the
 * captain's Take control opens the site in the computer's kept profile, so
 * the sign-in stays there for later tasks under the captain's rule. Its
 * rules ride its own top-level description, which a Claude model reads.
 */
export const BROWSER_SIGN_IN_DESCRIPTION = [
  "Optional, only beside browser_handoff: true whenever the captain will sign in to the site or create an account there.",
  "The captain's Take control then opens the site in this computer's kept browser profile, where the sign-in stays for later tasks under the captain's rule.",
  "Never for a code, a payment or a review alone.",
].join(" ");


// The tools this file declares, as data: each one's name, label, description and parameters as
// upstream writes them, without the code that runs it (docs/ARCHITECTURE.md, "Tool data").
export const PORTED_TOOLS = [
  // upstream line 1559
  (mode?: AppToolWordsMode) => ({
    name: CLOSE_CARD_TOOL_NAME,
    label: "Close card",
    description: closeCardToolDescription(mode),
    parameters: Type.Object({
      card_id: Type.String(),
      reason: Type.Optional(
        Type.String({
          description:
            "Why you ended it, in one plain line; a seen card stays up, marked ended, with it",
        }),
      ),
    }),
  }),
];
