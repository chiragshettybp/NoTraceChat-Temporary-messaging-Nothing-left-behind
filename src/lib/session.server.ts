

export const SESSION_COOKIE_NAME = "ntc_session";

export type DashboardSession = {
  dashboardId: string;
  expiresAt: string; // ISO
};

export function getSessionConfig() {
  const password = process.env.SESSION_SECRET;
  if (!password) throw new Error("SESSION_SECRET not configured");
  return {
    password,
    name: SESSION_COOKIE_NAME,
    cookie: {
      httpOnly: true,
      sameSite: "lax" as const,
      secure: true,
      path: "/",
    },
  };
}
