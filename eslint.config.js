import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";

// ESLint configuration (Part 0, T3). Rules from CLAUDE.md are enforced here, not left to discipline:
// no `any`, no `@ts-ignore`, and inline `eslint-disable` comments are ignored (noInlineConfig).
export default defineConfig(
  // mcp-env.d.ts is tracked and linted since Part 4 (CI lints before the type check regenerates it).
  globalIgnores(["node_modules/", "dist/", "coverage/", ".mcp-use/", ".vite/"]),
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
