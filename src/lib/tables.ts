/**
 * How each kind of record maps onto its D1 table (created in migrations/).
 *
 * Shared by the data layer (src/lib/kv.ts) and the import script
 * (scripts/import-data.ts), so both read and write the same columns. Keep this
 * file free of Cloudflare-only imports: the import script runs it in Node.
 */

export interface TableSpec {
  table: string;
  /** Record field → column name, in column order. The key fields come first. */
  columns: Record<string, string>;
  /** Fields stored as 0/1 and read back as booleans. */
  booleans?: readonly string[];
}

export type SqlValue = string | number | null;

export const EVENTS: TableSpec = {
  table: "events",
  columns: {
    id: "id",
    title: "title",
    date: "date",
    time: "time",
    endTime: "end_time",
    location: "location",
    description: "description",
    acceptsVolunteers: "accepts_volunteers",
    fixedBook: "fixed_book",
  },
  booleans: ["acceptsVolunteers"],
};

export const BOOKS: TableSpec = {
  table: "books",
  columns: {
    id: "id",
    title: "title",
    language: "language",
    description: "description",
    status: "status",
  },
};

export const BOOK_REQUESTS: TableSpec = {
  table: "book_requests",
  columns: {
    id: "id",
    bookId: "book_id",
    bookTitle: "book_title",
    name: "name",
    email: "email",
    message: "message",
    createdAt: "created_at",
  },
};

export const LEADS: TableSpec = {
  table: "leads",
  columns: {
    eventId: "event_id",
    id: "id",
    name: "name",
    email: "email",
    phone: "phone",
    countryCode: "country_code",
    message: "message",
    book: "book",
    date: "date",
    time: "time",
    createdAt: "created_at",
  },
};

const columnList = (spec: TableSpec) => Object.values(spec.columns).join(", ");

/** `SELECT <every column> FROM <table>`; add the WHERE / ORDER BY after it. */
export const selectSql = (spec: TableSpec) => `SELECT ${columnList(spec)} FROM ${spec.table}`;

/**
 * Writes a whole record, replacing any row with the same key, as `kv.set` did.
 * Bind the values from `toValues`.
 */
export const upsertSql = (spec: TableSpec) =>
  `INSERT OR REPLACE INTO ${spec.table} (${columnList(spec)}) VALUES (${
    Object.keys(spec.columns).map(() => "?").join(", ")
  })`;

/** The record's values in column order. Missing fields become NULL. */
export function toValues(spec: TableSpec, record: object): SqlValue[] {
  const fields = record as Record<string, unknown>;
  return Object.keys(spec.columns).map((field) => {
    const value = fields[field];
    if (value === undefined || value === null) return null;
    if (spec.booleans?.includes(field)) return value ? 1 : 0;
    if (typeof value === "string" || typeof value === "number") return value;
    return JSON.stringify(value);
  });
}

/** Turns a row back into a record. NULL columns are left out, like a missing field in KV. */
export function fromRow<T>(spec: TableSpec, row: Record<string, unknown>): T {
  const record: Record<string, unknown> = {};
  for (const [field, column] of Object.entries(spec.columns)) {
    const value = row[column];
    if (value === null || value === undefined) continue;
    record[field] = spec.booleans?.includes(field) ? Boolean(value) : value;
  }
  return record as T;
}

/**
 * What would be lost or changed when this record is written to its table:
 * fields with no column, and values that aren't the type the column holds.
 */
export function describeMismatches(spec: TableSpec, record: Record<string, unknown>): string[] {
  const problems: string[] = [];
  for (const [field, value] of Object.entries(record)) {
    if (!(field in spec.columns)) {
      problems.push(`field "${field}" has no column and is dropped`);
    } else if (value === null || value === undefined) {
      continue;
    } else if (spec.booleans?.includes(field)) {
      if (typeof value !== "boolean") problems.push(`"${field}" is ${JSON.stringify(value)}, stored as ${value ? "true" : "false"}`);
    } else if (typeof value !== "string") {
      problems.push(`"${field}" is ${JSON.stringify(value)}, stored as text`);
    }
  }
  return problems;
}
