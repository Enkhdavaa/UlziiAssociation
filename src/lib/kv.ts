/**
 * Data layer for events, books, book requests and volunteer sign-ups (leads).
 *
 * The data lives in Cloudflare D1, bound as `DB` in wrangler.jsonc. This file
 * used to wrap Deno KV, and it keeps the names and behaviour the KV version
 * had: saves overwrite the whole record, and lists come back in the order KV
 * listed them (by key).
 */
import { env } from "cloudflare:workers";
import {
  BOOK_REQUESTS,
  BOOKS,
  EVENTS,
  LEADS,
  fromRow,
  selectSql,
  type SqlValue,
  type TableSpec,
  toValues,
  upsertSql,
} from "./tables.ts";

export const BOOK_STATUSES = ["available", "reserved", "given", "using"] as const;
export type BookStatus = typeof BOOK_STATUSES[number];

export interface Book {
  id: string;
  title: string;
  language: string;
  description: string;
  status: BookStatus;
}

export interface BookRequest {
  id: string;
  bookId: string;
  bookTitle: string;
  name: string;
  email: string;
  message: string;
  createdAt: string;
}

export interface LeadRegistration {
  id: string;
  eventId: string;
  name: string;
  email: string;
  phone: string;
  countryCode: string;
  message: string;
  book: string;
  date: string;
  time: string;
  createdAt: string;
}

export interface Event {
  id: string;
  title: string;
  date: string;
  location: string;
  description: string;
  time: string;
  endTime?: string;
  acceptsVolunteers?: boolean;
  /** A book set for this event (e.g. National Reading Day). When given, volunteers don't pick a library book. */
  fixedBook?: string;
}

export function getDb(): D1Database {
  return env.DB;
}

async function selectAll<T>(spec: TableSpec, clause: string, ...params: SqlValue[]): Promise<T[]> {
  const { results } = await getDb()
    .prepare(`${selectSql(spec)} ${clause}`)
    .bind(...params)
    .all<Record<string, unknown>>();
  return results.map((row) => fromRow<T>(spec, row));
}

async function selectOne<T>(spec: TableSpec, clause: string, ...params: SqlValue[]): Promise<T | null> {
  const row = await getDb()
    .prepare(`${selectSql(spec)} ${clause}`)
    .bind(...params)
    .first<Record<string, unknown>>();
  return row ? fromRow<T>(spec, row) : null;
}

async function upsert(spec: TableSpec, record: object): Promise<void> {
  await getDb().prepare(upsertSql(spec)).bind(...toValues(spec, record)).run();
}

async function run(sql: string, ...params: SqlValue[]): Promise<void> {
  await getDb().prepare(sql).bind(...params).run();
}

// ── Events ────────────────────────────────────────────────────────────────────

export async function getEvents(): Promise<Event[]> {
  const events = await selectAll<Event>(EVENTS, "ORDER BY id");
  return events.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
}

export async function getEvent(id: string): Promise<Event | null> {
  return await selectOne<Event>(EVENTS, "WHERE id = ?", id);
}

export async function saveEvent(event: Event): Promise<void> {
  await upsert(EVENTS, event);
}

export async function deleteEvent(id: string): Promise<void> {
  await run("DELETE FROM events WHERE id = ?", id);
}

// ── Books ─────────────────────────────────────────────────────────────────────

export async function getBooks(): Promise<Book[]> {
  return await selectAll<Book>(BOOKS, "ORDER BY id");
}

export async function getBook(id: string): Promise<Book | null> {
  return await selectOne<Book>(BOOKS, "WHERE id = ?", id);
}

export async function saveBook(book: Book): Promise<void> {
  const id = book.id || crypto.randomUUID();
  await upsert(BOOKS, { ...book, id });
}

export async function deleteBook(id: string): Promise<void> {
  await run("DELETE FROM books WHERE id = ?", id);
}

// ── Book Requests ─────────────────────────────────────────────────────────────

