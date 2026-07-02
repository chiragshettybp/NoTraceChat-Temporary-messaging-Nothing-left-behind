// Public server functions for the /onlyadmin module.
// All admin logic lives here; supabaseAdmin is loaded inside handlers only.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const PIN_RE = /^\d{6}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function getIp(): Promise<string> {
  const { getRequestIP } = await import("@tanstack/react-start/server");
  return getRequestIP({ xForwardedFor: true }) ?? "unknown";
}

async function getUA(): Promise<string> {
  const { getRequestHeader } = await import("@tanstack/react-start/server");
  return getRequestHeader("user-agent") ?? "";
}

async function audit(
  action: string,
  opts: {
    adminId?: string | null;
    email?: string | null;
    targetType?: string;
    targetId?: string;
    before?: unknown;
    after?: unknown;
    metadata?: unknown;
  } = {},
) {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("admin_audit_log").insert({
      admin_id: opts.adminId ?? null,
      admin_email: opts.email ?? null,
      action,
      target_type: opts.targetType ?? null,
      target_id: opts.targetId ?? null,
      before: (opts.before as never) ?? null,
      after: (opts.after as never) ?? null,
      metadata: (opts.metadata as never) ?? null,
      ip: await getIp(),
      user_agent: await getUA(),
    });
  } catch {
    // audit best-effort
  }
}

/**
 * Seeds the initial super_admin from ADMIN_SEED_EMAIL + ADMIN_SEED_PIN env vars
 * IF no admin_users row exists. Idempotent and safe to call on every login attempt.
 */
async function seedIfNeeded() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { hashAdminPin } = await import("./admin.server");
  const { count } = await supabaseAdmin
    .from("admin_users")
    .select("id", { count: "exact", head: true });
  if ((count ?? 0) > 0) return;

  const email = process.env.ADMIN_SEED_EMAIL;
  const pin = process.env.ADMIN_SEED_PIN;
  if (!email || !pin || !EMAIL_RE.test(email) || !PIN_RE.test(pin)) return;

  const { hash, salt, algo } = await hashAdminPin(pin);
  await supabaseAdmin.from("admin_users").insert({
    email: email.toLowerCase(),
    pin_hash: hash,
    pin_salt: salt,
    pin_algo: algo,
    role: "super_admin",
  });
  await audit("admin.seed", { email: email.toLowerCase() });
}

// ---------------- adminLogin ----------------
export const adminLogin = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z
      .object({
        email: z.string().trim().toLowerCase().regex(EMAIL_RE, "Invalid email"),
        pin: z.string().regex(PIN_RE, "PIN must be 6 digits"),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { verifyAdminPin, getAdminSession, checkLoginBucket, clearLoginBucket } =
      await import("./admin.server");

    const ip = await getIp();
    const bucket = checkLoginBucket(ip);
    if (bucket.blocked) {
      return { ok: false as const, error: "TOO_MANY_ATTEMPTS", retryAfter: bucket.retryAfter };
    }

    await seedIfNeeded();

    const { data: admin } = await supabaseAdmin
      .from("admin_users")
      .select("*")
      .eq("email", data.email)
      .maybeSingle();

    if (!admin) {
      await audit("admin.login_failed", { email: data.email, metadata: { reason: "no_such_user" } });
      return { ok: false as const, error: "INVALID_CREDENTIALS" };
    }

    if (admin.locked_until && new Date(admin.locked_until).getTime() > Date.now()) {
      return { ok: false as const, error: "ACCOUNT_LOCKED", lockedUntil: admin.locked_until };
    }

    const valid = await verifyAdminPin(data.pin, admin.pin_hash, admin.pin_salt);
    if (!valid) {
      const attempts = (admin.failed_attempts ?? 0) + 1;
      const lockUntil =
        attempts >= 10 ? new Date(Date.now() + 15 * 60_000).toISOString() : null;
      await supabaseAdmin
        .from("admin_users")
        .update({ failed_attempts: attempts, locked_until: lockUntil })
        .eq("id", admin.id);
      await audit("admin.login_failed", {
        adminId: admin.id,
        email: admin.email,
        metadata: { attempts, locked: !!lockUntil },
      });
      return { ok: false as const, error: "INVALID_CREDENTIALS" };
    }

    clearLoginBucket(ip);
    await supabaseAdmin
      .from("admin_users")
      .update({
        failed_attempts: 0,
        locked_until: null,
        last_login_at: new Date().toISOString(),
        last_login_ip: ip,
      })
      .eq("id", admin.id);

    const session = await getAdminSession();
    await session.update({
      adminId: admin.id,
      email: admin.email,
      role: admin.role,
      issuedAt: Date.now(),
    });

    await audit("admin.login_success", { adminId: admin.id, email: admin.email });
    return { ok: true as const, email: admin.email, role: admin.role };
  });

