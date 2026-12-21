import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist", "coverage", "python", "plugin", ".venv", "build.mjs"] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    rules: {
      "no-warning-comments": "error",
      "no-inline-comments": "error",
      "line-comment-position": "error",
      "@typescript-eslint/no-shadow": "error",
    },
  },
);
