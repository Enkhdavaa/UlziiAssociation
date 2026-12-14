import type { APIRoute } from "astro";
import { saveCelebrationSetting } from "../../../lib/kv.ts";
import { isCelebrationSetting } from "../../../lib/celebrations.ts";
import { isAdminEmail } from "../../../lib/auth.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

/** Sets the site's celebration theme: "auto", "off" or one celebration's name */
export const POST: APIRoute = async ({ request, locals }) => {
  if (!isAdminEmail(locals.user?.email)) return json({ error: "Forbidden" }, 403);

  let body: { setting?: unknown };
  try {
    body = await request.json();
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }
  if (!isCelebrationSetting(body?.setting)) return json({ error: "Unknown theme" }, 400);

  await saveCelebrationSetting(body.setting);
  return json({ ok: true });
};
