import { defineConfig } from "vitest/config";

/**
 * Renderer tests. Logic tests (`*.test.ts`) run in plain Node; component tests (`*.test.tsx`)
 * opt into a simulated browser with a `// @vitest-environment jsdom` comment, as in apps/web.
 */
export default defineConfig({
  test: {
    environment: "node",
    setupFiles: ["./vitest.setup.ts"],
  },
});
