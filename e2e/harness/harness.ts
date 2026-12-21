// pomade-kit's fake host as the parent window of Crew's frame: the page the UI specs open instead of
// Pomade. `?app=<url>` is the Crew page to load, as one of the app's tabs. The fake host is on
// `window.fakeHost` for the specs.

import { createFakeHost, mountApp, type FakeHost } from "pomade-kit/fake-host";

import manifest from "../../app/manifest.json" with { type: "json" };

declare global {
  interface Window {
    fakeHost: FakeHost;
  }
}

const app = new URLSearchParams(location.search).get("app");
if (!app) throw new Error("harness: missing ?app=<url>");

const fakeHost = createFakeHost({
  manifest,
  projects: [{ id: "alpha", name: "Alpha", root: "Projects/alpha" }],
});
window.fakeHost = fakeHost;
const { tabId } = fakeHost.openAppTab({ route: "" });
mountApp(fakeHost, { src: app, tabId });
