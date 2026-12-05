# Ulzii Association

Website for the Ulzii Association — a non-profit organization connecting people from Mongolia and the Netherlands through cultural exchange, community events, and a shared book library.

## Tech Stack

- **[Astro](https://astro.build/)** — SSR framework (`output: "server"`)
- **[Cloudflare Workers](https://developers.cloudflare.com/workers/)** — runtime, through `@astrojs/cloudflare`
- **[Cloudflare D1](https://developers.cloudflare.com/d1/)** — SQLite database for events, books, book requests, leads and sign-in sessions
- **Three-language i18n** — Mongolian (`/mn`), English (`/en`), Dutch (`/nl`)

## Getting Started

Requires [Node.js](https://nodejs.org/) 22.18 or newer.

```bash
npm install

# Local settings and secrets (git-ignored). The example holds test values only.
cp .dev.vars.example .dev.vars

# Create the tables in the local D1 database (kept in .wrangler/state)
npm run db:migrate:local

# Optional: fill it with the sample data
npm run db:import -- scripts/sample-export.json --local

# Start the dev server on the Workers runtime (http://localhost:8080)
npm run dev
```

| Command                     | What it does                                                    |
| --------------------------- | --------------------------------------------------------------- |
| `npm run dev`               | Dev server, running the site in `workerd` with the local D1     |
| `npm run build`             | Production build into `dist/`                                   |
| `npm run preview`           | Runs the production build locally on the Workers runtime        |
| `npm run check`             | Generates the Worker types and type-checks the project          |
| `npm run cf-typegen`        | Regenerates `worker-configuration.d.ts` (git-ignored) for your editor |
| `npm run db:migrate:local`  | Applies `migrations/` to the local D1 database                  |
| `npm run db:migrate:remote` | Applies `migrations/` to the D1 database on Cloudflare          |
| `npm run db:import -- <file> --local \| --remote \| --dry-run` | Loads an export (see below) into D1 |

### Secrets

The site reads these at request time through `astro:env/server` (declared in `astro.config.mjs`), so none of them are built into the bundle:

| Name                   | Used for                                          |
| ---------------------- | ------------------------------------------------- |
| `GOOGLE_CLIENT_ID`     | Google sign-in                                    |
| `GOOGLE_CLIENT_SECRET` | Google sign-in                                    |
| `ADMIN_EMAIL`          | Comma-separated emails allowed into `/admin`      |
| `RESEND_API_KEY`       | Sending contact form messages through Resend      |
| `CONTACT_EMAIL`        | Where contact form messages go                    |

Locally they come from `.dev.vars`. On Cloudflare, set them as secrets on the Worker (dashboard → the Worker → Settings → Variables and Secrets, or `npx wrangler secret put NAME`). Without the Google values sign-in fails with an error; without the Resend values the contact form answers with an error.

### Admin panel locally

Google sign-in needs a real OAuth client, so locally you can add a session by hand instead. Set `ADMIN_EMAIL=admin@example.test` in `.dev.vars`, then:

```bash
SID=$(node -e 'console.log(require("crypto").randomBytes(32).toString("hex"))')
npx wrangler d1 execute DB --local --command "INSERT INTO sessions (id, user_json, expires_at) VALUES ('$SID', '{\"id\":\"local\",\"name\":\"Local Admin\",\"email\":\"admin@example.test\",\"provider\":\"google\"}', $(node -e 'console.log(Date.now() + 7*864e5)'))"
echo "$SID"
```

In the browser's dev tools, add a cookie named `session` with that value for `localhost`, then open `/admin`.

## Project Structure

```
migrations/           # D1 schema (applied with wrangler d1 migrations)
scripts/
├── import-data.ts    # Loads an export JSON into D1
└── sample-export.json
src/
├── components/       # Shared UI components (Header, Footer, EventCard)
├── i18n/             # Translation dictionaries (en.ts, mn.ts, nl.ts) + utils
├── layouts/          # MainLayout wrapping all pages
├── lib/
│   ├── auth.ts       # Sign-in sessions (stored in D1) and the admin check
│   ├── kv.ts         # Data layer on D1 (events, books, book requests, leads)
│   ├── tables.ts     # How records map onto D1 columns
│   └── utils.ts      # Shared utilities (formatDate, formatTime)
├── pages/
│   ├── [lang]/       # Localized pages — home, event, books, contact, support
│   ├── admin/        # Admin panel
│   ├── api/          # API endpoints (auth, admin, book requests, contact, volunteer leads)
│   ├── event/        # Legacy routes (redirect to /mn/event)
│   └── books/        # Legacy routes (redirect to /mn/books)
└── styles/           # Global CSS (forms, layout)
wrangler.jsonc        # Worker name, D1 binding
```

## Localization

All UI text is translated. The default locale is Mongolian (`/mn`).

To update or add translations, edit the files in `src/i18n/`:

- `en.ts` — source of truth; defines all translation keys
- `mn.ts` — Mongolian translations (`satisfies Translations`)
- `nl.ts` — Dutch translations (`satisfies Translations`)

Adding a new key: add it to `en.ts` first, then TypeScript will flag missing keys in `mn.ts` and `nl.ts`.

## Features

### Events

Upcoming events are listed at `/[lang]/event`. Past events are automatically hidden. Each event can accept a volunteer storyteller via the lead sign-up form at `/[lang]/event/monthly-book-reading/lead`.

### Book Library

Community-donated books are browsable at `/[lang]/books`. Visitors can request a book; the team arranges pickup. Book status: `available`, `using`, or `reserved`.

### Donate Books

Members can donate books by contacting the association via `/[lang]/support/donate-books`.

## Data (Cloudflare D1)

All data is stored in one D1 database, bound to the Worker as `DB` (see `wrangler.jsonc`). The schema is in `migrations/`, and the data layer in `src/lib/kv.ts`.

| Table           | Contents                                                     |
| --------------- | ------------------------------------------------------------ |
| `events`        | Events with date, time, location; the ID is a slug used in URLs |
| `books`         | Book library with title, language, status                    |
| `book_requests` | Requests to borrow a book                                    |
| `leads`         | Volunteer sign-ups, keyed by event ID and lead ID            |
| `sessions`      | Sign-in sessions, with an expiry that is checked on every read |

To change the schema, add a new numbered file to `migrations/` (never edit one that has been applied), update `src/lib/tables.ts`, and run `npm run db:migrate:local` and, before deploying, `npm run db:migrate:remote`.

### Importing data

`npm run db:import -- <export.json> --local` (or `--remote`) loads a JSON file with `events`, `books`, `bookRequests` and `leads` lists into D1. It **replaces** everything in those four tables, so running it again leaves D1 matching the newer file; sign-in sessions are kept. It warns about fields that have no column, and refuses files with missing or repeated IDs. Use `--dry-run` to check a file without touching any database.

Exports hold volunteers' and visitors' names, emails and phone numbers: keep them out of the repository and delete them when you're done.

## Deployment

The site is deployed by Cloudflare Workers Builds, which builds (`npm run build`) and deploys (`npx wrangler deploy`) every push to `master`. Schema changes are not applied automatically: run `npm run db:migrate:remote` before merging a change that adds a migration.
