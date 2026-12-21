// Crew's identity, read from the manifest it ships.

import manifest from "../app/manifest.json" with { type: "json" };

export const APP_ID = manifest.id;
export const APP_NAME = manifest.name;
export const APP_VERSION = manifest.version;
