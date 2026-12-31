const tsParser = require("@typescript-eslint/parser");
const tsPlugin = require("@typescript-eslint/eslint-plugin");
const localRulesPlugin = require("eslint-plugin-local-rules");

module.exports = [
  {
    files: ["src/**/*.{ts,tsx}", "tests/**/*.ts", "eslint-rules/**/*.js"],
    languageOptions: {
      parser: tsParser,
      parserOptions: {
        sourceType: "module"
      }
    },
    plugins: {
      "@typescript-eslint": tsPlugin,
      "local-rules": localRulesPlugin
    },
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "local-rules/no-brittle-selectors": "error"
    },
    ignores: ["dist/**", "node_modules/**"]
  }
];

