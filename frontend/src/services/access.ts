import type { Profile } from "./types";

/** Everyone may read these. They hold public guidance, never account records. */
export const publicPages = ["/support", "/loans"];

const shared = ["/dashboard", "/action-rooms", "/settings", ...publicPages];
const pages: Record<string, string[]> = {
  farmer: [...shared, "/assistant", "/farms", "/monitoring", "/planning", "/marketplace", "/auctions"],
  trader: [...shared, "/marketplace", "/auctions"],
  bank: [...shared, "/monitoring"],
};
const known = [...new Set(Object.values(pages).flat())];

/** Pages this visitor can use. The server checks every request again; this only avoids offering dead ends. */
export function mayOpen(user: Profile | null, path: string) {
  if (publicPages.includes(path) || !known.includes(path)) return true;
  if (!user) return false;
  if (user.demo && path === "/settings") return false;
  return (pages[user.role] ?? known).includes(path);
}

/** Where to go after signing in. Only this site's own workspace pages are accepted. */
export function returnPath(search: string) {
  const next = new URLSearchParams(search).get("next") ?? "";
  return known.includes(next.split(/[?#]/)[0]) ? next : "/dashboard";
}
