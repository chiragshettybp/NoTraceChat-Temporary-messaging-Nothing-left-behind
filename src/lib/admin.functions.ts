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

// ============================================================================
// Phase B — Dashboards Management
// ============================================================================

async function requireAdminSession() {
  const { getAdminSession } = await import("./admin.server");
  const session = await getAdminSession();
  if (!session.data?.adminId) return null;
  return { adminId: session.data.adminId, email: session.data.email ?? "" };
}

export const adminListDashboards = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) =>
    z
      .object({
        q: z.string().trim().max(64).optional().default(""),
        status: z.enum(["all", "active", "expired", "revoked"]).optional().default("all"),
        page: z.number().int().min(0).max(10_000).optional().default(0),
        pageSize: z.number().int().min(1).max(100).optional().default(25),
      })
      .parse(input ?? {}),
  )
  .handler(async ({ data }) => {
    const admin = await requireAdminSession();
    if (!admin) return { ok: false as const, error: "UNAUTHORIZED" };

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const from = data.page * data.pageSize;
    const to = from + data.pageSize - 1;

    let query = supabaseAdmin
      .from("dashboards")
      .select(
        "dashboard_id, company_name, public_chat_code, status, created_at, expires_at, last_activity, chat_count, duration_seconds, failed_unlock_attempts, unlock_locked_until",
        { count: "exact" },
      )
      .order("created_at", { ascending: false })
      .range(from, to);

    if (data.status !== "all") query = query.eq("status", data.status);
    if (data.q) {
      const q = data.q.replace(/[%_]/g, "");
      query = query.or(
        `dashboard_id.ilike.%${q}%,public_chat_code.ilike.%${q}%,company_name.ilike.%${q}%`,
      );
    }

    const { data: rows, count, error } = await query;
    if (error) return { ok: false as const, error: "QUERY_FAILED" };
    return { ok: true as const, rows: rows ?? [], total: count ?? 0, page: data.page, pageSize: data.pageSize };
  });

export const adminGetDashboard = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => z.object({ id: z.string().min(1).max(64) }).parse(input))
  .handler(async ({ data }) => {
    const admin = await requireAdminSession();
    if (!admin) return { ok: false as const, error: "UNAUTHORIZED" };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: dash } = await supabaseAdmin
      .from("dashboards")
      .select(
        "dashboard_id, company_name, public_chat_code, status, created_at, expires_at, last_activity, chat_count, duration_seconds, failed_unlock_attempts, unlock_locked_until, pin_algo",
      )
      .eq("dashboard_id", data.id)
      .maybeSingle();

    if (!dash) return { ok: false as const, error: "NOT_FOUND" };

    const [convs, msgs, files] = await Promise.all([
      supabaseAdmin.from("conversations").select("*", { count: "exact", head: true }).eq("dashboard_id", data.id),
      supabaseAdmin.from("messages").select("*", { count: "exact", head: true }).eq("dashboard_id", data.id),
      supabaseAdmin
        .from("messages")
        .select("*", { count: "exact", head: true })
        .eq("dashboard_id", data.id)
        .not("attachment_path", "is", null),
    ]);

    return {
      ok: true as const,
      dashboard: dash,
      counts: {
        conversations: convs.count ?? 0,
        messages: msgs.count ?? 0,
        files: files.count ?? 0,
      },
    };
  });

export const adminExtendDashboard = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z
      .object({
        id: z.string().min(1).max(64),
        minutes: z.number().int().min(5).max(60 * 24 * 30),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const admin = await requireAdminSession();
    if (!admin) return { ok: false as const, error: "UNAUTHORIZED" };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: before } = await supabaseAdmin
      .from("dashboards")
      .select("expires_at")
      .eq("dashboard_id", data.id)
      .maybeSingle();
    if (!before) return { ok: false as const, error: "NOT_FOUND" };

    const base = Math.max(Date.now(), new Date(before.expires_at).getTime());
    const nextExpires = new Date(base + data.minutes * 60_000).toISOString();

    const { error } = await supabaseAdmin
      .from("dashboards")
      .update({ expires_at: nextExpires, status: "active" })
      .eq("dashboard_id", data.id);
    if (error) return { ok: false as const, error: "UPDATE_FAILED" };

    await audit("dashboard.extend", {
      adminId: admin.adminId,
      email: admin.email,
      targetType: "dashboard",
      targetId: data.id,
      before: { expires_at: before.expires_at },
      after: { expires_at: nextExpires },
      metadata: { minutes: data.minutes },
    });
    return { ok: true as const, expiresAt: nextExpires };
  });

