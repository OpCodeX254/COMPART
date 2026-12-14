/** ESLint config for the NestJS backend. Run with `pnpm lint`. */
module.exports = {
  root: true,
  parser: "@typescript-eslint/parser",
  parserOptions: { project: "tsconfig.json", tsconfigRootDir: __dirname, sourceType: "module" },
  plugins: ["@typescript-eslint"],
  extends: ["eslint:recommended", "plugin:@typescript-eslint/recommended"],
  env: { node: true, jest: true },
  ignorePatterns: [".eslintrc.cjs", "dist", "node_modules", "coverage"],
  rules: {
    "@typescript-eslint/no-explicit-any": "off",
    "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", ignoreRestSiblings: true }],
    "@typescript-eslint/no-floating-promises": "error",
    "no-console": ["error", { allow: ["warn", "error"] }],
    eqeqeq: ["error", "always"],
  },
  overrides: [
    { files: ["src/scripts/**/*.ts"], rules: { "no-console": "off" } },
  ],
};
