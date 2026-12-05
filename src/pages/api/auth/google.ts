import type { APIRoute } from "astro";
import { GOOGLE_CLIENT_ID } from "astro:env/server";

export const GET: APIRoute = ({ redirect, url, cookies }) => {
  if (!GOOGLE_CLIENT_ID) {
    console.error("GOOGLE_CLIENT_ID is not configured");
    return redirect("/login?error=not_configured");
  }

  const state = crypto.randomUUID();
  const redirectTo = url.searchParams.get("redirect") ?? "/";

  cookies.set("oauth_state", state, {
    path: "/",
    httpOnly: true,
    maxAge: 60 * 10,
    sameSite: "lax",
    secure: import.meta.env.PROD,
  });

  cookies.set("oauth_redirect", redirectTo, {
    path: "/",
    httpOnly: true,
    maxAge: 60 * 10,
    sameSite: "lax",
    secure: import.meta.env.PROD,
  });

  const params = new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID,
    redirect_uri: `${url.origin}/api/auth/callback/google`,
    response_type: "code",
    scope: "openid email profile",
    access_type: "online",
    state,
  });

  return redirect(
    `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
  );
};
