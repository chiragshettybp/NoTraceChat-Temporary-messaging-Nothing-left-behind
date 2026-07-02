

export const SESSION_COOKIE_NAME = "ntc_session";
export const VISITOR_COOKIE_NAME = "ntc_visitor";

export type DashboardSession = {
  dashboardId: string;
  expiresAt: string; // ISO
};

export type VisitorSession = {
  chats: Record<string, string>; // dashboardId -> chatId
};

function baseCookie() {
  return {
    httpOnly: true,
    sameSite: "strict" as const,
    secure: true,
    path: "/",
  };
}

export function getSessionConfig() {
  const password = process.env.SESSION_SECRET;
  if (!password) throw new Error("SESSION_SECRET not configured");
  return { password, name: SESSION_COOKIE_NAME, cookie: baseCookie() };
}

export function getVisitorSessionConfig() {
  const password = process.env.SESSION_SECRET;
  if (!password) throw new Error("SESSION_SECRET not configured");
  return { password, name: VISITOR_COOKIE_NAME, cookie: baseCookie() };
}

