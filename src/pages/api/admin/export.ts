import type { APIRoute } from "astro";
import { getAllBookRequests, getAllLeads, getBooks, getEvents } from "../../../lib/kv.ts";
import { isAdminEmail } from "../../../lib/auth.ts";

/**
 * TEMPORARY, for the move to Cloudflare: downloads every event, book, book
 * request and lead as one JSON file, which `npm run db:import` loads into D1.
 * Sign-in sessions are left out. Remove this route once the move is done.
 */
export const GET: APIRoute = async ({ locals }) => {
  if (!isAdminEmail(locals.user?.email)) {
    return new Response(JSON.stringify({ error: "Forbidden" }), {
      status: 403,
      headers: { "Content-Type": "application/json" },
    });
  }

  const [events, books, bookRequests, leads] = await Promise.all([
    getEvents(),
    getBooks(),
    getAllBookRequests(),
    getAllLeads(),
  ]);
  const exportedAt = new Date().toISOString();

  return new Response(JSON.stringify({ exportedAt, events, books, bookRequests, leads }, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="ulzii-export-${exportedAt.slice(0, 10)}.json"`,
      // The file holds people's names, emails and phone numbers.
      "Cache-Control": "no-store",
    },
  });
};
