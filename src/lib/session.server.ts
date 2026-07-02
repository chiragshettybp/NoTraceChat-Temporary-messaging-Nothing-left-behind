import type { CookieSerializeOptions } from "@tanstack/react-start/server";

export const SESSION_COOKIE_NAME = "ntc_session";

export type DashboardSession = {
  dashboardId: string;
  expiresAt: string; // ISO
};

export function getSessionConfig() {
  const password = process.env.SESSION_SECRET;
  if (!password) throw new Error("SESSION_SECRET not configured");
  const cookie: CookieSerializeOptions & { name?: string } = {
    httpOnly: true,
    sameSite: "lax",
    secure: true,
    path: "/",
  };
  return {
    password,
    name: SESSION_COOKIE_NAME,
    cookie,
  };
}
