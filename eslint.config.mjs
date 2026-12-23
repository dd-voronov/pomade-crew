// Flat-config typescript-eslint, type-aware, the Pomade family's approach: no preset wholesale,
// hand-picked rules for silent bug classes (floating/misused promises, unused bindings, duplicate
// imports), React's hook rules on the UI and Playwright's missing-await family on the e2e specs.
// Each glob is checked against exactly one tsconfig program.
import playwright from "eslint-plugin-playwright";
import reactHooks from "eslint-plugin-react-hooks";
import tseslint from "typescript-eslint";

const tsconfigRootDir = import.meta.dirname;

const baseHygieneRules = {
  "no-var": "error",
  "prefer-const": "error",
  "prefer-rest-params": "error",
  "prefer-spread": "error",
  "no-duplicate-imports": ["error", { allowSeparateTypeImports: true }],
};

const typeAwareRules = {
  "@typescript-eslint/no-floating-promises": "error",
  "@typescript-eslint/no-misused-promises": "error",
  "@typescript-eslint/await-thenable": "error",
  "@typescript-eslint/switch-exhaustiveness-check": "error",
  "@typescript-eslint/no-unnecessary-condition": "error",
  "@typescript-eslint/no-unused-vars": [
    "error",
    { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_", ignoreRestSiblings: true },
  ],
  "@typescript-eslint/no-explicit-any": "error",
};

function typeAware(project) {
  return {
    languageOptions: { parser: tseslint.parser, parserOptions: { project: [project], tsconfigRootDir } },
    plugins: { "@typescript-eslint": tseslint.plugin },
    rules: { ...baseHygieneRules, ...typeAwareRules },
  };
}

const ui = typeAware("tsconfig.ui.json");
const e2e = typeAware("tsconfig.e2e.json");

export default tseslint.config(
  {
    ignores: [
      "dist/**",
      "test-results/**",
      "playwright-report/**",
      "private/**",
      "**/*.d.ts",
      // Infinitary's files as they are at the pin: a reference copy, never compiled or run.
      "upstream/**",
      // Made by a script from Infinitary's files and the patches over them, with a type check of its own.
      "engine/**",
    ],
  },
  tseslint.configs.base,
  { name: "pomade-crew/scripts", files: ["eslint.config.mjs", "scripts/**/*.mjs"], rules: baseHygieneRules },
  {
    name: "pomade-crew/node",
    files: ["src/**/*.ts", "vite.config.ts", "vitest.config.ts", "playwright.config.ts"],
    ignores: ["src/ui/**", "src/process/ported/**"],
    ...typeAware("tsconfig.json"),
  },
  // One process writes the cards folder, and nothing locks a card file against a second writer: the kit's
  // file functions are imported in one module of the backend, by value or by type.
  {
    name: "pomade-crew/one-cards-writer",
    files: ["src/**/*.{ts,tsx}", "e2e/**/*.ts"],
    ignores: ["src/backend/cardFiles.ts"],
    rules: {
      "no-restricted-imports": ["error", { paths: [{ name: "pomade-kit/cards/node", message: "Only src/backend/cardFiles.ts writes the cards folder." }] }],
    },
  },
  {
    name: "pomade-crew/backend-stays-in-its-process",
    files: ["src/command/**/*.ts", "src/cards/**/*.ts", "src/tasks/**/*.ts", "src/ui/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [{ name: "pomade-kit/cards/node", message: "Only src/backend/cardFiles.ts writes the cards folder." }],
          patterns: [{ group: ["**/backend/*"], message: "The backend's modules run in the backend alone: ask it through its API." }],
        },
      ],
    },
  },
  // The ported process is Infinitary's code, kept as it is so upstream changes apply as plain diffs
  // and the comparison check holds it unchanged: it is never restyled for Crew's rules. It gets the
  // rules for defects that would misbehave in Crew whoever wrote them, and none of Crew's hygiene.
  {
    name: "pomade-crew/ported-process",
    files: ["src/process/ported/**/*.ts"],
    languageOptions: { parser: tseslint.parser, parserOptions: { project: ["tsconfig.json"], tsconfigRootDir } },
    plugins: { "@typescript-eslint": tseslint.plugin },
    rules: {
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/no-misused-promises": "error",
      "@typescript-eslint/await-thenable": "error",
    },
  },
  {
    name: "pomade-crew/ui",
    files: ["src/ui/**/*.{ts,tsx}", "e2e/harness/**/*.ts"],
    ...ui,
    plugins: { ...ui.plugins, "react-hooks": reactHooks },
    rules: { ...ui.rules, "react-hooks/rules-of-hooks": "error", "react-hooks/exhaustive-deps": "error" },
  },
  {
    name: "pomade-crew/e2e",
    files: ["e2e/**/*.ts"],
    ignores: ["e2e/harness/**"],
    ...e2e,
    plugins: { ...e2e.plugins, playwright },
    rules: { ...e2e.rules, ...playwright.configs["flat/recommended"].rules },
  },
);