export async function saveBookRequest(
  data: Omit<BookRequest, "id" | "createdAt">,
): Promise<BookRequest> {
  const id = crypto.randomUUID();
  const request: BookRequest = {
    ...data,
    id,
    createdAt: new Date().toISOString(),
  };
  await upsert(BOOK_REQUESTS, request);
  return request;
}

export async function getAllBookRequests(): Promise<BookRequest[]> {
  return await selectAll<BookRequest>(BOOK_REQUESTS, "ORDER BY id");
}

export async function deleteBookRequest(id: string): Promise<void> {
  await run("DELETE FROM book_requests WHERE id = ?", id);
}

// ── Leads ─────────────────────────────────────────────────────────────────────

export async function saveLead(
  data: Omit<LeadRegistration, "id" | "createdAt">,
): Promise<LeadRegistration> {
  const id = crypto.randomUUID();
  const lead: LeadRegistration = {
    ...data,
    id,
    createdAt: new Date().toISOString(),
  };
  await upsert(LEADS, lead);
  return lead;
}

export async function getLeads(eventId: string): Promise<LeadRegistration[]> {
  return await selectAll<LeadRegistration>(LEADS, "WHERE event_id = ? ORDER BY id", eventId);
}

export async function getAllLeads(): Promise<LeadRegistration[]> {
  return await selectAll<LeadRegistration>(LEADS, "ORDER BY event_id, id");
}

export async function updateLead(lead: LeadRegistration): Promise<void> {
  await upsert(LEADS, lead);
}

export async function deleteLead(eventId: string, id: string): Promise<void> {
  await run("DELETE FROM leads WHERE event_id = ? AND id = ?", eventId, id);
}

// ── Books read at sessions ────────────────────────────────────────────────────

/**
 * Leads store the book's title, so books are matched by title. Two copies of
 * the same book share a title, and once the story has been read neither copy
 * should be offered again.
 */
export const bookTitleKey = (title: string) => title.trim().toLowerCase();

/**
 * Which books volunteers have chosen for a session, past or upcoming, keyed by
 * `bookTitleKey`, each with the sessions it was chosen for (oldest first).
 * Sign-ups for events that have since been deleted don't count.
 */
export async function getBookSessions(): Promise<Map<string, Event[]>> {
  const [events, leads] = await Promise.all([getEvents(), getAllLeads()]);
  const eventsById = new Map(events.map((e) => [e.id, e]));
  const sessions = new Map<string, Event[]>();
  for (const lead of leads) {
    const event = eventsById.get(lead.eventId);
    if (!event || !lead.book?.trim()) continue;
    const key = bookTitleKey(lead.book);
    const list = sessions.get(key) ?? [];
    if (!list.includes(event)) list.push(event);
    sessions.set(key, list);
  }
  for (const list of sessions.values()) {
    list.sort((a, b) => a.date.localeCompare(b.date));
  }
  return sessions;
}

/** Library books a volunteer can still choose: available to hand out, and not read at any session yet. */
export function booksVolunteersCanPick(books: Book[], sessions: Map<string, Event[]>): Book[] {
  return books.filter((b) =>
    (b.status ?? "available") === "available" && !sessions.has(bookTitleKey(b.title))
  );
}

/**
 * When a book is renamed, keep the sign-ups that chose it pointing at it.
 * If another copy still has the old title, the sign-ups stay with that copy.
 */
export async function renameBookInLeads(bookId: string, oldTitle: string, newTitle: string): Promise<void> {
  if (bookTitleKey(oldTitle) === bookTitleKey(newTitle)) return;
  const otherCopies = (await getBooks()).filter((b) =>
    b.id !== bookId && bookTitleKey(b.title) === bookTitleKey(oldTitle)
  );
  if (otherCopies.length > 0) return;
  for (const lead of await getAllLeads()) {
    if (lead.book && bookTitleKey(lead.book) === bookTitleKey(oldTitle)) {
      await updateLead({ ...lead, book: newTitle });
    }
  }
}
