/// <reference lib="deno.unstable" />

import { isCelebrationSetting } from "./celebrations.ts";
import type { CelebrationSetting } from "./celebrations.ts";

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

let _kv: Deno.Kv | null = null;

export async function getKv(): Promise<Deno.Kv> {
  if (!_kv) _kv = await Deno.openKv();
  return _kv;
}

// ── Events ────────────────────────────────────────────────────────────────────

export async function getEvents(): Promise<Event[]> {
  const kv = await getKv();
  const events: Event[] = [];
  for await (const entry of kv.list<Event>({ prefix: ["events"] })) {
    events.push(entry.value);
  }
  return events.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
}

export async function getEvent(id: string): Promise<Event | null> {
  const kv = await getKv();
  const entry = await kv.get<Event>(["events", id]);
  return entry.value;
}

export async function saveEvent(event: Event): Promise<void> {
  const kv = await getKv();
  await kv.set(["events", event.id], event);
}

export async function deleteEvent(id: string): Promise<void> {
  const kv = await getKv();
  await kv.delete(["events", id]);
}

// ── Books ─────────────────────────────────────────────────────────────────────

export async function getBooks(): Promise<Book[]> {
  const kv = await getKv();
  const books: Book[] = [];
  for await (const entry of kv.list<Book>({ prefix: ["books"] })) {
    books.push(entry.value);
  }
  return books;
}

export async function getBook(id: string): Promise<Book | null> {
  const kv = await getKv();
  const entry = await kv.get<Book>(["books", id]);
  return entry.value;
}

export async function saveBook(book: Book): Promise<void> {
  const kv = await getKv();
  const id = book.id || crypto.randomUUID();
  await kv.set(["books", id], { ...book, id });
}

export async function deleteBook(id: string): Promise<void> {
  const kv = await getKv();
  await kv.delete(["books", id]);
}

// ── Book Requests ─────────────────────────────────────────────────────────────

export async function saveBookRequest(
  data: Omit<BookRequest, "id" | "createdAt">,
): Promise<BookRequest> {
  const kv = await getKv();
  const id = crypto.randomUUID();
  const request: BookRequest = {
    ...data,
    id,
    createdAt: new Date().toISOString(),
  };
  await kv.set(["book-requests", id], request);
  return request;
}

export async function getAllBookRequests(): Promise<BookRequest[]> {
  const kv = await getKv();
  const results: BookRequest[] = [];
  for await (const entry of kv.list<BookRequest>({
    prefix: ["book-requests"],
  })) {
    results.push(entry.value);
  }
  return results;
}

export async function deleteBookRequest(id: string): Promise<void> {
  const kv = await getKv();
  await kv.delete(["book-requests", id]);
}

// ── Leads ─────────────────────────────────────────────────────────────────────

export async function saveLead(
  data: Omit<LeadRegistration, "id" | "createdAt">,
): Promise<LeadRegistration> {
  const kv = await getKv();
  const id = crypto.randomUUID();
  const lead: LeadRegistration = {
    ...data,
    id,
    createdAt: new Date().toISOString(),
  };
  await kv.set(["leads", data.eventId, id], lead);
  return lead;
}

export async function getLeads(eventId: string): Promise<LeadRegistration[]> {
  const kv = await getKv();
  const results: LeadRegistration[] = [];
  for await (const entry of kv.list<LeadRegistration>({
    prefix: ["leads", eventId],
  })) {
    results.push(entry.value);
  }
  return results;
}

export async function getAllLeads(): Promise<LeadRegistration[]> {
  const kv = await getKv();
  const results: LeadRegistration[] = [];
  for await (const entry of kv.list<LeadRegistration>({ prefix: ["leads"] })) {
    results.push(entry.value);
  }
  return results;
}

export async function updateLead(lead: LeadRegistration): Promise<void> {
  const kv = await getKv();
  await kv.set(["leads", lead.eventId, lead.id], lead);
}

export async function deleteLead(eventId: string, id: string): Promise<void> {
  const kv = await getKv();
  await kv.delete(["leads", eventId, id]);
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

// ── Site settings ─────────────────────────────────────────────────────────────

/**
 * The admin's choice of celebration theme; see lib/celebrations.ts. Every
 * visitor page reads it, and a theme is only decoration, so anything that is
 * not a known setting (unset, a theme since renamed, KV failing) means "auto"
 * rather than an error page.
 */
export async function getCelebrationSetting(): Promise<CelebrationSetting> {
  try {
    const kv = await getKv();
    const entry = await kv.get(["settings", "celebration"]);
    return isCelebrationSetting(entry.value) ? entry.value : "auto";
  } catch (err) {
    console.error("Could not read the celebration setting; using auto.", err);
    return "auto";
  }
}

export async function saveCelebrationSetting(setting: CelebrationSetting): Promise<void> {
  const kv = await getKv();
  await kv.set(["settings", "celebration"], setting);
}
