import { ADMIN_EMAIL } from "astro:env/server";
import { getDb } from "./kv.ts";

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  picture?: string;
  provider: "google";
}

// The browser only ever holds a random session ID. Who that ID belongs to is
// kept server-side in D1, so a hand-made cookie can't claim to be anyone.
export const SESSION_COOKIE = "session";
export const SESSION_MAX_AGE = 60 * 60 * 24 * 7; // seconds

const isSessionId = (id: string) => /^[0-9a-f]{64}$/.test(id);

export async function createSession(user: SessionUser): Promise<string> {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const id = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  const now = Date.now();
  const db = getDb();
  await db.batch([
    // Nothing removes expired rows by itself, so clear them out as new ones come in.
    db.prepare("DELETE FROM sessions WHERE expires_at < ?").bind(now),
    db.prepare("INSERT INTO sessions (id, user_json, expires_at) VALUES (?, ?, ?)")
      .bind(id, JSON.stringify(user), now + SESSION_MAX_AGE * 1000),
  ]);
  return id;
}

export async function getSessionUser(id: string | undefined): Promise<SessionUser | null> {
  if (!id || !isSessionId(id)) return null;
  const row = await getDb()
    .prepare("SELECT user_json FROM sessions WHERE id = ? AND expires_at >= ?")
    .bind(id, Date.now())
    .first<{ user_json: string }>();
  return row ? JSON.parse(row.user_json) as SessionUser : null;
}

export async function deleteSession(id: string | undefined): Promise<void> {
  if (!id || !isSessionId(id)) return;
  await getDb().prepare("DELETE FROM sessions WHERE id = ?").bind(id).run();
}

// Admins are listed by email in the ADMIN_EMAIL env var (comma-separated).
export function isAdminEmail(email: string | undefined | null): boolean {
  if (!email) return false;
  const adminEmails = (ADMIN_EMAIL ?? "")
    .split(",")
    .map((e: string) => e.trim())
    .filter(Boolean);
  return adminEmails.includes(email);
}