export const adminForceExpireDashboard = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ id: z.string().min(1).max(64) }).parse(input))
  .handler(async ({ data }) => {
    const admin = await requireAdminSession();
    if (!admin) return { ok: false as const, error: "UNAUTHORIZED" };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: before } = await supabaseAdmin
      .from("dashboards")
      .select("status, expires_at")
      .eq("dashboard_id", data.id)
      .maybeSingle();
    if (!before) return { ok: false as const, error: "NOT_FOUND" };

    const nowIso = new Date().toISOString();
    const { error } = await supabaseAdmin
      .from("dashboards")
      .update({ status: "revoked", expires_at: nowIso })
      .eq("dashboard_id", data.id);
    if (error) return { ok: false as const, error: "UPDATE_FAILED" };

    // Close active conversations for this dashboard.
    await supabaseAdmin
      .from("conversations")
      .update({ status: "closed", closed_at: nowIso })
      .eq("dashboard_id", data.id)
      .eq("status", "active");

    await audit("dashboard.force_expire", {
      adminId: admin.adminId,
      email: admin.email,
      targetType: "dashboard",
      targetId: data.id,
      before,
      after: { status: "revoked", expires_at: nowIso },
    });
    return { ok: true as const };
  });

export const adminDeleteDashboard = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({ id: z.string().min(1).max(64), confirm: z.literal(true) }).parse(input),
  )
  .handler(async ({ data }) => {
    const admin = await requireAdminSession();
    if (!admin) return { ok: false as const, error: "UNAUTHORIZED" };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Snapshot for audit
    const { data: before } = await supabaseAdmin
      .from("dashboards")
      .select("dashboard_id, company_name, status, created_at, expires_at, chat_count")
      .eq("dashboard_id", data.id)
      .maybeSingle();
    if (!before) return { ok: false as const, error: "NOT_FOUND" };

    // Best-effort remove chat files for this dashboard.
    try {
      const { data: fileMsgs } = await supabaseAdmin
        .from("messages")
        .select("attachment_path")
        .eq("dashboard_id", data.id)
        .not("attachment_path", "is", null);
      const paths = (fileMsgs ?? []).map((m) => m.attachment_path!).filter(Boolean);
      if (paths.length > 0) {
        await supabaseAdmin.storage.from("chat-files").remove(paths);
      }
    } catch {
      // ignore storage errors, DB cascade still proceeds
    }

    // Hard delete — messages/conversations cascade via FKs.
    await supabaseAdmin.from("messages").delete().eq("dashboard_id", data.id);
    await supabaseAdmin.from("conversations").delete().eq("dashboard_id", data.id);
    const { error } = await supabaseAdmin.from("dashboards").delete().eq("dashboard_id", data.id);
    if (error) return { ok: false as const, error: "DELETE_FAILED" };

    await audit("dashboard.delete", {
      adminId: admin.adminId,
      email: admin.email,
      targetType: "dashboard",
      targetId: data.id,
      before,
    });
    return { ok: true as const };
  });

