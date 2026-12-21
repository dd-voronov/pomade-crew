import { z } from "../../local/zod.ts";
import { ANTIGRAVITY_PROVIDER_ID, ANTIGRAVITY_SIGN_IN_WARNING } from "../../local/shared/antigravity.ts";
import { type CrewSpeed, SPEED_NAMES } from "./crewSpeed.ts";
import type { ProviderView as CrewProviderView } from "../../local/shared/providers.ts";
export type ProviderView = CrewProviderView;
/**
 * Which backend serves a provider's accounts. `pi` is the default; `claude`
 * and `antigravity` are the two subscriptions Pi cannot reach. Pi and Claude
 * each have a Firstmate seat of their own (`src/core/orchestrator/seat.ts`);
 * Antigravity runs crewmates only (docs/antigravity-client.md).
 */
export const backendIdSchema = z.enum(["pi", "claude", "antigravity"]);
export type BackendId = z.infer<typeof backendIdSchema>;

export type ProviderRole = "firstmate" | "crewmate";

/**
 * How a provider's accounts serve work: `spread` (default) lets routing and
 * run-out moves spread work across every signed-in account; `one_active` runs
 * only the provider's one active account (its pin in `registry.pins`), and
 * another account becomes active only on the captain's click.
 */
export type AccountMode = "spread" | "one_active";

export type ProviderCatalogEntry = {
  id: string;
  name: string;
  tier: ProviderView["tier"];
  backend: BackendId;
  roles: ReadonlyArray<ProviderRole>;
  accountMode: AccountMode;
  /**
   * The provider signs in with a code the person types on its page, and the
   * app offers no key for it: its chip starts that sign-in at once, with no
   * browser-or-key question (INF-838). `site` names the page in the step's
   * words; `enterprise` offers the Use GitHub Enterprise row.
   */
  codeSignIn?: { site: string; enterprise?: true };
  /**
   * The provider signs in only with a pasted key: the key step adds a line
   * saying the key is on `site` once the person subscribes.
   */
  keySignIn?: { site: string };
  /**
   * What the person reads before the provider's sign-in starts, when its
   * terms need saying first (Antigravity, INF-3776): a title, its
   * sentences, two links and the go and not-now buttons, each read when
   * shown, so they speak the current language. Nothing starts until the go
   * button.
   */
  signInWarning?: SignInWarning;
  /**
   * The web search a crewmate session on this provider has, or null for none
   * (INF-10079's approved plan, part 1). The crewmate's served words name it
   * (`crewmateSearchLine`, src/core/pi/piResources.ts), so it finds pages with
   * it instead of opening the task's browser.
   */
  crewSearch: CrewSearch | null;
  /**
   * The faster crew speeds the provider sells on the same model and account
   * (docs/model-lists.md, "Crew speed"); absent, its models run Standard only.
   */
  speedOffer?: SpeedOffer;
};

/**
 * What one provider sells as crew speed. Every place that offers, saves,
 * sends or explains a speed reads this, so a provider is a row here, never
 * a branch of its own.
 */
export type SpeedOffer = {
  /** The faster speeds, in menu order; Standard is always there and never listed. */
  speeds: readonly Exclude<CrewSpeed, "standard">[];
  /** The request's `service_tier` value for each speed the provider has. */
  tiers: Partial<Record<CrewSpeed, string>> & { standard: string };
  /**
   * Where an account's speeds come from: `list`, the speeds its model list
   * advertises (fresh for 24 hours); `replies`, every model offers them and
   * each reply names the tier it served, kept as the last served speed.
   */
  availability: "list" | "replies";
  /**
   * How the provider refuses a tier before any output: `stream-code`, an
   * error event whose code names the tier; `http-body`, a 4xx answer whose
   * body names `service_tier`. Either may retry once at Standard.
   */
  refusal: "stream-code" | "http-body";
  /**
   * Pi's listed-price estimate stays on a faster reply only where it prices
   * what the provider charges: Codex subscription acceleration draws
   * allowance Pi cannot price, while Grok bills Fast at 2x its token rate,
   * as Pi's estimate does.
   */
  keepsCostEstimate: boolean;
  /** The cost line served to the first mate, in English; the window reads `costMessage`. */
  costLine: string;
  /** The same cost in a few words, for a tool parameter's description. */
  costBrief: string;
  /** Which catalog message the Models panel shows as this provider's cost line. */
  costMessage: "codex" | "grok";
  /**
   * The contract change a computer that runs work must list before it sends
   * this provider's speed (`src/shared/contract-changes/`); absent, the
   * crew speed settings change of 5.2 is enough.
   */
  since?: "grok-crew-speed";
};

