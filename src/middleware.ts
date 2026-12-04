import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { STAFF_COOKIE, hashToken, isPublicPath } from "@/lib/staff-auth";
import { MEMBER_COOKIE, isMemberPath, signInPathFor } from "@/lib/member-auth";

/**
 * Sign-up and sign-in pages and candidate interview links are open to anyone. The worker app and
 * the facility portal need a student or facility sign-in (or a staff sign-in, for staff checking a
 * view). Everything else needs a staff sign-in. The pages themselves check who may see what.
 */
export async function middleware(req: NextRequest) {
  const path = req.nextUrl.pathname;
  if (isPublicPath(path)) return NextResponse.next();

  if (isMemberPath(path)) {
    const mt = req.cookies.get(MEMBER_COOKIE)?.value;
    const m = mt ? await db.memberSession.findUnique({ where: { tokenHash: hashToken(mt) }, select: { expiresAt: true } }) : null;
    if (m && m.expiresAt > new Date()) return NextResponse.next();
  }

  const token = req.cookies.get(STAFF_COOKIE)?.value;
  const s = token ? await db.staffSession.findUnique({ where: { tokenHash: hashToken(token) }, select: { expiresAt: true, staff: { select: { active: true, mustChangePassword: true } } } }) : null;
  const ok = s && s.expiresAt > new Date() && s.staff.active;

  if (!ok) {
    if (path.startsWith("/api/")) return new NextResponse("Sign in first", { status: 401 });
    const url = req.nextUrl.clone();
    url.pathname = signInPathFor(path);
    url.search = url.pathname !== "/login" ? "" : `?next=${encodeURIComponent(path + req.nextUrl.search)}`;
    const res = NextResponse.redirect(url);
    if (token) res.cookies.delete(STAFF_COOKIE);
    return res;
  }

  // A password someone else has seen (new account or reset) is changed before anything else.
  if (s.staff.mustChangePassword && path !== "/account" && !path.startsWith("/api/")) {
    const url = req.nextUrl.clone();
    url.pathname = "/account";
    url.search = "?first=1";
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  runtime: "nodejs",
  // Video uploads skip middleware: Next.js copies a request body for middleware and breaks on
  // anything over about 10 MB, which a 1 to 3 minute recording easily is. Those routes check the
  // staff sign-in themselves (or the candidate's private link).
  matcher: ["/((?!_next/static|_next/image|api/video/upload|api/interview/clip|api/apply/clip).*)"],
};