export const adminResetDashboardPin = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ id: z.string().min(1).max(64) }).parse(input))
  .handler(async ({ data }) => {
    const admin = await requireAdminSession();
    if (!admin) return { ok: false as const, error: "UNAUTHORIZED" };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { hashAdminPin } = await import("./admin.server");

    const { data: exists } = await supabaseAdmin
      .from("dashboards")
      .select("dashboard_id")
      .eq("dashboard_id", data.id)
      .maybeSingle();
    if (!exists) return { ok: false as const, error: "NOT_FOUND" };

    // Generate a fresh 8-digit PIN (matches host PIN length used in create flow).
    const buf = new Uint8Array(4);
    crypto.getRandomValues(buf);
    const n = ((buf[0] << 24) | (buf[1] << 16) | (buf[2] << 8) | buf[3]) >>> 0;
    const pin = String(n % 100_000_000).padStart(8, "0");

    const { hash, salt, algo } = await hashAdminPin(pin);
    const { error } = await supabaseAdmin
      .from("dashboards")
      .update({
        pin_hash: hash,
        pin_salt: salt,
        pin_algo: algo,
        failed_unlock_attempts: 0,
        unlock_locked_until: null,
      })
      .eq("dashboard_id", data.id);
    if (error) return { ok: false as const, error: "UPDATE_FAILED" };

    await audit("dashboard.reset_pin", {
      adminId: admin.adminId,
      email: admin.email,
      targetType: "dashboard",
      targetId: data.id,
    });
    // PIN is returned ONCE to the admin UI; never logged.
    return { ok: true as const, pin };
  });


// ============================================================
// Phase C — Conversations Management
// ============================================================

export const adminListConversations = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z
      .object({
        dashboardId: z.string().trim().max(64).optional().nullable(),
        status: z.enum(["all", "active", "closed"]).default("all"),
        search: z.string().trim().max(120).optional().nullable(),
        page: z.number().int().min(1).max(1000).default(1),
        pageSize: z.number().int().min(1).max(100).default(25),
      })
      .parse(input ?? {}),
  )
  .handler(async ({ data }) => {
    const admin = await requireAdminSession();
    if (!admin) return { ok: false as const, error: "UNAUTHORIZED" };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const from = (data.page - 1) * data.pageSize;
    const to = from + data.pageSize - 1;

    let q = supabaseAdmin
      .from("conversations")
      .select("id, dashboard_id, anon_number, status, unread_host, created_at, last_activity, closed_at", {
        count: "exact",
      })
      .order("last_activity", { ascending: false })
      .range(from, to);

    if (data.status !== "all") q = q.eq("status", data.status);
    if (data.dashboardId) q = q.eq("dashboard_id", data.dashboardId);
    if (data.search) q = q.ilike("dashboard_id", `%${data.search}%`);

    const { data: rows, count, error } = await q;
    if (error) return { ok: false as const, error: "QUERY_FAILED" };
    return { ok: true as const, rows: rows ?? [], total: count ?? 0 };
  });

export const adminGetConversation = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ id: z.string().min(1).max(64) }).parse(input))
  .handler(async ({ data }) => {
    const admin = await requireAdminSession();
    if (!admin) return { ok: false as const, error: "UNAUTHORIZED" };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const [{ data: convo }, { data: messages, count }] = await Promise.all([
      supabaseAdmin
        .from("conversations")
        .select("id, dashboard_id, anon_number, status, unread_host, created_at, last_activity, closed_at")
        .eq("id", data.id)
        .maybeSingle(),
      supabaseAdmin
        .from("messages")
        .select("id, sender, body, attachment_name, attachment_size, attachment_type, created_at", {
          count: "exact",
        })
        .eq("conversation_id", data.id)
        .order("created_at", { ascending: true })
        .limit(500),
    ]);

    if (!convo) return { ok: false as const, error: "NOT_FOUND" };
    return {
      ok: true as const,
      conversation: convo,
      messages: messages ?? [],
      messageCount: count ?? 0,
    };
  });

export const adminCloseConversation = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ id: z.string().min(1).max(64) }).parse(input))
  .handler(async ({ data }) => {
    const admin = await requireAdminSession();
    if (!admin) return { ok: false as const, error: "UNAUTHORIZED" };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: before } = await supabaseAdmin
      .from("conversations")
      .select("id, status, dashboard_id")
      .eq("id", data.id)
      .maybeSingle();
    if (!before) return { ok: false as const, error: "NOT_FOUND" };

    const { error } = await supabaseAdmin
      .from("conversations")
      .update({ status: "closed", closed_at: new Date().toISOString() })
      .eq("id", data.id);
    if (error) return { ok: false as const, error: "UPDATE_FAILED" };

    await audit("conversation.close", {
      adminId: admin.adminId,
      email: admin.email,
      targetType: "conversation",
      targetId: data.id,
      before,
    });
    return { ok: true as const };
  });

