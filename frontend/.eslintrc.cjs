/** ESLint config for the React frontend. Run with `npm run lint`. */
module.exports = {
  root: true,
  env: { browser: true, es2020: true },
  extends: [
    "eslint:recommended",
    "plugin:@typescript-eslint/recommended",
    "plugin:react-hooks/recommended",
  ],
  ignorePatterns: ["dist", "coverage", ".eslintrc.cjs"],
  parser: "@typescript-eslint/parser",
  plugins: ["react-refresh"],
  rules: {
    "react-refresh/only-export-components": ["warn", { allowConstantExport: true }],
    "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", ignoreRestSiblings: true }],
    eqeqeq: ["error", "always"],
  },
  overrides: [
    {
      files: ["**/*.test.ts", "**/*.test.tsx", "src/test/**"],
      env: { node: true },
      // Test helpers export components and functions together; fast refresh does not apply.
      rules: { "react-refresh/only-export-components": "off" },
    },
  ],
};
