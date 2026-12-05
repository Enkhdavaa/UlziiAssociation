-- Initial schema, moved over from Deno KV.
--
-- Apply with `npm run db:migrate:local` (local dev) or `npm run db:migrate:remote`.
--
-- Records in KV were stored as whole objects without validation, so every
-- column except the keys may be NULL: a field missing from an old record reads
-- back as missing, as it did in KV. The column-to-field mapping lives in
-- src/lib/tables.ts.

-- Event IDs are slugs made from the title, date and time (they appear in URLs),
-- not generated IDs.
CREATE TABLE events (
  id TEXT NOT NULL PRIMARY KEY,
  title TEXT,
  date TEXT,
  time TEXT,
  end_time TEXT,
  location TEXT,
  description TEXT,
  accepts_volunteers INTEGER, -- 0 or 1
  fixed_book TEXT
);

CREATE TABLE books (
  id TEXT NOT NULL PRIMARY KEY,
  title TEXT,
  language TEXT,
  description TEXT,
  status TEXT
);

CREATE TABLE book_requests (
  id TEXT NOT NULL PRIMARY KEY,
  book_id TEXT,
  book_title TEXT,
  name TEXT,
  email TEXT,
  message TEXT,
  created_at TEXT
);

-- Volunteer sign-ups. In KV they were keyed by [event ID, lead ID], so the same
-- pair is the key here. There is no foreign key to events on purpose: sign-ups
-- outlive a deleted event, as they did in KV.
CREATE TABLE leads (
  event_id TEXT NOT NULL,
  id TEXT NOT NULL,
  name TEXT,
  email TEXT,
  phone TEXT,
  country_code TEXT,
  message TEXT,
  book TEXT,
  date TEXT,
  time TEXT,
  created_at TEXT,
  PRIMARY KEY (event_id, id)
);

-- Sign-in sessions. The browser holds only the random ID; the user is stored
-- here. Rows past expires_at (milliseconds since the epoch) are ignored on read
-- and cleared out when new sessions are created.
CREATE TABLE sessions (
  id TEXT NOT NULL PRIMARY KEY,
  user_json TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE INDEX sessions_expires_at ON sessions (expires_at);
