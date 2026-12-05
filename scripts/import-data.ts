/**
 * Loads a JSON export of the old Deno Deploy site (GET /api/admin/export) into D1.
 *
 *   npm run db:import -- <export.json> --local     the local D1 used by `npm run dev`
 *   npm run db:import -- <export.json> --remote    the D1 database on Cloudflare
 *   npm run db:import -- <export.json> --dry-run   check the file and write the SQL, run nothing
 *
 * The export is taken as the whole truth: events, books, book requests and
 * leads already in D1 are deleted and replaced by what the export holds, so a
 * second run (at cutover) leaves D1 matching the newer export exactly. Sign-in
 * sessions are left alone.
 *
 * Runs on Node 22.18 or newer, which runs TypeScript directly.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import {
  BOOK_REQUESTS,
  BOOKS,
  describeMismatches,
  EVENTS,
  LEADS,
  type SqlValue,
  type TableSpec,
  toValues,
} from "../src/lib/tables.ts";

/** Export key → table, in the order they're written. */
const COLLECTIONS: Array<[key: string, spec: TableSpec, keyFields: string[]]> = [
  ["events", EVENTS, ["id"]],
  ["books", BOOKS, ["id"]],
  ["bookRequests", BOOK_REQUESTS, ["id"]],
  ["leads", LEADS, ["eventId", "id"]],
];

const USAGE = "Usage: npm run db:import -- <export.json> (--local | --remote | --dry-run)";

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith("--"));
const target = args.includes("--remote") ? "--remote" : args.includes("--local") ? "--local" : null;
const dryRun = args.includes("--dry-run");
if (!file || (!target && !dryRun) || (args.includes("--local") && args.includes("--remote"))) fail(USAGE);

let data: Record<string, unknown>;
try {
  data = JSON.parse(readFileSync(file, "utf8"));
} catch (err) {
  fail(`Couldn't read ${file}: ${err instanceof Error ? err.message : err}`);
}

const literal = (value: SqlValue): string => {
  if (value === null) return "NULL";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "NULL";
  return `'${value.replaceAll("'", "''")}'`;
};

const errors: string[] = [];
const warnings: string[] = [];
const statements: string[] = [];
const counts: string[] = [];

for (const [key, spec, keyFields] of COLLECTIONS) {
  const records = data[key];
  if (!Array.isArray(records)) {
    errors.push(`"${key}" is missing or isn't a list.`);
    continue;
  }
  statements.push(`DELETE FROM ${spec.table};`);
  const seen = new Set<string>();
  const columns = Object.values(spec.columns).join(", ");
  records.forEach((record: unknown, i: number) => {
    const where = `${key}[${i}]`;
    if (!record || typeof record !== "object" || Array.isArray(record)) {
      errors.push(`${where} isn't an object.`);
      return;
    }
    const fields = record as Record<string, unknown>;
    const keyValues = keyFields.map((f) => fields[f]);
    if (keyValues.some((v) => typeof v !== "string")) {
      errors.push(`${where} has no ${keyFields.join(" and ")}.`);
      return;
    }
    const recordKey = JSON.stringify(keyValues);
    if (seen.has(recordKey)) {
      errors.push(`${where} repeats ${keyFields.join(" and ")} ${keyValues.join(" / ")}.`);
      return;
    }
    seen.add(recordKey);
    for (const problem of describeMismatches(spec, fields)) {
      warnings.push(`${where} (${keyValues.join(" / ")}): ${problem}`);
    }
    statements.push(
      `INSERT INTO ${spec.table} (${columns}) VALUES (${toValues(spec, fields).map(literal).join(", ")});`,
    );
  });
  counts.push(`${records.length} ${key}`);
}

for (const warning of warnings) console.warn(`warning: ${warning}`);
if (errors.length > 0) {
  for (const error of errors) console.error(`error: ${error}`);
  fail(`Nothing was imported: fix ${file} and run again.`);
}

// The SQL holds people's names, emails and phone numbers, so it goes in the
// git-ignored .wrangler folder and is removed again after a successful run.
const sqlDir = path.join(".wrangler", "tmp");
mkdirSync(sqlDir, { recursive: true });
const sqlFile = path.join(sqlDir, `import-${Date.now()}.sql`);
writeFileSync(sqlFile, statements.join("\n") + "\n");

if (dryRun) {
  console.log(`Checked ${counts.join(", ")}. SQL written to ${sqlFile} (not run).`);
  process.exit(0);
}

console.log(`Importing ${counts.join(", ")} into the ${target === "--remote" ? "remote" : "local"} D1 database…`);
const result = spawnSync("npx", ["wrangler", "d1", "execute", "DB", target!, "--file", sqlFile, "--yes"], {
  stdio: "inherit",
});
if (result.status !== 0) {
  fail(
    `wrangler failed; the SQL is kept at ${sqlFile}. Running the import again is safe: it clears the tables first.`,
  );
}
rmSync(sqlFile);
console.log("Import finished.");
