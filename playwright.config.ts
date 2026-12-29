import { defineConfig, devices } from "@playwright/test";

import { APP_PORT, HARNESS_PORT } from "./e2e/support/ports";

// The built app folder `dist/` (the first web server builds it before any test runs) in pomade-kit's
// fake host.
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: true,
  retries: 0,
  reporter: "list",
  projects: [
    { name: "ui", testMatch: "ui.spec.ts", use: { ...devices["Desktop Chrome"] } },
    { name: "cards", testMatch: "cards.spec.ts" },
    { name: "crewmates", testMatch: "crewmates.spec.ts" },
    { name: "groups", testMatch: "groups.spec.ts" },
    { name: "directions", testMatch: "directions.spec.ts" },
    { name: "directions-popup", testMatch: "directions-popup.spec.ts", use: { ...devices["Desktop Chrome"], viewport: { width: 1288, height: 820 } } },
    { name: "group-leader", testMatch: "group-leader.spec.ts", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 880 } } },
    { name: "models", testMatch: "models.spec.ts" },
    { name: "landing", testMatch: "landing.spec.ts", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 880 } } },
    { name: "pull-requests", testMatch: "pull-requests.spec.ts", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 880 } } },
    { name: "group-leader-screen", testMatch: "group-leader-screen.spec.ts", use: { ...devices["Desktop Chrome"], viewport: { width: 1288, height: 820 } } },
    { name: "crew-map", testMatch: "crew-map.spec.ts", use: { ...devices["Desktop Chrome"], viewport: { width: 1288, height: 820 } } },
    { name: "group-leader-place", testMatch: "group-leader-place.spec.ts", use: { ...devices["Desktop Chrome"], viewport: { width: 1288, height: 820 } } },
    { name: "group-leader-session", testMatch: "group-leader-session.spec.ts", use: { ...devices["Desktop Chrome"], viewport: { width: 1288, height: 820 } } },
    { name: "first-mate-screen", testMatch: "first-mate-screen.spec.ts", use: { ...devices["Desktop Chrome"], viewport: { width: 1288, height: 820 } } },
    { name: "project-icons", testMatch: "project-icons.spec.ts", use: { ...devices["Desktop Chrome"], viewport: { width: 1288, height: 820 } } },
    { name: "waiting-tabs", testMatch: "waiting-tabs.spec.ts", use: { ...devices["Desktop Chrome"], viewport: { width: 1288, height: 820 } } },
    { name: "agents-reports", testMatch: "agents-reports.spec.ts", use: { ...devices["Desktop Chrome"], viewport: { width: 1288, height: 820 } } },
    { name: "merge-by-direction", testMatch: "merge-by-direction.spec.ts", use: { ...devices["Desktop Chrome"], viewport: { width: 1288, height: 820 } } },
    { name: "new-projects", testMatch: "new-projects.spec.ts", use: { ...devices["Desktop Chrome"], viewport: { width: 1288, height: 820 } } },
    { name: "presses", testMatch: "presses.spec.ts", use: { ...devices["Desktop Chrome"], viewport: { width: 1288, height: 820 } } },
    { name: "file-links", testMatch: "file-links.spec.ts", use: { ...devices["Desktop Chrome"], viewport: { width: 1288, height: 820 } } },
    { name: "card-foot", testMatch: "card-foot.spec.ts", use: { ...devices["Desktop Chrome"], viewport: { width: 1288, height: 820 } } },
    { name: "card-notes", testMatch: "card-notes.spec.ts", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 880 } } },
    { name: "crew-settings", testMatch: "crew-settings.spec.ts", use: { ...devices["Desktop Chrome"], viewport: { width: 1288, height: 820 } } },
    { name: "crew-switch", testMatch: "crew-switch.spec.ts", use: { ...devices["Desktop Chrome"], viewport: { width: 1288, height: 820 } } },
    { name: "session-view", testMatch: "session-view.spec.ts", use: { ...devices["Desktop Chrome"], viewport: { width: 1288, height: 820 } } },
    { name: "session-inside", testMatch: "session-inside.spec.ts", use: { ...devices["Desktop Chrome"], viewport: { width: 1288, height: 820 } } },
    { name: "card-view", testMatch: "card-view.spec.ts", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 880 } } },
    { name: "both-ways", testMatch: "both-ways.spec.ts", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 880 } } },
    { name: "theme", testMatch: "theme.spec.ts", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 880 } } },
    { name: "own-cards", testMatch: ["own-cards.spec.ts", "card-parts.spec.ts", "options-chart.spec.ts", "card-conversation.spec.ts", "own-crew.spec.ts", "lead-popups.spec.ts", "own-pages.spec.ts", "own-work.spec.ts", "arrival.spec.ts"], use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 880 } } },
  ],
  webServer: [
    {
      command: `npm run build && npx vite preview --port ${APP_PORT} --strictPort`,
      url: `http://localhost:${APP_PORT}/manifest.json`,
      // The engine is a part of the build, and waits its turn among the engine's runs on this Mac.
      timeout: 300_000,
      reuseExistingServer: false,
    },
    {
      command: `npx vite --config e2e/vite.config.ts --port ${HARNESS_PORT} --strictPort`,
      url: `http://localhost:${HARNESS_PORT}/harness.html`,
      reuseExistingServer: false,
    },
  ],
});