export const adminDeleteConversation = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ id: z.string().min(1).max(64) }).parse(input))
  .handler(async ({ data }) => {
    const admin = await requireAdminSession();
    if (!admin) return { ok: false as const, error: "UNAUTHORIZED" };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: before } = await supabaseAdmin
      .from("conversations")
      .select("id, dashboard_id, status")
      .eq("id", data.id)
      .maybeSingle();
    if (!before) return { ok: false as const, error: "NOT_FOUND" };

    // Collect attachment paths to remove from storage.
    const { data: atts } = await supabaseAdmin
      .from("messages")
      .select("attachment_path")
      .eq("conversation_id", data.id)
      .not("attachment_path", "is", null);
    const paths = (atts ?? [])
      .map((r) => r.attachment_path)
      .filter((p): p is string => typeof p === "string" && p.length > 0);
    if (paths.length > 0) {
      await supabaseAdmin.storage.from("chat-files").remove(paths);
    }

    await supabaseAdmin.from("messages").delete().eq("conversation_id", data.id);
    const { error } = await supabaseAdmin.from("conversations").delete().eq("id", data.id);
    if (error) return { ok: false as const, error: "DELETE_FAILED" };

    await audit("conversation.delete", {
      adminId: admin.adminId,
      email: admin.email,
      targetType: "conversation",
      targetId: data.id,
      before,
      metadata: { removedAttachments: paths.length },
    });
    return { ok: true as const };
  });

export const adminExportConversation = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ id: z.string().min(1).max(64) }).parse(input))
  .handler(async ({ data }) => {
    const admin = await requireAdminSession();
    if (!admin) return { ok: false as const, error: "UNAUTHORIZED" };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: convo } = await supabaseAdmin
      .from("conversations")
      .select("*")
      .eq("id", data.id)
      .maybeSingle();
    if (!convo) return { ok: false as const, error: "NOT_FOUND" };
    const { data: msgs } = await supabaseAdmin
      .from("messages")
      .select("id, sender, body, attachment_name, attachment_size, attachment_type, created_at")
      .eq("conversation_id", data.id)
      .order("created_at", { ascending: true });

    await audit("conversation.export", {
      adminId: admin.adminId,
      email: admin.email,
      targetType: "conversation",
      targetId: data.id,
      metadata: { messageCount: msgs?.length ?? 0 },
    });

    return {
      ok: true as const,
      export: {
        exportedAt: new Date().toISOString(),
        conversation: convo,
        messages: msgs ?? [],
      },
    };
  });

// ============================================================
// Phase D — Messages & Files Management
// ============================================================

export const adminListMessages = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z
      .object({
        dashboardId: z.string().trim().max(64).optional().nullable(),
        conversationId: z.string().trim().max(64).optional().nullable(),
        sender: z.enum(["all", "host", "anon"]).default("all"),
        hasAttachment: z.boolean().optional(),
        search: z.string().trim().max(200).optional().nullable(),
        page: z.number().int().min(1).max(1000).default(1),
        pageSize: z.number().int().min(1).max(100).default(50),
      })
      .parse(input ?? {}),
  )
  .handler(async ({ data }) => {
    const admin = await requireAdminSession();
    if (!admin) return { ok: false as const, error: "UNAUTHORIZED" };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const from = (data.page - 1) * data.pageSize;
    const to = from + data.pageSize - 1;

    let q = supabaseAdmin
      .from("messages")
      .select(
        "id, conversation_id, dashboard_id, sender, body, attachment_name, attachment_path, attachment_size, attachment_type, created_at",
        { count: "exact" },
      )
      .order("created_at", { ascending: false })
      .range(from, to);

    if (data.dashboardId) q = q.eq("dashboard_id", data.dashboardId);
    if (data.conversationId) q = q.eq("conversation_id", data.conversationId);
    if (data.sender !== "all") q = q.eq("sender", data.sender);
    if (data.hasAttachment === true) q = q.not("attachment_path", "is", null);
    if (data.hasAttachment === false) q = q.is("attachment_path", null);
    if (data.search) q = q.ilike("body", `%${data.search}%`);

    const { data: rows, count, error } = await q;
    if (error) return { ok: false as const, error: "QUERY_FAILED" };
    return { ok: true as const, rows: rows ?? [], total: count ?? 0 };
  });

