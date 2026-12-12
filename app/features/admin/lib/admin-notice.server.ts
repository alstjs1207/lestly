import { createCookie } from "react-router";

const cookie = createCookie("lestly_admin_notice", {
  path: "/admin",
  httpOnly: true,
  sameSite: "lax",
  maxAge: 60,
  secrets: process.env.SESSION_SECRET ? [process.env.SESSION_SECRET] : [],
});

export async function adminNoticeHeaders(to: string, message: string, headers = new Headers()) {
  const notice = { to, message: message.slice(0, 240), id: crypto.randomUUID() };
  headers.append("Set-Cookie", await cookie.serialize(notice));
  return { headers };
}

export async function readAdminNotice(request: Request) {
  const headers = new Headers();
  const value = await cookie.parse(request.headers.get("Cookie"));
  const url = new URL(request.url);
  if (typeof value?.message !== "string" || typeof value.id !== "string" ||
      value.to !== url.pathname + url.search) return { notice: null, headers };
  headers.append("Set-Cookie", await cookie.serialize("", { maxAge: 0 }));
  headers.set("Cache-Control", "private, no-store");
  return { notice: { message: value.message, id: value.id }, headers };
}
