// The ratings a standing direction names, read from its words by code, and compared by code with those a crewmate gave
// its change. Infinitary has a model read them (upstream `src/core/decisions/mergeQuestion.ts`); Crew has none to ask, so
// it reads a few plain forms and takes no guess at the rest: a line that names a rating in any other way is `unclear`,
// and no work merges under it. A rating that is missing meets no limit.

import { RISK_DIMENSIONS, RISK_LEVELS, RISK_WORDS, type RiskDimension, type RiskLevel } from "../process/ported/shared/risk.ts";

export type Rating = { level: RiskLevel; why: string };
/** The ratings a change was given; one may be left out, and is then not known. */
export type Ratings = Partial<Record<RiskDimension, Rating>>;

/** Each of these ratings is `most` or lower, or the Owner is asked. */
export type Limit = { dimensions: readonly RiskDimension[]; most: "low" | "medium" };
export type RatingsRead =
  /** It names no rating. */
  | { names: "none" }
  /** It names some in words Crew does not read. `asks`: it says to ask, and of a merge or a rating. */
  | { names: "unclear"; asks: boolean }
  /** `asks`: it says when to ask the Owner, beside or in place of when not to. */
  | { names: "ratings"; asks: boolean; limits: Limit[] };

/** The forms Crew reads, for whoever words a line again. */
export const READABLE_RATINGS = '"low on everything", "low on evidence and undo", "at most medium on blast radius", "nothing high", "ask when high on novelty"';

const NAMES: Record<RiskDimension, string> = {
  blast: "blast(?: radius)?",
  behavior: "behaviou?rs?",
  undo: "undo",
  evidence: "evidence",
  sensitivity: "sensitivity",
  novelty: "novelty",
  deps: "dependenc(?:y|ies)|deps",
};
const DIMENSION = Object.values(NAMES).join("|");
const LIST = `(?:the )?(?:${DIMENSION})(?:(?:, and |, or |, | and | or )(?:the )?(?:${DIMENSION}))*`;
const ALL = "everything|all(?: of them| (?:the )?(?:seven |risk )?(?:dimensions|ratings|risks))?|every (?:dimension|rating|risk)|(?:the )?(?:whole|entire) (?:risk )?chart";
const WHAT = `(?<what>${ALL}|${LIST})`;
const ON = "(?:risk )?(?:on|for|in|across) ";
const IS = "(?: is| are)?(?: all)?(?: rated)? ";

/** What says that every rating named is at its level or lower. */
const AT_MOST: readonly [RegExp, Limit["most"]][] = [
  [new RegExp(`\\b(?:low or medium|low to medium|medium or (?:low|lower|less|below)|at most medium|no (?:higher|more) than medium|up to medium) ${ON}${WHAT}(?![\\w-])`, "g"), "medium"],
  [new RegExp(`\\b${WHAT}${IS}(?:low or medium|medium or (?:low|lower|less|below)|at most medium|no (?:higher|more) than medium)\\b`, "g"), "medium"],
  [new RegExp(`\\b(?:rated )?low ${ON}${WHAT}(?![\\w-])`, "g"), "low"],
  [new RegExp(`\\b${WHAT}${IS}low\\b(?! or)`, "g"), "low"],
  [/\bhigh on (?:nothing|none)\b/g, "medium"],
  [/\b(?:nothing|none|no (?:dimension|rating|risk))(?: is)?(?: rated)? high\b/g, "medium"],
  [/\b(?:no|without(?: any| a)?) high (?:risks?|ratings?)\b/g, "medium"],
  [/\blow risk\b/g, "low"],
];

/** What says that a rating named is above a limit: words to ask at, never to merge at. */
const ABOVE: readonly [string, Limit["most"]][] = [
  [`(?:medium or (?:high|higher|above|more)|above low|not low|higher than low) ${ON}${WHAT}(?![\\w-])`, "low"],
  [`(?:anything|any (?:dimension|rating|risk)|${WHAT})${IS}(?:medium or (?:high|higher|above|more)|above low|not low)(?![\\w-])`, "low"],
  [`(?:rated )?high ${ON}(?:anything|any (?:dimension|rating|one)|${WHAT})(?![\\w-])`, "medium"],
  [`(?:anything|any (?:dimension|rating|risk)|${WHAT})${IS}high(?![\\w-])`, "medium"],
  ["high risk(?![\\w-])", "medium"],
];
const STOPS = "(?:always )?ask|unless|except(?: when| if| for)?|never merge|(?:do not|don't) merge";

