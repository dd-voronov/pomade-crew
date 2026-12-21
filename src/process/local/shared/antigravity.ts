// Crew's stand-in for upstream `src/shared/antigravity.ts`, which the ported provider catalog reads
// for its Antigravity entry: the provider id, and the warning a person reads before signing in. The
// warning is the window's words, read from the app's message catalog, never an agent's; Crew signs
// in to no provider, so it holds the warning empty.

import type { SignInWarning } from "../../ported/shared/providers.ts";

/** The provider id of a Google AI plan run through the installed Antigravity. */
export const ANTIGRAVITY_PROVIDER_ID = "google-antigravity";

export const ANTIGRAVITY_SIGN_IN_WARNING: SignInWarning = { title: "", sentences: [], links: [], go: "", notNow: "" };
