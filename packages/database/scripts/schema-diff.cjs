// Offline migration tooling built on Prisma's official WASM schema engine
// (@prisma/schema-engine-wasm — the engine behind `prisma migrate diff`) and the official pg driver adapter.
// Used where the native schema-engine binary cannot be downloaded. CI runs the native
// `prisma migrate deploy` + `prisma migrate diff --exit-code` in addition.
//
//   node scripts/schema-diff.cjs create <name>  → new migration = diff(schema.prisma at git HEAD → working schema.prisma)
//   node scripts/schema-diff.cjs check          → exit 2 if applying all migrations ≠ database built from schema.prisma
//   node scripts/schema-diff.cjs sql-from-empty → full SQL for schema.prisma
//
// SHADOW_DATABASE_URL: an empty, disposable database (it is wiped). `check` also creates/wipes `<shadow>_schema`.
//
// Why `check` compares pg_dump output instead of asking the engine to diff migrations: this WASM build
// cannot introspect PostgreSQL's internal "char" catalog type, so schema-vs-database diffs fail. Building
// both databases and comparing their schema dumps is an equivalent, stricter check.
const { readFileSync, readdirSync, existsSync, mkdirSync, writeFileSync } = require("node:fs");
const { execFileSync } = require("node:child_process");
const path = require("node:path");
const { Client } = require("pg");
const { PrismaPg } = require("@prisma/adapter-pg");
const { bindMigrationAwareSqlAdapterFactory } = require("@prisma/driver-adapter-utils");

const root = path.resolve(__dirname, "..");
const schemaPath = path.join(root, "prisma", "schema.prisma");
const migrationsDir = path.join(root, "prisma", "migrations");
const filters = { externalTables: [], externalEnums: [] };

/** The package uses bundler-style wasm imports; instantiate it the way Prisma's CLI does. */
async function loadSchemaEngine() {
  const bg = await import("@prisma/schema-engine-wasm/schema_engine_bg");
  const pkgDir = path.dirname(require.resolve("@prisma/schema-engine-wasm/schema_engine_bg"));
  const bytes = readFileSync(path.join(pkgDir, "schema_engine_bg.wasm"));
  const { instance } = await WebAssembly.instantiate(bytes, { "./schema_engine_bg.js": bg });
  bg.__wbg_set_wasm(instance.exports);
  instance.exports.__wbindgen_start();
  return bg.SchemaEngine;
}

function migrationSqlFiles() {
  return readdirSync(migrationsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && existsSync(path.join(migrationsDir, d.name, "migration.sql")))
    .map((d) => d.name)
    .sort()
    .map((name) => readFileSync(path.join(migrationsDir, name, "migration.sql"), "utf8"));
}

function gitHeadSchema() {
  const top = execFileSync("git", ["rev-parse", "--show-toplevel"], { cwd: root }).toString().trim();
  return execFileSync("git", ["show", `HEAD:${path.relative(top, schemaPath)}`], { cwd: root }).toString();
}

