// Generates the Prisma client using Prisma's official generator package directly.
//
// Why: `prisma generate` (CLI) eagerly downloads the native schema-engine from binaries.prisma.sh
// before running any command, even though client generation itself only needs the WASM schema parser.
// In network-restricted sandboxes that host is unreachable. This script runs the same generator
// (`@prisma/client-generator-ts`, pinned to the CLI version) with the DMMF produced by Prisma's WASM
// parser. No engine binary is downloaded, executed or substituted.
//
// CI and normal development use `prisma generate`; CI also verifies the result builds.
// CommonJS on purpose: the ESM build of @prisma/client-common 7.10.1 uses extensionless imports Node rejects.
const { readFileSync, rmSync } = require("node:fs");
const path = require("node:path");
const { getConfig, getDMMF } = require("@prisma/internals");
const { PrismaClientTsGenerator } = require("@prisma/client-generator-ts");

async function main() {
const root = path.resolve(__dirname, "..");
const schemaPath = path.join(root, "prisma", "schema.prisma");
const datamodel = readFileSync(schemaPath, "utf8");
const schemas = [[schemaPath, datamodel]];

const config = await getConfig({ datamodel: schemas, ignoreEnvVarErrors: true });
const dmmf = await getDMMF({ datamodel: schemas });
const generator = config.generators.find((g) => g.provider.value === "prisma-client");
if (!generator?.output?.value) throw new Error("schema.prisma must declare a prisma-client generator with an output");

const outputDir = path.resolve(path.dirname(schemaPath), generator.output.value);
rmSync(outputDir, { recursive: true, force: true });
const version = JSON.parse(readFileSync(path.join(root, "node_modules", "prisma", "package.json"), "utf8")).version;

await new PrismaClientTsGenerator().generate({
  generator: { ...generator, output: { value: outputDir, fromEnvVar: null }, isCustomOutput: true },
  otherGenerators: [],
  schemaPath,
  dmmf,
  datasources: config.datasources,
  datamodel,
  version,
  binaryPaths: {},
  postinstall: false,
  noEngine: false,
  noHints: true,
  allowNoModels: false,
  envPaths: { rootEnvPath: null, schemaEnvPath: undefined },
  typedSql: [],
});
console.log(`Generated Prisma client ${version} → ${path.relative(root, outputDir)}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
