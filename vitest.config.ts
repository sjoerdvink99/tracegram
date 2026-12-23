import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    env: { TZ: "UTC" },
    coverage: {
      provider: "v8",
      include: ["src/**"],
      exclude: ["src/cli/main.ts", "src/pane/claude-code.d.ts"],
      reporter: ["text-summary"],
      thresholds: { statements: 98, branches: 93, functions: 99, lines: 99 },
    },
  },
});