async function withClient(url, fn) {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

const wipe = (url) => withClient(url, (c) => c.query('DROP SCHEMA IF EXISTS "public" CASCADE; CREATE SCHEMA "public";'));

/**
 * Schema-only dump, normalised: no ownership/privileges/session settings, no Prisma bookkeeping table, and
 * no hand-written `*_chk` CHECK constraints (Prisma cannot model them, so they only exist in migrations).
 */
function normalisedDump(url) {
  const dump = execFileSync("pg_dump", ["--schema-only", "--no-owner", "--no-privileges", "--exclude-table=_prisma_migrations", url]).toString();
  const handWritten = /ADD CONSTRAINT \w+_(chk CHECK|tenant_fkey FOREIGN KEY)/;
  return dump
    .split(/;\s*\n/)
    .filter((stmt) => !handWritten.test(stmt.replace(/\s+/g, " ")))
    .map((stmt) =>
      stmt
        .split("\n")
        .filter((l) => l.trim() && !l.startsWith("--") && !l.startsWith("SET ") && !l.startsWith("SELECT pg_catalog") && !l.startsWith("\\"))
        .filter((l) => !/CONSTRAINT \w+_chk CHECK/.test(l))
        .map((l) => l.trim().replace(/,$/, ""))
        .join("\n"),
    )
    .filter((stmt) => stmt && !/^CREATE SCHEMA|^COMMENT ON SCHEMA/.test(stmt))
    .sort();
}

async function main() {
  const [cmd, name] = process.argv.slice(2);
  const shadow = process.env.SHADOW_DATABASE_URL;
  if (!shadow) throw new Error("SHADOW_DATABASE_URL is required (an empty, disposable database)");
  if (shadow === process.env.DATABASE_URL) throw new Error("SHADOW_DATABASE_URL must not equal DATABASE_URL: it is wiped");

  const datamodel = readFileSync(schemaPath, "utf8");
  const target = (content) => ({ tag: "schemaDatamodel", files: [{ path: schemaPath, content }] });
  await wipe(shadow);
  const SchemaEngine = await loadSchemaEngine();
  const engine = await SchemaEngine.new(
    { datamodels: [[schemaPath, datamodel]] },
    () => {},
    bindMigrationAwareSqlAdapterFactory(new PrismaPg({ connectionString: shadow })),
  );
  const diff = async (from, to) => (await engine.diff({ from, to, script: true, exitCode: true, filters })).stdout ?? "";
  const stripSchemaHeader = (sql) => sql.replace(/^-- CreateSchema\nCREATE SCHEMA IF NOT EXISTS "public";\n\n/, "");

  if (cmd === "sql-from-empty") {
    process.stdout.write(stripSchemaHeader(await diff({ tag: "empty" }, target(datamodel))));
    return;
  }

  if (cmd === "create") {
    if (!name || !/^[a-z0-9_]+$/.test(name)) throw new Error("usage: create <snake_case_name>");
    const sql = stripSchemaHeader(await diff(target(gitHeadSchema()), target(datamodel)));
    if (!sql.trim() || /empty migration/i.test(sql)) {
      console.log("schema.prisma matches the committed schema; nothing to create.");
      return;
    }
    const ts = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
    const dir = path.join(migrationsDir, `${ts}_${name}`);
    mkdirSync(dir);
    writeFileSync(path.join(dir, "migration.sql"), sql);
    console.log(`Created ${path.relative(root, dir)}/migration.sql`);
    return;
  }

  if (cmd === "check") {
    const fromSchemaSql = await diff({ tag: "empty" }, target(datamodel));
    const migrations = migrationSqlFiles();
    await withClient(shadow, async (c) => {
      for (const sql of migrations) await c.query(sql);
    });
    const shadowB = new URL(shadow);
    const dbB = `${shadowB.pathname.slice(1)}_schema`;
    await withClient(shadow, async (c) => {
      await c.query(`DROP DATABASE IF EXISTS "${dbB}"`);
      await c.query(`CREATE DATABASE "${dbB}"`);
    });
    shadowB.pathname = `/${dbB}`;
    await withClient(shadowB.toString(), (c) => c.query(fromSchemaSql));

    const a = normalisedDump(shadow);
    const b = normalisedDump(shadowB.toString());
    const onlyMigrations = a.filter((x) => !b.includes(x));
    const onlySchema = b.filter((x) => !a.includes(x));
    if (onlyMigrations.length || onlySchema.length) {
      console.error("DRIFT between migrations and schema.prisma:");
      for (const x of onlyMigrations) console.error(`  only from migrations:   ${x.replace(/\s+/g, " ").slice(0, 220)}`);
      for (const x of onlySchema) console.error(`  only from schema.prisma: ${x.replace(/\s+/g, " ").slice(0, 220)}`);
      process.exit(2);
    }
    console.log(`No drift: ${migrations.length} migration(s) produce the same schema as schema.prisma (${a.length} DDL statements compared).`);
    return;
  }

  throw new Error("usage: schema-diff.cjs create <name> | check | sql-from-empty");
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  },
);
