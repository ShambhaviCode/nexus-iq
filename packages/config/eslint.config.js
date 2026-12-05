import js from "@eslint/js";
import tseslint from "typescript-eslint";
import globals from "globals";

/** Shared flat config for TypeScript packages. Type-aware rules enabled. */
export function createConfig({ tsconfigRootDir, ignores = [] }) {
  return tseslint.config(
    { ignores: ["dist/**", "coverage/**", "src/generated/**", ...ignores] },
    js.configs.recommended,
    ...tseslint.configs.recommendedTypeChecked,
    {
      languageOptions: {
        globals: { ...globals.node },
        parserOptions: { projectService: true, tsconfigRootDir },
      },
      rules: {
        "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_" }],
        "@typescript-eslint/consistent-type-imports": ["error", { fixStyle: "inline-type-imports", disallowTypeAnnotations: false }],
        "@typescript-eslint/no-floating-promises": "error",
        "@typescript-eslint/no-explicit-any": "error",
        "no-console": "error",
      },
    },
    { files: ["**/*.{js,mjs,cjs}"], ...tseslint.configs.disableTypeChecked },
    {
      // Operational CLI scripts: CommonJS and console output are intended.
      files: ["scripts/**/*.cjs"],
      languageOptions: { sourceType: "commonjs", globals: { ...globals.node } },
      rules: { "@typescript-eslint/no-require-imports": "off", "no-console": "off" },
    },
  );
}
