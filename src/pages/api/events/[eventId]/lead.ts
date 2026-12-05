import type { APIRoute } from "astro";
import type { Book } from "../../../../lib/kv.ts";
import {
  booksVolunteersCanPick,
  getBook,
  getBookSessions,
  getEvent,
  saveBook,
  saveLead,
} from "../../../../lib/kv.ts";
import { DEFAULT_LOCALE, isValidLocale, useTranslations } from "../../../../i18n/utils.ts";

const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

const err = (msg: string) =>
  new Response(JSON.stringify({ error: msg }), {
    status: 400,
    headers: { "Content-Type": "application/json" },
  });

export const POST: APIRoute = async ({ request, params, redirect }) => {
  const eventId = params.eventId!;

  const formData = await request.formData();
  const name = formData.get("name")?.toString();
  const email = formData.get("email")?.toString();
  const phone = formData.get("phone")?.toString();
  const countryCode = formData.get("countryCode")?.toString() ?? "+31";
  const message = formData.get("message")?.toString() ?? "";
  const bookId = formData.get("bookId")?.toString() ?? "";
  const date = formData.get("date")?.toString() ?? "";
  const time = formData.get("time")?.toString() ?? "";

  if (!name || !email || !phone) return err("Missing required fields");
  if (name.length > 100) return err("Name is too long");
  if (!isEmail(email) || email.length > 254) return err("Invalid email address");
  if (phone.length > 30 || countryCode.length > 10) return err("Invalid phone number");
  if (message.length > 1000) return err("Message is too long (max 1000 characters)");

  const langParam = formData.get("lang")?.toString();
  const lang = isValidLocale(langParam) ? langParam : DEFAULT_LOCALE;

  const event = await getEvent(eventId);
  if (!event) return err("This event no longer exists");

  // The book is set by the event, chosen from the library, or the volunteer's own.
  let book = useTranslations(lang)("lead.ownBook");
  let libraryBook: Book | null = null;
  if (event.fixedBook) {
    book = event.fixedBook;
  } else if (bookId) {
    // Check again here: someone else may have taken the book since the form was opened.
    const [found, sessions] = await Promise.all([getBook(bookId), getBookSessions()]);
    if (!found || booksVolunteersCanPick([found], sessions).length === 0) {
      return err("This book is no longer available. Please go back and choose another one.");
    }
    libraryBook = found;
    book = found.title;
  }

  await saveLead({ eventId, name, email, phone, countryCode, message, book, date, time });

  // Keep the book off the shelf until the session, so no family claims it first.
  if (libraryBook) await saveBook({ ...libraryBook, status: "using" });

  return redirect(`/${lang}/event?success=1`);
};
