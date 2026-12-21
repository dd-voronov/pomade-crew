import type { ConnectResult } from "pomade-kit/sdk";

import { APP_NAME } from "../app";

/** Crew's one surface: the tab, empty until cards exist. */
export function App({ connection }: { connection: ConnectResult }) {
  return (
    <main className="empty">
      <h1>{APP_NAME}</h1>
      <p>{connection.status === "connected" ? "No cards yet." : "Crew runs inside Pomade."}</p>
    </main>
  );
}