export const adminDeleteMessage = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ id: z.string().min(1).max(64) }).parse(input))
  .handler(async ({ data }) => {
    const admin = await requireAdminSession();
    if (!admin) return { ok: false as const, error: "UNAUTHORIZED" };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: before } = await supabaseAdmin
      .from("messages")
      .select("id, dashboard_id, conversation_id, sender, attachment_path")
      .eq("id", data.id)
      .maybeSingle();
    if (!before) return { ok: false as const, error: "NOT_FOUND" };

    if (before.attachment_path) {
      await supabaseAdmin.storage.from("chat-files").remove([before.attachment_path]);
    }
    const { error } = await supabaseAdmin.from("messages").delete().eq("id", data.id);
    if (error) return { ok: false as const, error: "DELETE_FAILED" };

    await audit("message.delete", {
      adminId: admin.adminId,
      email: admin.email,
      targetType: "message",
      targetId: data.id,
      before,
    });
    return { ok: true as const };
  });

export const adminListFiles = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z
      .object({
        dashboardId: z.string().trim().max(64).optional().nullable(),
        conversationId: z.string().trim().max(64).optional().nullable(),
        search: z.string().trim().max(200).optional().nullable(),
        page: z.number().int().min(1).max(1000).default(1),
        pageSize: z.number().int().min(1).max(100).default(50),
      })
      .parse(input ?? {}),
  )
  .handler(async ({ data }) => {
    const admin = await requireAdminSession();
    if (!admin) return { ok: false as const, error: "UNAUTHORIZED" };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const from = (data.page - 1) * data.pageSize;
    const to = from + data.pageSize - 1;

    let q = supabaseAdmin
      .from("messages")
      .select(
        "id, conversation_id, dashboard_id, sender, attachment_name, attachment_path, attachment_size, attachment_type, created_at",
        { count: "exact" },
      )
      .not("attachment_path", "is", null)
      .order("created_at", { ascending: false })
      .range(from, to);

    if (data.dashboardId) q = q.eq("dashboard_id", data.dashboardId);
    if (data.conversationId) q = q.eq("conversation_id", data.conversationId);
    if (data.search) q = q.ilike("attachment_name", `%${data.search}%`);

    const { data: rows, count, error } = await q;
    if (error) return { ok: false as const, error: "QUERY_FAILED" };

    // Compute totals across full filtered set (not just the page).
    let totalsQ = supabaseAdmin
      .from("messages")
      .select("attachment_size")
      .not("attachment_path", "is", null)
      .limit(10000);
    if (data.dashboardId) totalsQ = totalsQ.eq("dashboard_id", data.dashboardId);
    if (data.conversationId) totalsQ = totalsQ.eq("conversation_id", data.conversationId);
    if (data.search) totalsQ = totalsQ.ilike("attachment_name", `%${data.search}%`);
    const { data: sizes } = await totalsQ;
    const totalBytes = (sizes ?? []).reduce((s, r) => s + (r.attachment_size ?? 0), 0);

    return { ok: true as const, rows: rows ?? [], total: count ?? 0, totalBytes };
  });

