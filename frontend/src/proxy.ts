import { NextResponse, type NextRequest } from "next/server";

export const config = { matcher: "/api/:path*" };

/** Tells the backend which visitor a forwarded request belongs to, so visitors do not share rate limits. */
export function proxy(request: NextRequest) {
  const secret = process.env.PROXY_SHARED_SECRET;
  // Vercel sets this header itself and discards any value a visitor sends.
  const visitor = request.headers.get("x-vercel-forwarded-for")?.split(",")[0].trim();
  const headers = new Headers(request.headers);
  headers.delete("x-agrivision-proxy-secret");
  headers.delete("x-agrivision-visitor");
  if (secret && visitor) {
    headers.set("x-agrivision-proxy-secret", secret);
    headers.set("x-agrivision-visitor", visitor);
  }
  return NextResponse.next({ request: { headers } });
}
