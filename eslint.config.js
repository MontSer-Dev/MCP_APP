import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";

// ESLint configuration (Part 0, T3). Rules from CLAUDE.md are enforced here, not left to discipline:
// no `any`, no `@ts-ignore`, and inline `eslint-disable` comments are ignored (noInlineConfig).
export default defineConfig(
  globalIgnores(["node_modules/", "dist/", "coverage/", ".mcp-use/", ".vite/", "mcp-env.d.ts"]),
  {
    linterOptions: {
      noInlineConfig: true,
      reportUnusedDisableDirectives: "error",
    },
  },
  js.configs.recommended,
  tseslint.configs.strictTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      // Already part of the strict presets; stated explicitly because CLAUDE.md forbids them.
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/ban-ts-comment": "error",
    },
  },
  {
    files: ["**/*.js"],
    extends: [tseslint.configs.disableTypeChecked],
  },
);
