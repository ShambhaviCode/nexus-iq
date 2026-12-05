import { createConfig } from "@nexus/config/eslint";

export default [
  ...createConfig({ tsconfigRootDir: import.meta.dirname }),
  {
    // NestJS DI reads constructor parameter types at runtime (emitDecoratorMetadata):
    // a type-only import of an injected class would silently break injection.
    rules: { "@typescript-eslint/consistent-type-imports": "off" },
  },
  {
    files: ["src/**/*.ts"],
    ignores: ["src/workspaces/workspace-access.service.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["**/workspace-scope"],
              importNames: ["mintWorkspaceScope"],
              message: "Only WorkspaceAccessService may mint a WorkspaceScope.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["test/**/*.ts"],
    rules: {
      // Test-only: supertest response bodies are untyped JSON by design; the assertions validate them.
      // Production code (src/**) keeps every rule.
      "@typescript-eslint/no-explicit-any": "off",
      "@typescript-eslint/no-unsafe-member-access": "off",
      "@typescript-eslint/no-unsafe-assignment": "off",
      "@typescript-eslint/no-unsafe-argument": "off",
      "@typescript-eslint/no-unsafe-call": "off",
      "@typescript-eslint/no-unsafe-return": "off",
      "@typescript-eslint/require-await": "off",
    },
  },
];