export const adminSignFileDownload = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ id: z.string().min(1).max(64) }).parse(input))
  .handler(async ({ data }) => {
    const admin = await requireAdminSession();
    if (!admin) return { ok: false as const, error: "UNAUTHORIZED" };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: msg } = await supabaseAdmin
      .from("messages")
      .select("id, attachment_path, attachment_name")
      .eq("id", data.id)
      .maybeSingle();
    if (!msg || !msg.attachment_path) return { ok: false as const, error: "NOT_FOUND" };

    const { data: signed, error } = await supabaseAdmin.storage
      .from("chat-files")
      .createSignedUrl(msg.attachment_path, 60, {
        download: msg.attachment_name ?? true,
      });
    if (error || !signed) return { ok: false as const, error: "SIGN_FAILED" };

    await audit("file.download", {
      adminId: admin.adminId,
      email: admin.email,
      targetType: "message",
      targetId: msg.id,
    });
    return { ok: true as const, url: signed.signedUrl };
  });

export const adminDeleteFile = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ id: z.string().min(1).max(64) }).parse(input))
  .handler(async ({ data }) => {
    const admin = await requireAdminSession();
    if (!admin) return { ok: false as const, error: "UNAUTHORIZED" };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: msg } = await supabaseAdmin
      .from("messages")
      .select("id, attachment_path, attachment_name, attachment_size, dashboard_id, conversation_id")
      .eq("id", data.id)
      .maybeSingle();
    if (!msg || !msg.attachment_path) return { ok: false as const, error: "NOT_FOUND" };

    await supabaseAdmin.storage.from("chat-files").remove([msg.attachment_path]);
    // Strip attachment metadata but preserve the message body.
    const { error } = await supabaseAdmin
      .from("messages")
      .update({
        attachment_path: null,
        attachment_name: null,
        attachment_size: null,
        attachment_type: null,
      })
      .eq("id", data.id);
    if (error) return { ok: false as const, error: "UPDATE_FAILED" };

    await audit("file.delete", {
      adminId: admin.adminId,
      email: admin.email,
      targetType: "message",
      targetId: msg.id,
      before: msg,
    });
    return { ok: true as const };
  });

// ============ Phase E: IP Management & Rate Limits ============

const IP_RE = /^[0-9a-fA-F:.]{2,45}$/;

export const adminListIpRecords = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z
      .object({
        q: z.string().trim().max(64).optional().default(""),
        page: z.number().int().min(0).max(10_000).optional().default(0),
        pageSize: z.number().int().min(1).max(100).optional().default(25),
        sort: z.enum(["last_seen", "request_count", "chats_created", "dashboards_created"]).optional().default("last_seen"),
      })
      .parse(input ?? {}),
  )
  .handler(async ({ data }) => {
    const admin = await requireAdminSession();
    if (!admin) return { ok: false as const, error: "UNAUTHORIZED" };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const from = data.page * data.pageSize;
    const to = from + data.pageSize - 1;
    let q = supabaseAdmin.from("ip_records").select("*", { count: "exact" });
    if (data.q) q = q.ilike("ip", `%${data.q}%`);
    const { data: rows, count, error } = await q.order(data.sort, { ascending: false }).range(from, to);
    if (error) return { ok: false as const, error: "QUERY_FAILED" };

    const ips = (rows ?? []).map((r) => r.ip);
    let blocks: Array<{ ip: string; kind: string; expires_at: string | null }> = [];
    if (ips.length) {
      const { data: b } = await supabaseAdmin
        .from("ip_blocks")
        .select("ip, kind, expires_at")
        .in("ip", ips);
      blocks = b ?? [];
    }
    const blockMap = new Map(blocks.map((b) => [b.ip, b]));
    return {
      ok: true as const,
      rows: (rows ?? []).map((r) => ({ ...r, block: blockMap.get(r.ip) ?? null })),
      count: count ?? 0,
    };
  });

export const adminListIpBlocks = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z
      .object({
        q: z.string().trim().max(64).optional().default(""),
        kind: z.enum(["all", "block", "shadow", "temp"]).optional().default("all"),
        page: z.number().int().min(0).max(10_000).optional().default(0),
        pageSize: z.number().int().min(1).max(100).optional().default(25),
      })
      .parse(input ?? {}),
  )
  .handler(async ({ data }) => {
    const admin = await requireAdminSession();
    if (!admin) return { ok: false as const, error: "UNAUTHORIZED" };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const from = data.page * data.pageSize;
    const to = from + data.pageSize - 1;
    let q = supabaseAdmin.from("ip_blocks").select("*", { count: "exact" });
    if (data.q) q = q.ilike("ip", `%${data.q}%`);
    if (data.kind !== "all") q = q.eq("kind", data.kind);
    const { data: rows, count, error } = await q.order("created_at", { ascending: false }).range(from, to);
    if (error) return { ok: false as const, error: "QUERY_FAILED" };
    return { ok: true as const, rows: rows ?? [], count: count ?? 0 };
  });

