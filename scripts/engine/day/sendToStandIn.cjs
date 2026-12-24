// Preloaded into the backend after watchNetwork.cjs: what goes to GitHub's API goes to the stand-in on this Mac. The built
// engine reads no other address for it from the environment.

const { fetch } = globalThis;
const standIn = process.env.CREW_DAY_GITHUB;

globalThis.fetch = (input, init) => {
  const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
  if (url.host !== "api.github.com") return fetch(input, init);
  const there = new URL(url.pathname + url.search, standIn);
  return fetch(input instanceof Request ? new Request(there, input) : there, init);
};
