import { createConfig } from "@nexus/config/eslint";
export default createConfig({ tsconfigRootDir: import.meta.dirname, ignores: ["prisma/**"] });
