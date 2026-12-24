// Crew's UI: the side panel, the tab and the first mate's screen inside Pomade; in a plain browser it says that it has no host.

import "pomade-kit/tokens.css";
import "./base.css";

import { connect, followTheme } from "pomade-kit/sdk";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { App } from "./App";
import { followMacClock } from "./core/macClock";
import { holdPresses } from "./core/presses";

const root = document.getElementById("root");
if (!root) throw new Error("Crew: index.html has no #root");

holdPresses(window);
const connection = await connect();
if (connection.status === "connected") {
  followTheme(connection.host);
  followMacClock(connection.host);
}
createRoot(root).render(
  <StrictMode>
    <App connection={connection} />
  </StrictMode>,
);