export const adminBlockIp = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z
      .object({
        ip: z.string().trim().regex(IP_RE, "Invalid IP"),
        kind: z.enum(["block", "shadow", "temp"]).default("block"),
        reason: z.string().trim().max(500).optional().nullable(),
        notes: z.string().trim().max(1000).optional().nullable(),
        expiresInHours: z.number().int().min(0).max(24 * 365).optional().nullable(),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const admin = await requireAdminSession();
    if (!admin) return { ok: false as const, error: "UNAUTHORIZED" };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const expires_at =
      data.expiresInHours && data.expiresInHours > 0
        ? new Date(Date.now() + data.expiresInHours * 3_600_000).toISOString()
        : null;
    const { data: row, error } = await supabaseAdmin
      .from("ip_blocks")
      .upsert(
        {
          ip: data.ip,
          kind: data.kind,
          reason: data.reason ?? null,
          notes: data.notes ?? null,
          expires_at,
          created_by: admin.email,
        },
        { onConflict: "ip" },
      )
      .select("*")
      .single();
    if (error) return { ok: false as const, error: "INSERT_FAILED" };
    await audit("ip.block", {
      adminId: admin.adminId,
      email: admin.email,
      targetType: "ip",
      targetId: data.ip,
      after: row,
    });
    return { ok: true as const, row };
  });

export const adminUnblockIp = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({ ip: z.string().trim().regex(IP_RE, "Invalid IP") }).parse(input),
  )
  .handler(async ({ data }) => {
    const admin = await requireAdminSession();
    if (!admin) return { ok: false as const, error: "UNAUTHORIZED" };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: before } = await supabaseAdmin
      .from("ip_blocks")
      .select("*")
      .eq("ip", data.ip)
      .maybeSingle();
    if (!before) return { ok: false as const, error: "NOT_FOUND" };
    const { error } = await supabaseAdmin.from("ip_blocks").delete().eq("ip", data.ip);
    if (error) return { ok: false as const, error: "DELETE_FAILED" };
    await audit("ip.unblock", {
      adminId: admin.adminId,
      email: admin.email,
      targetType: "ip",
      targetId: data.ip,
      before,
    });
    return { ok: true as const };
  });

export const adminGetRateLimits = createServerFn({ method: "GET" }).handler(async () => {
  const admin = await requireAdminSession();
  if (!admin) return { ok: false as const, error: "UNAUTHORIZED" };
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin
    .from("rate_limit_config")
    .select("*")
    .order("id", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) return { ok: false as const, error: "QUERY_FAILED" };
  return { ok: true as const, row: data };
});

export const adminUpdateRateLimits = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z
      .object({
        id: z.number().int(),
        requests_per_minute: z.number().int().min(1).max(100_000),
        requests_per_hour: z.number().int().min(1).max(10_000_000),
        burst_limit: z.number().int().min(1).max(100_000),
        cooldown_seconds: z.number().int().min(0).max(86_400),
        temp_ban_seconds: z.number().int().min(0).max(30 * 86_400),
        max_dashboards_per_ip: z.number().int().min(1).max(10_000),
        max_chats_per_ip_per_hour: z.number().int().min(1).max(100_000),
        max_messages_per_minute: z.number().int().min(1).max(100_000),
        max_uploads_per_hour: z.number().int().min(1).max(100_000),
        max_upload_size_bytes: z.number().int().min(1024).max(1024 * 1024 * 1024),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const admin = await requireAdminSession();
    if (!admin) return { ok: false as const, error: "UNAUTHORIZED" };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { id, ...rest } = data;
    const { data: before } = await supabaseAdmin
      .from("rate_limit_config")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    const { data: row, error } = await supabaseAdmin
      .from("rate_limit_config")
      .update({ ...rest, updated_at: new Date().toISOString() })
      .eq("id", id)
      .select("*")
      .single();
    if (error) return { ok: false as const, error: "UPDATE_FAILED" };
    await audit("rate_limits.update", {
      adminId: admin.adminId,
      email: admin.email,
      targetType: "rate_limit_config",
      targetId: String(id),
      before,
      after: row,
    });
    return { ok: true as const, row };
  });

