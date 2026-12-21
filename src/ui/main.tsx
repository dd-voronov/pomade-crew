// Crew's UI: the tab inside Pomade; in a plain browser it says that it has no host.

import "pomade-kit/tokens.css";
import "./base.css";

import { connect } from "pomade-kit/sdk";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { App } from "./App";

const root = document.getElementById("root");
if (!root) throw new Error("Crew: index.html has no #root");

const connection = await connect();
createRoot(root).render(
  <StrictMode>
    <App connection={connection} />
  </StrictMode>,
);
