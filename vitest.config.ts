import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

export default defineConfig({
  // The ported process keeps Infinitary's `@shared/*` imports as they are (tsconfig.json `paths`).
  resolve: { alias: [{ find: /^@shared\//, replacement: fileURLToPath(new URL("./src/process/ported/shared/", import.meta.url)) }] },
  test: {
    include: ["src/**/*.test.ts"],
    // The comparison check reads and parses every ported file: seconds, and several times that on a busy Mac.
    testTimeout: 30_000,
  },
});
