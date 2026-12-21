import { Type } from "../../../local/typebox.ts";

/**
 * A Codex crewmate's web search (INF-10079's approved plan, part 2, after the
 * pi-web-access package's Codex sign-in search, MIT): each call opens one
 * search-only one-shot Pi session on the crewmate's own Codex account and
 * model, and only the query goes into it. The search session's requests gain
 * the Codex backend's hosted `web_search` tool through Pi's `onPayload`, as
 * the speed tier rides it (`crewSpeed.ts`); the crewmate's own requests
 * stay as they were. Pi 1.8.0 drops `web_search_call` items from the
 * assistant message (`createSlot`, pi-ai's openai-responses-shared.js), so
 * the sources are read from the provider's own stream events, never from
 * what the model wrote.
 */

export const WEB_SEARCH_TOOL_NAME = "web_search";

/** The most pages one search answers with. */
export const WEB_SEARCH_MAX_SOURCES = 10;


const WEB_SEARCH_PARAMETERS = Type.Object({
  query: Type.String({
    // i18n-exempt: served to a crewmate model
    description:
      "What to search for, in a few words, as you would type it into a search engine. Only these words leave your conversation.",
  }),
});


// The tools this file declares, as data: each one's name, label, description and parameters as
// upstream writes them, without the code that runs it (docs/ARCHITECTURE.md, "Tool data").
export const PORTED_TOOLS = [
  // upstream line 311
  {
    name: WEB_SEARCH_TOOL_NAME,
    label: "Web search",
    description: `Search the web with your Codex plan's own search, with no browser: one query in, up to ${WEB_SEARCH_MAX_SOURCES} pages out, marked as data from outside: the pages its answer cited, each with its title, address and the answer's words citing it, then other pages it found, by address.`,
    parameters: WEB_SEARCH_PARAMETERS,
  },
];