/**
 * A crewmate session's web search: `tool` is the name its tool list gives
 * it; `loadsBy` names the tool that loads it when the list holds it by name
 * only, as Claude's client does with every tool off its kept list
 * (docs/claude-client.md).
 */
export type CrewSearch = { tool: string; loadsBy?: "ToolSearch" };

export type SignInWarning = {
  title: string;
  sentences: readonly string[];
  links: readonly { label: string; url: string }[];
  go: string;
  notNow: string;
};

/** Claude Max: a subscription Pi cannot reach, hence its own backend. */
export const CLAUDE_PROVIDER_ID = "anthropic-claude";
export const BEDROCK_PROVIDER_ID = "amazon-bedrock";
export const OPENCODE_GO_PROVIDER_ID = "opencode-go";

/**
 * Offered providers, in display order. Ids are Pi provider ids where Pi
 * serves them; names follow the design skill's product vocabulary.
 */
export const PROVIDER_CATALOG: ReadonlyArray<ProviderCatalogEntry> = [
  {
    id: "openai-codex",
    name: "Codex",
    tier: "subscription",
    backend: "pi",
    roles: ["firstmate", "crewmate"],
    accountMode: "spread",
    // The app's own tool on the Codex backend's search (`createWebSearchTool`,
    // src/core/pi/codexSearch.ts; INF-10079's plan, part 2).
    crewSearch: { tool: "web_search" }, // i18n-exempt: a tool's own name
    speedOffer: {
      speeds: ["fast", "ultrafast"],
      tiers: { standard: "default", fast: "priority", ultrafast: "ultrafast" },
      availability: "list",
      refusal: "stream-code",
      keepsCostEstimate: false,
      // i18n-exempt: served to the first mate; the window reads settingsSpeedCostCodex.
      costLine:
        "Codex Ultrafast uses 8× plan allowance or 6× purchased credits; Fast uses 2.5× allowance or 2× credits.",
      costBrief: "Ultrafast 8× allowance/6× credits", // i18n-exempt: served to the first mate
      costMessage: "codex",
    },
  },
  {
    id: "xai",
    name: "Grok",
    tier: "subscription",
    backend: "pi",
    roles: ["firstmate", "crewmate"],
    accountMode: "spread",
    crewSearch: null,
    // xAI priority processing on the same model (INF-13274's plan; measured
    // on a Grok subscription in INF-13278): every listed model served it,
    // the model list names no tiers, and each reply names the tier served.
    speedOffer: {
      speeds: ["fast"],
      tiers: { standard: "default", fast: "priority" },
      availability: "replies",
      refusal: "http-body",
      keepsCostEstimate: true,
      // i18n-exempt: served to the first mate; the window reads settingsSpeedCostGrok.
      costLine:
        "Grok Fast costs 2× the token rate; on a Grok subscription it can draw about 6× the weekly credits of Standard on Grok 4.5 to 4.7, and 2× on other models.",
      costBrief: "2× token rate, about 6× subscription credits on Grok 4.5-4.7", // i18n-exempt: served to the first mate
      costMessage: "grok",
      since: "grok-crew-speed",
    },
  },
  {
    id: CLAUDE_PROVIDER_ID,
    name: "Claude",
    tier: "subscription",
    backend: "claude",
    roles: ["firstmate", "crewmate"],
    accountMode: "spread",
    crewSearch: { tool: "WebSearch", loadsBy: "ToolSearch" }, // i18n-exempt: the client's tool names
  },
  {
    // Pi offers a device code or a pasted Kimi Code key; the chip starts
    // the code (INF-838).
    id: "kimi-coding",
    name: "Kimi Code",
    tier: "subscription",
    backend: "pi",
    roles: ["firstmate", "crewmate"],
    accountMode: "spread",
    codeSignIn: { site: "Kimi" },
    crewSearch: null,
  },
  {
    // Pi's Copilot sign-in presents itself to GitHub as VS Code's Copilot
    // Chat: the client id and editor headers are fixed inside Pi's provider,
    // outside its login options. The captain chose to proceed through Pi
    // knowing this (INF-560, 2026-10-19), and later chose a chip with no
    // note and a code step that says GitHub asks to approve a Copilot app
    // (INF-838, 2026-10-22).
    id: "github-copilot",
    name: "Copilot",
    tier: "subscription",
    backend: "pi",
    roles: ["firstmate", "crewmate"],
    accountMode: "spread",
    codeSignIn: { site: "GitHub", enterprise: true },
    crewSearch: null,
  },
  {
    // Pi's own provider: a pasted OpenCode key, the only way in (INF-6873).
    id: OPENCODE_GO_PROVIDER_ID,
    name: "OpenCode Go", // i18n-exempt: a product's own name
    tier: "subscription",
    backend: "pi",
    roles: ["firstmate", "crewmate"],
    accountMode: "spread",
    keySignIn: { site: "OpenCode Console" }, // i18n-exempt: a product's own page name
    crewSearch: null,
  },
  {
    // Google's own installed Antigravity program, in its mode for other
    // apps, on the person's own sign-in (INF-3776): crewmates only, each
    // handed a whole task on the program as Google ships it, the use Google's
    // terms and its reply on agy issue #2065 allow. The first mate never
    // runs on it: as the orchestrator it would be the external agent loop
    // the terms forbid (docs/antigravity-client.md, "Google's terms").
    id: ANTIGRAVITY_PROVIDER_ID,
    name: "Antigravity", // i18n-exempt: a product's own name
    tier: "subscription",
    backend: "antigravity",
    roles: ["crewmate"],
    accountMode: "one_active",
    signInWarning: ANTIGRAVITY_SIGN_IN_WARNING,
    // The program's own search tool (INF-10079).
    crewSearch: { tool: "search_web" }, // i18n-exempt: a tool's own name
  },
  {
    id: "openrouter",
    name: "OpenRouter",
    tier: "key",
    backend: "pi",
    roles: ["firstmate", "crewmate"],
    accountMode: "spread",
    crewSearch: null,
  },
  {
    id: BEDROCK_PROVIDER_ID,
    name: "Amazon Bedrock",
    tier: "key",
    backend: "pi",
    roles: ["firstmate", "crewmate"],
    accountMode: "spread",
    crewSearch: null,
  },
];
/**
 * Each provider's faster speeds and cost, for served text, such as "Codex:
 * Fast, Ultrafast. <its cost line>". `brief` gives the few-word form.
 */
export function speedOffersLine(brief = false): string {
  return PROVIDER_CATALOG.flatMap((entry) => {
    const offer = entry.speedOffer;
    if (!offer) return [];
    const speeds = offer.speeds.map((speed) => SPEED_NAMES[speed]).join(brief ? "/" : ", ");
    return [
      brief
        ? `${entry.name} ${speeds} (${offer.costBrief})`
        : `${entry.name}: ${speeds}. ${offer.costLine}`,
    ];
  }).join(brief ? "; " : " ");
}