// ---------------- adminLogout ----------------
export const adminLogout = createServerFn({ method: "POST" }).handler(async () => {
  const { getAdminSession } = await import("./admin.server");
  const session = await getAdminSession();
  const email = session.data?.email;
  const adminId = session.data?.adminId;
  await session.clear();
  await audit("admin.logout", { adminId, email });
  return { ok: true as const };
});

// ---------------- adminMe (session probe) ----------------
export const adminMe = createServerFn({ method: "GET" }).handler(async () => {
  const { getAdminSession } = await import("./admin.server");
  const session = await getAdminSession();
  const d = session.data;
  if (!d?.adminId) return { authenticated: false as const };
  return {
    authenticated: true as const,
    email: d.email ?? "",
    role: d.role ?? "super_admin",
  };
});

// ---------------- adminOverview (Phase B stub with live counts) ----------------
export const adminOverview = createServerFn({ method: "GET" }).handler(async () => {
  const { getAdminSession } = await import("./admin.server");
  const session = await getAdminSession();
  if (!session.data?.adminId) {
    return { ok: false as const, error: "UNAUTHORIZED" };
  }
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const now = new Date();
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();

  const [
    activeDashboards,
    activeConversations,
    messagesToday,
    filesUploaded,
    expiredToday,
    closedToday,
    cleanupQueue,
    failedCleanup,
    blockedIps,
  ] = await Promise.all([
    supabaseAdmin.from("dashboards").select("*", { count: "exact", head: true }).eq("status", "active"),
    supabaseAdmin.from("conversations").select("*", { count: "exact", head: true }).eq("status", "active"),
    supabaseAdmin.from("messages").select("*", { count: "exact", head: true }).gte("created_at", startOfDay),
    supabaseAdmin.from("messages").select("*", { count: "exact", head: true })
      .gte("created_at", startOfDay).not("attachment_path", "is", null),
    supabaseAdmin.from("dashboards").select("*", { count: "exact", head: true })
      .neq("status", "active").gte("expires_at", startOfDay),
    supabaseAdmin.from("conversations").select("*", { count: "exact", head: true })
      .eq("status", "closed").gte("closed_at", startOfDay),
    supabaseAdmin.from("cleanup_jobs").select("*", { count: "exact", head: true }).eq("status", "queued"),
    supabaseAdmin.from("cleanup_jobs").select("*", { count: "exact", head: true }).eq("status", "failed"),
    supabaseAdmin.from("ip_blocks").select("*", { count: "exact", head: true }).eq("kind", "block"),
  ]);

  return {
    ok: true as const,
    metrics: {
      activeDashboards: activeDashboards.count ?? 0,
      activeConversations: activeConversations.count ?? 0,
      messagesToday: messagesToday.count ?? 0,
      filesUploaded: filesUploaded.count ?? 0,
      expiredToday: expiredToday.count ?? 0,
      closedToday: closedToday.count ?? 0,
      cleanupQueue: cleanupQueue.count ?? 0,
      failedCleanup: failedCleanup.count ?? 0,
      blockedIps: blockedIps.count ?? 0,
      serverHealth: "ok" as const,
    },
    generatedAt: new Date().toISOString(),
  };
});
