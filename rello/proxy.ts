import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/auth/constants";

/**
 * A quick, optimistic check: no cookie, no dashboard or connect page. It can't tell a good cookie from a stale one
 * (that needs the database), so the page checks the session for real.
 */
export function proxy(request: NextRequest) {
  if (!request.cookies.has(SESSION_COOKIE)) {
    return NextResponse.redirect(new URL("/signup", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/dashboard/:path*", "/connect/:path*"],
};