// ============ Phase F: Analytics & Activity ============

export const adminAnalytics = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z
      .object({ days: z.number().int().min(1).max(90).optional().default(14) })
      .parse(input ?? {}),
  )
  .handler(async ({ data }) => {
    const admin = await requireAdminSession();
    if (!admin) return { ok: false as const, error: "UNAUTHORIZED" };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const since = new Date(Date.now() - data.days * 86_400_000).toISOString();

    const [dashRes, convRes, msgRes] = await Promise.all([
      supabaseAdmin.from("dashboards").select("created_at").gte("created_at", since),
      supabaseAdmin.from("conversations").select("created_at, closed_at").gte("created_at", since),
      supabaseAdmin.from("messages").select("created_at, attachment_size").gte("created_at", since),
    ]);

    const bucket = (iso: string) => iso.slice(0, 10);
    const series = new Map<
      string,
      { day: string; dashboards: number; conversations: number; messages: number; bytes: number }
    >();
    for (let i = 0; i < data.days; i++) {
      const d = new Date(Date.now() - i * 86_400_000).toISOString().slice(0, 10);
      series.set(d, { day: d, dashboards: 0, conversations: 0, messages: 0, bytes: 0 });
    }
    (dashRes.data ?? []).forEach((r) => {
      const k = bucket(r.created_at);
      const s = series.get(k);
      if (s) s.dashboards++;
    });
    (convRes.data ?? []).forEach((r) => {
      const k = bucket(r.created_at);
      const s = series.get(k);
      if (s) s.conversations++;
    });
    (msgRes.data ?? []).forEach((r) => {
      const k = bucket(r.created_at);
      const s = series.get(k);
      if (s) {
        s.messages++;
        s.bytes += r.attachment_size ?? 0;
      }
    });

    const rows = Array.from(series.values()).sort((a, b) => (a.day < b.day ? -1 : 1));

    const totals = {
      dashboards: (dashRes.data ?? []).length,
      conversations: (convRes.data ?? []).length,
      messages: (msgRes.data ?? []).length,
      bytes: (msgRes.data ?? []).reduce((n, r) => n + (r.attachment_size ?? 0), 0),
      closedConversations: (convRes.data ?? []).filter((r) => r.closed_at).length,
    };

    return { ok: true as const, series: rows, totals, days: data.days };
  });

export const adminListAuditLog = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z
      .object({
        q: z.string().trim().max(64).optional().default(""),
        action: z.string().trim().max(64).optional().default(""),
        page: z.number().int().min(0).max(10_000).optional().default(0),
        pageSize: z.number().int().min(1).max(100).optional().default(25),
      })
      .parse(input ?? {}),
  )
  .handler(async ({ data }) => {
    const admin = await requireAdminSession();
    if (!admin) return { ok: false as const, error: "UNAUTHORIZED" };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const from = data.page * data.pageSize;
    const to = from + data.pageSize - 1;
    let q = supabaseAdmin.from("admin_audit_log").select("*", { count: "exact" });
    if (data.q) q = q.or(`admin_email.ilike.%${data.q}%,target_id.ilike.%${data.q}%,ip.ilike.%${data.q}%`);
    if (data.action) q = q.eq("action", data.action);
    const { data: rows, count, error } = await q.order("created_at", { ascending: false }).range(from, to);
    if (error) return { ok: false as const, error: "QUERY_FAILED" };
    return { ok: true as const, rows: rows ?? [], count: count ?? 0 };
  });