/** What says that there is no need to ask. */
const NO_ASKING = /\b(?:without (?:asking|a (?:merge )?card|my (?:word|yes|press))|no (?:need to ask|asking|(?:merge )?card)|(?:do not|don't|never|not) ask)(?: me)?\b/g;
/** Says to ask in every other case, which a limit says already. */
const ELSE_ASK = /\b(?:otherwise|else),? (?:always )?ask(?: me)?(?: first)?\b|\bask(?: me)?(?: first)? (?:otherwise|if not|in any other case)\b/g;
const ASK_UNLESS = /\bask(?: me)?(?: first)?(?: before (?:a|any|every|each|the) merge| before merging)? unless(?: it is| the change is| they are)?(?= ?%)/g;
const NAMES_RATING = new RegExp(`\\b(?:low|medium|high|higher|lower)\\b|\\brisk|\\brat(?:ed|ing|ings)\\b|\\bradar\\b|\\brisk chart\\b|\\bblast radius\\b|низк|средн|высок|риск|оценк|рейтинг`);
const NOT = /\b(?:ask|asks|asking|never|not|no|nothing|none|unless|except|but|besides|without|stop|hold|wait)\b|n't\b/;
const ASKS = /\bask(?:s|ing)?\b|\bnever merge\b|\b(?:do not|don't) merge\b|\bcheck with me\b|спр[ао]с|спрашива/;
const OF_MERGES = new RegExp(`\\bmerg|\\bland(?:s|ed|ing)?\\b|\\brisk|\\brat(?:ed|ing|ings)\\b|мерж|мёрж|влива|влить|слива|слить|риск|оценк|\\b(?:${DIMENSION})\\b`);

/** The dimensions a list names; every one for a word that stands for all, and for none named. */
function dimensionsIn(what: string | undefined): readonly RiskDimension[] {
  if (what === undefined || new RegExp(`^(?:${ALL})$`).test(what)) return RISK_DIMENSIONS;
  return RISK_DIMENSIONS.filter((name) => new RegExp(`\\b(?:${NAMES[name]})\\b`).test(what));
}

const plain = (text: string): string => text.toLowerCase().replaceAll("’", "'").replaceAll("-", " ").replace(/[*_`"“”]/g, "").replace(/\s+/g, " ");

/** Words that keep a thing for the Owner, or for later. */
const KEEPS = /\b(?:wait|hold|never|not|only|unless|until|myself|approv\w*|my (?:word|yes|press|review|ok|okay|call|decision))\b|n't\b|спр[ао]с|спрашива|только|(?:^| )не |подожд|жд[иу]|одобр/;
const FIRST = /\bfirst\b|\bbefore\b|сначала|прежде|перед/;

export const speaksOfMerges = (text: string): boolean => OF_MERGES.test(plain(text));

/**
 * Whether a line that names no rating may want the Owner asked before a merge: it keeps merges for them, or has them asked
 * before something the merge may hold. For a merge nobody weighs, so a doubt is a yes.
 */
export function asksFirst(text: string): boolean {
  const words = plain(text).replace(NO_ASKING, " ").replace(/\bwithout asking\b/g, " ");
  return OF_MERGES.test(words) ? ASKS.test(words) || KEEPS.test(words) : ASKS.test(words) && FIRST.test(words);
}

export function ratingsIn(text: string): RatingsRead {
  const words = plain(text);
  const asks = ASKS.test(words.replace(NO_ASKING, " "));
  if (!NAMES_RATING.test(words)) return { names: "none" };
  const unclear: RatingsRead = { names: "unclear", asks: asks && OF_MERGES.test(words) };
  const limits: Limit[] = [];
  const take = (what: string | undefined, most: Limit["most"]): string => {
    limits.push({ dimensions: dimensionsIn(what), most });
    return "%";
  };
  type Named = { what?: string } | undefined;
  const namedIn = (args: readonly unknown[]): string | undefined => {
    const last = args.at(-1);
    return typeof last === "object" ? (last as Named)?.what : undefined;
  };

  let rest = words.replace(NO_ASKING, " ").replace(ELSE_ASK, " ");
  for (const [phrase, most] of ABOVE) {
    // The words between, such as "ask when the change is", name no rating of their own.
    rest = rest.replace(new RegExp(`\\b(?:${STOPS})(?<between>[^.;%]*?)\\b${phrase}`, "g"), (whole: string, ...args: unknown[]) => {
      const groups = args.at(-1) as { between?: string; what?: string };
      return NAMES_RATING.test(groups.between ?? "") || /\bunless\b|\bnot\b/.test(groups.between ?? "") ? whole : take(groups.what, most);
    });
  }
  for (const [phrase, most] of AT_MOST) rest = rest.replace(phrase, (...args: unknown[]) => take(namedIn(args), most));
  rest = rest.replace(ASK_UNLESS, " ");
  // Words that are left over may turn round what was read.
  if (limits.length === 0 || NAMES_RATING.test(rest) || NOT.test(rest) || /\bor\b/.test(rest)) return unclear;
  return { names: "ratings", asks, limits };
}

/** What a change's ratings do not meet, a few words each; none when every limit is met. */
export function unmetIn(limits: readonly Limit[], ratings: Ratings): { missing: RiskDimension[]; above: RiskDimension[] } {
  const over = (dimension: RiskDimension, most: Limit["most"]): boolean => {
    const level = ratings[dimension]?.level;
    return level !== undefined && RISK_LEVELS.indexOf(level) > RISK_LEVELS.indexOf(most);
  };
  const named = RISK_DIMENSIONS.filter((dimension) => limits.some(({ dimensions }) => dimensions.includes(dimension)));
  return {
    missing: named.filter((dimension) => ratings[dimension] === undefined),
    above: named.filter((dimension) => limits.some(({ dimensions, most }) => dimensions.includes(dimension) && over(dimension, most))),
  };
}

export const ratingNames = (dimensions: readonly RiskDimension[]): string => dimensions.map((name) => RISK_WORDS[name].label).join(", ");

/** The ratings as one line an agent reads, those left out named as such. */
export function ratingsLine(ratings: Ratings | undefined): string {
  if (!ratings) return "none given";
  const given = RISK_DIMENSIONS.flatMap((name) => (ratings[name] ? [`${RISK_WORDS[name].label} ${ratings[name].level} (${ratings[name].why})`] : []));
  const missing = RISK_DIMENSIONS.filter((name) => ratings[name] === undefined);
  return [...given, ...(missing.length > 0 ? [`not given: ${ratingNames(missing)}`] : [])].join("; ");
}
