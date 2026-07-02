// Public server functions for the /onlyadmin module.
// All admin logic lives here; supabaseAdmin is loaded inside handlers only.
import { createServerFn } from "@tanstack/react-start";
import { csrfGuard } from "./csrf-middleware";
import { z } from "zod";

const PIN_RE = /^\d{6}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type AdminRole = "super_admin" | "moderator" | "support" | "readonly";

type AdminContext = {
  adminId: string;
  email: string;
  role: AdminRole;
};

const ROLE_RANK: Record<AdminRole, number> = {
  readonly: 0,
  support: 1,
  moderator: 2,
  super_admin: 3,
};

function isAdminRole(value: unknown): value is AdminRole {
  return value === "super_admin" || value === "moderator" || value === "support" || value === "readonly";
}

function hasAdminRole(admin: AdminContext, required: AdminRole) {
  return ROLE_RANK[admin.role] >= ROLE_RANK[required];
}

function roleDenied(required: AdminRole) {
  return { ok: false as const, error: "FORBIDDEN", requiredRole: required };
}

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
export const adminLogin = createServerFn({ method: "POST" }).middleware([csrfGuard])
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
export const adminLogout = createServerFn({ method: "POST" }).middleware([csrfGuard]).handler(async () => {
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
  const admin = await requireAdminSession();
  if (!admin) return { authenticated: false as const };
  return {
    authenticated: true as const,
    email: admin.email,
    role: admin.role,
  };
});

// ---------------- adminOverview (Phase B stub with live counts) ----------------
export const adminOverview = createServerFn({ method: "GET" }).handler(async () => {
  const admin = await requireAdminSession();
  if (!admin) return { ok: false as const, error: "UNAUTHORIZED" };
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

async function requireAdminSession(): Promise<AdminContext | null> {
  const { getAdminSession } = await import("./admin.server");
  const session = await getAdminSession();
  if (!session.data?.adminId) return null;

  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin
      .from("admin_users")
      .select("email, role, locked_until")
      .eq("id", session.data.adminId)
      .maybeSingle();
    if (error || !data || !isAdminRole(data.role)) return null;
    if (data.locked_until && new Date(data.locked_until).getTime() > Date.now()) return null;
    if (data.email && data.email !== session.data.email) {
      await session.update({ ...session.data, email: data.email, role: data.role });
    } else if (data.role !== session.data.role) {
      await session.update({ ...session.data, role: data.role });
    }
    return { adminId: session.data.adminId, email: data.email ?? session.data.email ?? "", role: data.role };
  } catch {
    return null;
  }
}

async function requireAdminRole(requiredRole: AdminRole): Promise<AdminContext | null | { forbidden: true; requiredRole: AdminRole }> {
  const admin = await requireAdminSession();
  if (!admin) return null;
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin.rpc("has_admin_role", {
      _admin_id: admin.adminId,
      _role: requiredRole,
    });
    if (!error) return data === true ? admin : { forbidden: true, requiredRole };
  } catch {
    // If the role helper migration has not reached an environment yet, fall
    // back to the freshly loaded DB role above instead of crashing the console.
  }
  if (!hasAdminRole(admin, requiredRole)) return { forbidden: true, requiredRole };
  return admin;
}

function isForbiddenAdmin(admin: Awaited<ReturnType<typeof requireAdminRole>>): admin is { forbidden: true; requiredRole: AdminRole } {
  return Boolean(admin && "forbidden" in admin);
}

const CLEANUP_JOB_KINDS = [
  "delete_expired_dashboard",
  "delete_closed_conversation",
  "remove_orphan_file",
  "purge_expired_ip_block",
] as const;

const CLEANUP_JOB_STATUSES = ["queued", "running", "completed", "failed"] as const;
const CLEANUP_LIST_LIMIT = 1_000;
const STORAGE_BUCKET = "chat-files";

type StorageObjectSnapshot = {
  path: string;
  size: number;
  mimeType: string | null;
  updatedAt: string | null;
};

async function removeStoragePaths(paths: string[]) {
  if (paths.length === 0) return { removed: 0, errors: 0 };
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  let removed = 0;
  let errors = 0;
  for (let i = 0; i < paths.length; i += 100) {
    const chunk = paths.slice(i, i + 100);
    const { error } = await supabaseAdmin.storage.from("chat-files").remove(chunk);
    if (error) errors += chunk.length;
    else removed += chunk.length;
  }
  return { removed, errors };
}

async function deleteDashboardCascade(dashboardId: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const [{ data: messageRows }, { count: conversationCount }] = await Promise.all([
    supabaseAdmin
      .from("messages")
      .select("id, attachment_path")
      .eq("dashboard_id", dashboardId)
      .limit(10_000),
    supabaseAdmin
      .from("conversations")
      .select("*", { count: "exact", head: true })
      .eq("dashboard_id", dashboardId),
  ]);

  const paths = (messageRows ?? [])
    .map((m) => m.attachment_path)
    .filter((p): p is string => typeof p === "string" && p.length > 0);
  const storage = await removeStoragePaths(paths);

  const { error: msgError } = await supabaseAdmin.from("messages").delete().eq("dashboard_id", dashboardId);
  if (msgError) throw new Error(`MESSAGES_DELETE_FAILED: ${msgError.message}`);
  const { error: convError } = await supabaseAdmin
    .from("conversations")
    .delete()
    .eq("dashboard_id", dashboardId);
  if (convError) throw new Error(`CONVERSATIONS_DELETE_FAILED: ${convError.message}`);
  const { error: dashError } = await supabaseAdmin.from("dashboards").delete().eq("dashboard_id", dashboardId);
  if (dashError) throw new Error(`DASHBOARD_DELETE_FAILED: ${dashError.message}`);

  return {
    messages: messageRows?.length ?? 0,
    conversations: conversationCount ?? 0,
    files: paths.length,
    storageRemoved: storage.removed,
    storageErrors: storage.errors,
  };
}

async function deleteConversationCascade(conversationId: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: messages } = await supabaseAdmin
    .from("messages")
    .select("id, attachment_path")
    .eq("conversation_id", conversationId)
    .limit(10_000);
  const paths = (messages ?? [])
    .map((m) => m.attachment_path)
    .filter((p): p is string => typeof p === "string" && p.length > 0);
  const storage = await removeStoragePaths(paths);

  const { error: msgError } = await supabaseAdmin
    .from("messages")
    .delete()
    .eq("conversation_id", conversationId);
  if (msgError) throw new Error(`MESSAGES_DELETE_FAILED: ${msgError.message}`);
  const { error: convError } = await supabaseAdmin.from("conversations").delete().eq("id", conversationId);
  if (convError) throw new Error(`CONVERSATION_DELETE_FAILED: ${convError.message}`);

  return {
    messages: messages?.length ?? 0,
    files: paths.length,
    storageRemoved: storage.removed,
    storageErrors: storage.errors,
  };
}

async function listOrphanFileMessageIds(limit = CLEANUP_LIST_LIMIT): Promise<string[]> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: fileMessages } = await supabaseAdmin
    .from("messages")
    .select("id, dashboard_id")
    .not("attachment_path", "is", null)
    .limit(limit);

  const rows = fileMessages ?? [];
  const dashboardIds = Array.from(new Set(rows.map((row) => row.dashboard_id).filter(Boolean)));
  if (dashboardIds.length === 0) return rows.map((row) => row.id);

  const existing = new Set<string>();
  for (let i = 0; i < dashboardIds.length; i += 100) {
    const chunk = dashboardIds.slice(i, i + 100);
    const { data: dashboards } = await supabaseAdmin
      .from("dashboards")
      .select("dashboard_id")
      .in("dashboard_id", chunk);
    for (const dashboard of dashboards ?? []) existing.add(dashboard.dashboard_id);
  }

  return rows.filter((row) => !existing.has(row.dashboard_id)).map((row) => row.id);
}

async function listStorageObjects(prefix = "", max = 5_000): Promise<{ objects: StorageObjectSnapshot[]; maxed: boolean }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const objects: StorageObjectSnapshot[] = [];
  const queue = [prefix];

  while (queue.length > 0 && objects.length < max) {
    const current = queue.shift() ?? "";
    const { data, error } = await supabaseAdmin.storage.from(STORAGE_BUCKET).list(current, {
      limit: 1_000,
      offset: 0,
      sortBy: { column: "name", order: "asc" },
    });
    if (error) break;

    for (const item of data ?? []) {
      const path = current ? `${current}/${item.name}` : item.name;
      const meta = item.metadata as { size?: number; mimetype?: string; mimeType?: string } | null;
      const size = typeof meta?.size === "number" ? meta.size : 0;
      const isFolder = !item.id && !item.updated_at && size === 0;
      if (isFolder) {
        queue.push(path);
        continue;
      }
      objects.push({
        path,
        size,
        mimeType: meta?.mimetype ?? meta?.mimeType ?? null,
        updatedAt: item.updated_at ?? item.created_at ?? null,
      });
      if (objects.length >= max) break;
    }
  }

  return { objects, maxed: queue.length > 0 || objects.length >= max };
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

export const adminExtendDashboard = createServerFn({ method: "POST" }).middleware([csrfGuard])
  .inputValidator((input: unknown) =>
    z
      .object({
        id: z.string().min(1).max(64),
        minutes: z.number().int().min(5).max(60 * 24 * 30),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const admin = await requireAdminRole("moderator");
    if (!admin) return { ok: false as const, error: "UNAUTHORIZED" };
    if (isForbiddenAdmin(admin)) return roleDenied(admin.requiredRole);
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

export const adminForceExpireDashboard = createServerFn({ method: "POST" }).middleware([csrfGuard])
  .inputValidator((input: unknown) => z.object({ id: z.string().min(1).max(64) }).parse(input))
  .handler(async ({ data }) => {
    const admin = await requireAdminRole("moderator");
    if (!admin) return { ok: false as const, error: "UNAUTHORIZED" };
    if (isForbiddenAdmin(admin)) return roleDenied(admin.requiredRole);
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

export const adminDeleteDashboard = createServerFn({ method: "POST" }).middleware([csrfGuard])
  .inputValidator((input: unknown) =>
    z.object({ id: z.string().min(1).max(64), confirm: z.literal(true) }).parse(input),
  )
  .handler(async ({ data }) => {
    const admin = await requireAdminRole("super_admin");
    if (!admin) return { ok: false as const, error: "UNAUTHORIZED" };
    if (isForbiddenAdmin(admin)) return roleDenied(admin.requiredRole);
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

export const adminResetDashboardPin = createServerFn({ method: "POST" }).middleware([csrfGuard])
  .inputValidator((input: unknown) => z.object({ id: z.string().min(1).max(64) }).parse(input))
  .handler(async ({ data }) => {
    const admin = await requireAdminRole("super_admin");
    if (!admin) return { ok: false as const, error: "UNAUTHORIZED" };
    if (isForbiddenAdmin(admin)) return roleDenied(admin.requiredRole);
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

export const adminListConversations = createServerFn({ method: "POST" }).middleware([csrfGuard])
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

export const adminGetConversation = createServerFn({ method: "POST" }).middleware([csrfGuard])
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

export const adminCloseConversation = createServerFn({ method: "POST" }).middleware([csrfGuard])
  .inputValidator((input: unknown) => z.object({ id: z.string().min(1).max(64) }).parse(input))
  .handler(async ({ data }) => {
    const admin = await requireAdminRole("moderator");
    if (!admin) return { ok: false as const, error: "UNAUTHORIZED" };
    if (isForbiddenAdmin(admin)) return roleDenied(admin.requiredRole);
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

export const adminDeleteConversation = createServerFn({ method: "POST" }).middleware([csrfGuard])
  .inputValidator((input: unknown) => z.object({ id: z.string().min(1).max(64) }).parse(input))
  .handler(async ({ data }) => {
    const admin = await requireAdminRole("super_admin");
    if (!admin) return { ok: false as const, error: "UNAUTHORIZED" };
    if (isForbiddenAdmin(admin)) return roleDenied(admin.requiredRole);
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

export const adminExportConversation = createServerFn({ method: "POST" }).middleware([csrfGuard])
  .inputValidator((input: unknown) => z.object({ id: z.string().min(1).max(64) }).parse(input))
  .handler(async ({ data }) => {
    const admin = await requireAdminRole("moderator");
    if (!admin) return { ok: false as const, error: "UNAUTHORIZED" };
    if (isForbiddenAdmin(admin)) return roleDenied(admin.requiredRole);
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

export const adminListMessages = createServerFn({ method: "POST" }).middleware([csrfGuard])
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

export const adminDeleteMessage = createServerFn({ method: "POST" }).middleware([csrfGuard])
  .inputValidator((input: unknown) => z.object({ id: z.string().min(1).max(64) }).parse(input))
  .handler(async ({ data }) => {
    const admin = await requireAdminRole("moderator");
    if (!admin) return { ok: false as const, error: "UNAUTHORIZED" };
    if (isForbiddenAdmin(admin)) return roleDenied(admin.requiredRole);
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

export const adminListFiles = createServerFn({ method: "POST" }).middleware([csrfGuard])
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

export const adminSignFileDownload = createServerFn({ method: "POST" }).middleware([csrfGuard])
  .inputValidator((input: unknown) => z.object({ id: z.string().min(1).max(64) }).parse(input))
  .handler(async ({ data }) => {
    const admin = await requireAdminRole("support");
    if (!admin) return { ok: false as const, error: "UNAUTHORIZED" };
    if (isForbiddenAdmin(admin)) return roleDenied(admin.requiredRole);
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

export const adminDeleteFile = createServerFn({ method: "POST" }).middleware([csrfGuard])
  .inputValidator((input: unknown) => z.object({ id: z.string().min(1).max(64) }).parse(input))
  .handler(async ({ data }) => {
    const admin = await requireAdminRole("moderator");
    if (!admin) return { ok: false as const, error: "UNAUTHORIZED" };
    if (isForbiddenAdmin(admin)) return roleDenied(admin.requiredRole);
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

export const adminListIpRecords = createServerFn({ method: "POST" }).middleware([csrfGuard])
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

export const adminListIpBlocks = createServerFn({ method: "POST" }).middleware([csrfGuard])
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

export const adminBlockIp = createServerFn({ method: "POST" }).middleware([csrfGuard])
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
    const admin = await requireAdminRole("moderator");
    if (!admin) return { ok: false as const, error: "UNAUTHORIZED" };
    if (isForbiddenAdmin(admin)) return roleDenied(admin.requiredRole);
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
          created_by: admin.adminId,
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

export const adminUnblockIp = createServerFn({ method: "POST" }).middleware([csrfGuard])
  .inputValidator((input: unknown) =>
    z.object({ ip: z.string().trim().regex(IP_RE, "Invalid IP") }).parse(input),
  )
  .handler(async ({ data }) => {
    const admin = await requireAdminRole("moderator");
    if (!admin) return { ok: false as const, error: "UNAUTHORIZED" };
    if (isForbiddenAdmin(admin)) return roleDenied(admin.requiredRole);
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

export const adminUpdateRateLimits = createServerFn({ method: "POST" }).middleware([csrfGuard])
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
    const admin = await requireAdminRole("super_admin");
    if (!admin) return { ok: false as const, error: "UNAUTHORIZED" };
    if (isForbiddenAdmin(admin)) return roleDenied(admin.requiredRole);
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

export const adminAnalytics = createServerFn({ method: "POST" }).middleware([csrfGuard])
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

export const adminListAuditLog = createServerFn({ method: "POST" }).middleware([csrfGuard])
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

// ============ Phase G: Cleanup & Maintenance ============

export const adminCleanupSummary = createServerFn({ method: "GET" }).handler(async () => {
  const admin = await requireAdminSession();
  if (!admin) return { ok: false as const, error: "UNAUTHORIZED" };
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  const now = new Date().toISOString();
  const closedRetentionCutoff = new Date(Date.now() - 7 * 86_400_000).toISOString();

  const orphanFileIdsPromise = listOrphanFileMessageIds();
  const [
    expiredDashboards,
    closedConversations,
    activeExpiredConversations,
    files,
    expiredIpBlocks,
    queuedJobs,
    runningJobs,
    failedJobs,
    completedJobs,
    orphanFileIds,
  ] = await Promise.all([
    supabaseAdmin
      .from("dashboards")
      .select("*", { count: "exact", head: true })
      .or(`expires_at.lte.${now},status.neq.active`),
    supabaseAdmin
      .from("conversations")
      .select("*", { count: "exact", head: true })
      .eq("status", "closed")
      .lte("closed_at", closedRetentionCutoff),
    supabaseAdmin
      .from("conversations")
      .select("*", { count: "exact", head: true })
      .eq("status", "active")
      .lt("last_activity", closedRetentionCutoff),
    supabaseAdmin
      .from("messages")
      .select("attachment_size")
      .not("attachment_path", "is", null)
      .limit(10_000),
    supabaseAdmin
      .from("ip_blocks")
      .select("*", { count: "exact", head: true })
      .not("expires_at", "is", null)
      .lte("expires_at", now),
    supabaseAdmin.from("cleanup_jobs").select("*", { count: "exact", head: true }).eq("status", "queued"),
    supabaseAdmin.from("cleanup_jobs").select("*", { count: "exact", head: true }).eq("status", "running"),
    supabaseAdmin.from("cleanup_jobs").select("*", { count: "exact", head: true }).eq("status", "failed"),
    supabaseAdmin.from("cleanup_jobs").select("*", { count: "exact", head: true }).eq("status", "completed"),
    orphanFileIdsPromise,
  ]);

  const storageBytes = (files.data ?? []).reduce((sum, row) => sum + (row.attachment_size ?? 0), 0);

  return {
    ok: true as const,
    generatedAt: now,
    retention: {
      closedConversationDays: 7,
      closedRetentionCutoff,
    },
    queue: {
      queued: queuedJobs.count ?? 0,
      running: runningJobs.count ?? 0,
      failed: failedJobs.count ?? 0,
      completed: completedJobs.count ?? 0,
    },
    candidates: {
      expiredDashboards: expiredDashboards.count ?? 0,
      closedConversations: closedConversations.count ?? 0,
      staleActiveConversations: activeExpiredConversations.count ?? 0,
      orphanFiles: orphanFileIds.length,
      expiredIpBlocks: expiredIpBlocks.count ?? 0,
    },
    storage: {
      files: files.data?.length ?? 0,
      bytes: storageBytes,
    },
  };
});

export const adminListCleanupJobs = createServerFn({ method: "POST" }).middleware([csrfGuard])
  .inputValidator((input: unknown) =>
    z
      .object({
        status: z.enum(["all", ...CLEANUP_JOB_STATUSES]).optional().default("all"),
        kind: z.enum(["all", ...CLEANUP_JOB_KINDS]).optional().default("all"),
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
    let q = supabaseAdmin.from("cleanup_jobs").select("*", { count: "exact" });
    if (data.status !== "all") q = q.eq("status", data.status);
    if (data.kind !== "all") q = q.eq("kind", data.kind);
    const { data: rows, count, error } = await q
      .order("created_at", { ascending: false })
      .range(from, to);
    if (error) return { ok: false as const, error: "QUERY_FAILED" };
    return { ok: true as const, rows: rows ?? [], count: count ?? 0 };
  });

export const adminEnqueueCleanup = createServerFn({ method: "POST" }).middleware([csrfGuard])
  .inputValidator((input: unknown) =>
    z
      .object({
        targets: z
          .array(z.enum(["expired_dashboards", "closed_conversations", "orphan_files", "expired_ip_blocks"]))
          .min(1),
        closedConversationDays: z.number().int().min(1).max(365).optional().default(7),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const admin = await requireAdminRole("moderator");
    if (!admin) return { ok: false as const, error: "UNAUTHORIZED" };
    if (isForbiddenAdmin(admin)) return roleDenied(admin.requiredRole);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const now = new Date().toISOString();
    const closedCutoff = new Date(Date.now() - data.closedConversationDays * 86_400_000).toISOString();
    const rows: Array<{ kind: string; target_type: string; target_id: string; scheduled_for: string }> = [];

    if (data.targets.includes("expired_dashboards")) {
      const { data: dashboards } = await supabaseAdmin
        .from("dashboards")
        .select("dashboard_id")
        .or(`expires_at.lte.${now},status.neq.active`)
        .limit(CLEANUP_LIST_LIMIT);
      for (const row of dashboards ?? []) {
        rows.push({
          kind: "delete_expired_dashboard",
          target_type: "dashboard",
          target_id: row.dashboard_id,
          scheduled_for: now,
        });
      }
    }

    if (data.targets.includes("closed_conversations")) {
      const { data: conversations } = await supabaseAdmin
        .from("conversations")
        .select("id")
        .eq("status", "closed")
        .lte("closed_at", closedCutoff)
        .limit(CLEANUP_LIST_LIMIT);
      for (const row of conversations ?? []) {
        rows.push({
          kind: "delete_closed_conversation",
          target_type: "conversation",
          target_id: row.id,
          scheduled_for: now,
        });
      }
    }

    if (data.targets.includes("orphan_files")) {
      const fileRows = await listOrphanFileMessageIds();
      for (const id of fileRows) {
        rows.push({
          kind: "remove_orphan_file",
          target_type: "message",
          target_id: id,
          scheduled_for: now,
        });
      }
    }

    if (data.targets.includes("expired_ip_blocks")) {
      const { data: blocks } = await supabaseAdmin
        .from("ip_blocks")
        .select("ip")
        .not("expires_at", "is", null)
        .lte("expires_at", now)
        .limit(CLEANUP_LIST_LIMIT);
      for (const row of blocks ?? []) {
        rows.push({
          kind: "purge_expired_ip_block",
          target_type: "ip",
          target_id: row.ip,
          scheduled_for: now,
        });
      }
    }

    const deduped = Array.from(new Map(rows.map((row) => [`${row.kind}:${row.target_id}`, row])).values());
    if (deduped.length === 0) return { ok: true as const, inserted: 0 };

    const { error } = await supabaseAdmin.from("cleanup_jobs").insert(deduped);
    if (error) return { ok: false as const, error: "ENQUEUE_FAILED" };

    await audit("cleanup.enqueue", {
      adminId: admin.adminId,
      email: admin.email,
      targetType: "cleanup_jobs",
      metadata: { targets: data.targets, inserted: deduped.length, closedConversationDays: data.closedConversationDays },
    });
    return { ok: true as const, inserted: deduped.length };
  });

export const adminRunCleanupJobs = createServerFn({ method: "POST" }).middleware([csrfGuard])
  .inputValidator((input: unknown) =>
    z
      .object({
        limit: z.number().int().min(1).max(100).optional().default(25),
        includeFailed: z.boolean().optional().default(false),
      })
      .parse(input ?? {}),
  )
  .handler(async ({ data }) => {
    const admin = await requireAdminRole("moderator");
    if (!admin) return { ok: false as const, error: "UNAUTHORIZED" };
    if (isForbiddenAdmin(admin)) return roleDenied(admin.requiredRole);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const now = new Date().toISOString();
    const statuses = data.includeFailed ? ["queued", "failed"] : ["queued"];
    const { data: jobs, error } = await supabaseAdmin
      .from("cleanup_jobs")
      .select("*")
      .in("status", statuses)
      .lte("scheduled_for", now)
      .order("scheduled_for", { ascending: true })
      .limit(data.limit);

    if (error) return { ok: false as const, error: "QUERY_FAILED" };

    const results: Array<{
      id: string;
      ok: boolean;
      kind: string;
      targetId: string;
      error?: string;
      details?: Record<string, string | number | boolean | null>;
    }> = [];
    for (const job of jobs ?? []) {
      await supabaseAdmin
        .from("cleanup_jobs")
        .update({ status: "running", started_at: new Date().toISOString(), attempts: (job.attempts ?? 0) + 1, last_error: null })
        .eq("id", job.id);
      try {
        let details: Record<string, string | number | boolean | null> = {};
        if (job.kind === "delete_expired_dashboard") {
          details = await deleteDashboardCascade(job.target_id);
        } else if (job.kind === "delete_closed_conversation") {
          details = await deleteConversationCascade(job.target_id);
        } else if (job.kind === "remove_orphan_file") {
          const { data: msg } = await supabaseAdmin
            .from("messages")
            .select("id, attachment_path")
            .eq("id", job.target_id)
            .maybeSingle();
          if (msg?.attachment_path) {
            await removeStoragePaths([msg.attachment_path]);
            await supabaseAdmin
              .from("messages")
              .update({
                attachment_path: null,
                attachment_name: null,
                attachment_type: null,
                attachment_size: null,
              })
              .eq("id", job.target_id);
          }
          details = { fileRemoved: Boolean(msg?.attachment_path) };
        } else if (job.kind === "purge_expired_ip_block") {
          const { error: deleteError } = await supabaseAdmin.from("ip_blocks").delete().eq("ip", job.target_id);
          if (deleteError) throw new Error(`IP_BLOCK_DELETE_FAILED: ${deleteError.message}`);
          details = { ip: job.target_id };
        } else {
          throw new Error(`UNKNOWN_JOB_KIND: ${job.kind}`);
        }

        await supabaseAdmin
          .from("cleanup_jobs")
          .update({ status: "completed", completed_at: new Date().toISOString(), last_error: null })
          .eq("id", job.id);
        results.push({ id: job.id, ok: true, kind: job.kind, targetId: job.target_id, details });
      } catch (err) {
        const message = err instanceof Error ? err.message : "CLEANUP_FAILED";
        await supabaseAdmin
          .from("cleanup_jobs")
          .update({ status: "failed", last_error: message, completed_at: new Date().toISOString() })
          .eq("id", job.id);
        results.push({ id: job.id, ok: false, kind: job.kind, targetId: job.target_id, error: message });
      }
    }

    await audit("cleanup.run", {
      adminId: admin.adminId,
      email: admin.email,
      targetType: "cleanup_jobs",
      metadata: {
        limit: data.limit,
        processed: results.length,
        succeeded: results.filter((r) => r.ok).length,
        failed: results.filter((r) => !r.ok).length,
      },
    });

    return {
      ok: true as const,
      processed: results.length,
      succeeded: results.filter((r) => r.ok).length,
      failed: results.filter((r) => !r.ok).length,
      results,
    };
  });

export const adminVacuumCleanupJobs = createServerFn({ method: "POST" }).middleware([csrfGuard])
  .inputValidator((input: unknown) =>
    z.object({ olderThanDays: z.number().int().min(1).max(365).optional().default(30) }).parse(input ?? {}),
  )
  .handler(async ({ data }) => {
    const admin = await requireAdminRole("moderator");
    if (!admin) return { ok: false as const, error: "UNAUTHORIZED" };
    if (isForbiddenAdmin(admin)) return roleDenied(admin.requiredRole);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const cutoff = new Date(Date.now() - data.olderThanDays * 86_400_000).toISOString();
    const { count } = await supabaseAdmin
      .from("cleanup_jobs")
      .select("*", { count: "exact", head: true })
      .eq("status", "completed")
      .lte("completed_at", cutoff);
    const { error } = await supabaseAdmin
      .from("cleanup_jobs")
      .delete()
      .eq("status", "completed")
      .lte("completed_at", cutoff);
    if (error) return { ok: false as const, error: "DELETE_FAILED" };
    await audit("cleanup.vacuum", {
      adminId: admin.adminId,
      email: admin.email,
      targetType: "cleanup_jobs",
      metadata: { olderThanDays: data.olderThanDays, deleted: count ?? 0 },
    });
    return { ok: true as const, deleted: count ?? 0 };
  });

// ============ Phase H: Storage Operations ==========

export const adminStorageOverview = createServerFn({ method: "GET" }).handler(async () => {
  const admin = await requireAdminSession();
  if (!admin) return { ok: false as const, error: "UNAUTHORIZED" };
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  const [{ data: fileRows }, { data: settings }, { data: rateLimits }, bucketResult, storageResult] =
    await Promise.all([
      supabaseAdmin
        .from("messages")
        .select("id, dashboard_id, conversation_id, sender, attachment_name, attachment_path, attachment_size, attachment_type, created_at")
        .not("attachment_path", "is", null)
        .limit(10_000),
      supabaseAdmin.from("admin_settings").select("max_file_size_bytes, allowed_file_types").eq("id", 1).maybeSingle(),
      supabaseAdmin.from("rate_limit_config").select("max_upload_size_bytes, max_uploads_per_hour").eq("id", 1).maybeSingle(),
      supabaseAdmin.storage.getBucket(STORAGE_BUCKET),
      listStorageObjects("", 10_000),
    ]);

  const indexed = fileRows ?? [];
  const indexedPaths = new Set(indexed.map((row) => row.attachment_path).filter(Boolean));
  const storagePaths = new Set(storageResult.objects.map((obj) => obj.path));
  const indexedBytes = indexed.reduce((sum, row) => sum + (row.attachment_size ?? 0), 0);
  const storageBytes = storageResult.objects.reduce((sum, obj) => sum + obj.size, 0);
  const missingObjects = indexed.filter((row) => row.attachment_path && !storagePaths.has(row.attachment_path));
  const unindexedObjects = storageResult.objects.filter((obj) => !indexedPaths.has(obj.path));

  const byType = new Map<string, { type: string; count: number; bytes: number }>();
  for (const row of indexed) {
    const type = row.attachment_type || "unknown";
    const entry = byType.get(type) ?? { type, count: 0, bytes: 0 };
    entry.count += 1;
    entry.bytes += row.attachment_size ?? 0;
    byType.set(type, entry);
  }

  const largestFiles = [...indexed]
    .sort((a, b) => (b.attachment_size ?? 0) - (a.attachment_size ?? 0))
    .slice(0, 10);

  return {
    ok: true as const,
    generatedAt: new Date().toISOString(),
    bucket: bucketResult.data
      ? {
          id: bucketResult.data.id,
          name: bucketResult.data.name,
          public: bucketResult.data.public,
          fileSizeLimit: bucketResult.data.file_size_limit ?? null,
          allowedMimeTypes: bucketResult.data.allowed_mime_types ?? null,
        }
      : null,
    limits: {
      appMaxFileSizeBytes: 10 * 1024 * 1024,
      settingsMaxFileSizeBytes: settings?.max_file_size_bytes ?? null,
      rateLimitMaxUploadSizeBytes: rateLimits?.max_upload_size_bytes ?? null,
      maxUploadsPerHour: rateLimits?.max_uploads_per_hour ?? null,
      allowedFileTypes: settings?.allowed_file_types ?? null,
    },
    indexed: {
      files: indexed.length,
      bytes: indexedBytes,
    },
    storage: {
      files: storageResult.objects.length,
      bytes: storageBytes,
      scanLimited: storageResult.maxed,
    },
    consistency: {
      missingObjects: missingObjects.length,
      unindexedObjects: unindexedObjects.length,
      missingSamples: missingObjects.slice(0, 10).map((row) => ({
        id: row.id,
        path: row.attachment_path,
        name: row.attachment_name,
      })),
      unindexedSamples: unindexedObjects.slice(0, 10),
    },
    byType: Array.from(byType.values()).sort((a, b) => b.bytes - a.bytes).slice(0, 12),
    largestFiles,
  };
});

export const adminListStorageObjects = createServerFn({ method: "POST" }).middleware([csrfGuard])
  .inputValidator((input: unknown) =>
    z
      .object({
        q: z.string().trim().max(120).optional().default(""),
        prefix: z.string().trim().max(256).optional().default(""),
        page: z.number().int().min(0).max(10_000).optional().default(0),
        pageSize: z.number().int().min(1).max(100).optional().default(25),
      })
      .parse(input ?? {}),
  )
  .handler(async ({ data }) => {
    const admin = await requireAdminSession();
    if (!admin) return { ok: false as const, error: "UNAUTHORIZED" };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const [storageResult, indexedResult] = await Promise.all([
      listStorageObjects(data.prefix, 10_000),
      supabaseAdmin
        .from("messages")
        .select("id, dashboard_id, conversation_id, attachment_path, attachment_name, attachment_size, attachment_type, created_at")
        .not("attachment_path", "is", null)
        .limit(10_000),
    ]);

    const indexed = new Map((indexedResult.data ?? []).map((row) => [row.attachment_path, row]));
    const needle = data.q.toLowerCase();
    const filtered = storageResult.objects.filter((obj) => {
      if (!needle) return true;
      const indexedRow = indexed.get(obj.path);
      return (
        obj.path.toLowerCase().includes(needle) ||
        (indexedRow?.attachment_name ?? "").toLowerCase().includes(needle) ||
        (indexedRow?.dashboard_id ?? "").toLowerCase().includes(needle) ||
        (indexedRow?.conversation_id ?? "").toLowerCase().includes(needle)
      );
    });
    const from = data.page * data.pageSize;
    const rows = filtered.slice(from, from + data.pageSize).map((obj) => ({
      ...obj,
      indexed: Boolean(indexed.get(obj.path)),
      message: indexed.get(obj.path) ?? null,
    }));

    return {
      ok: true as const,
      rows,
      count: filtered.length,
      scanLimited: storageResult.maxed,
    };
  });

export const adminDeleteStorageObject = createServerFn({ method: "POST" }).middleware([csrfGuard])
  .inputValidator((input: unknown) =>
    z.object({ path: z.string().min(1).max(1024), removeMessageAttachment: z.boolean().optional().default(true) }).parse(input),
  )
  .handler(async ({ data }) => {
    const admin = await requireAdminRole("moderator");
    if (!admin) return { ok: false as const, error: "UNAUTHORIZED" };
    if (isForbiddenAdmin(admin)) return roleDenied(admin.requiredRole);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: before } = await supabaseAdmin
      .from("messages")
      .select("id, dashboard_id, conversation_id, attachment_path, attachment_name, attachment_size, attachment_type")
      .eq("attachment_path", data.path)
      .maybeSingle();
    const { error: removeError } = await supabaseAdmin.storage.from(STORAGE_BUCKET).remove([data.path]);
    if (removeError) return { ok: false as const, error: "STORAGE_DELETE_FAILED" };

    if (before && data.removeMessageAttachment) {
      const { error } = await supabaseAdmin
        .from("messages")
        .update({
          attachment_path: null,
          attachment_name: null,
          attachment_size: null,
          attachment_type: null,
        })
        .eq("id", before.id);
      if (error) return { ok: false as const, error: "MESSAGE_UPDATE_FAILED" };
    }

    await audit("storage.object_delete", {
      adminId: admin.adminId,
      email: admin.email,
      targetType: "storage_object",
      targetId: data.path,
      before,
      metadata: { removeMessageAttachment: data.removeMessageAttachment },
    });
    return { ok: true as const, indexed: Boolean(before) };
  });

export const adminStoragePolicyCheck = createServerFn({ method: "GET" }).handler(async () => {
  const admin = await requireAdminSession();
  if (!admin) return { ok: false as const, error: "UNAUTHORIZED" };
  const overview = await adminStorageOverview();
  if (!overview.ok) return overview;

  const checks = [
    {
      key: "private_bucket",
      label: "Bucket is private",
      ok: overview.bucket?.public === false,
      detail: overview.bucket ? (overview.bucket.public ? "public" : "private") : "bucket not found",
    },
    {
      key: "upload_limit_aligned",
      label: "Upload limits are aligned",
      ok:
        overview.limits.settingsMaxFileSizeBytes === overview.limits.appMaxFileSizeBytes &&
        overview.limits.rateLimitMaxUploadSizeBytes === overview.limits.appMaxFileSizeBytes,
      detail: `${overview.limits.appMaxFileSizeBytes} app / ${overview.limits.settingsMaxFileSizeBytes ?? "—"} settings / ${overview.limits.rateLimitMaxUploadSizeBytes ?? "—"} rate`,
    },
    {
      key: "no_missing_objects",
      label: "Indexed files exist in storage",
      ok: overview.consistency.missingObjects === 0,
      detail: `${overview.consistency.missingObjects} missing indexed object(s)`,
    },
    {
      key: "no_unindexed_objects",
      label: "Storage objects are indexed",
      ok: overview.consistency.unindexedObjects === 0,
      detail: `${overview.consistency.unindexedObjects} unindexed object(s)`,
    },
  ];

  return {
    ok: true as const,
    checks,
    passed: checks.filter((check) => check.ok).length,
    failed: checks.filter((check) => !check.ok).length,
  };
});

// ============ Phase I: System Health & Settings ==========

function hasEnv(name: string) {
  return typeof process !== "undefined" && Boolean(process.env[name]);
}

export const adminSystemHealth = createServerFn({ method: "GET" }).handler(async () => {
  const admin = await requireAdminSession();
  if (!admin) return { ok: false as const, error: "UNAUTHORIZED" };
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  const now = new Date();
  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
  const staleCutoff = new Date(Date.now() - 15 * 60_000).toISOString();
  const serviceRoleConfigured = hasEnv("SUPABASE_SERVICE_ROLE_KEY") || hasEnv("NTC_SUPABASE_SERVICE_ROLE_KEY");

  const queries = await Promise.allSettled([
    supabaseAdmin.from("admin_settings").select("*").eq("id", 1).maybeSingle(),
    supabaseAdmin.from("rate_limit_config").select("*").eq("id", 1).maybeSingle(),
    supabaseAdmin.from("dashboards").select("*", { count: "exact", head: true }),
    supabaseAdmin.from("dashboards").select("*", { count: "exact", head: true }).eq("status", "active"),
    supabaseAdmin.from("dashboards").select("*", { count: "exact", head: true }).neq("status", "active"),
    supabaseAdmin.from("conversations").select("*", { count: "exact", head: true }),
    supabaseAdmin.from("conversations").select("*", { count: "exact", head: true }).eq("status", "active"),
    supabaseAdmin.from("conversations").select("*", { count: "exact", head: true }).eq("status", "closed"),
    supabaseAdmin.from("conversations").select("*", { count: "exact", head: true }).eq("status", "active").gte("last_activity", staleCutoff),
    supabaseAdmin.from("messages").select("*", { count: "exact", head: true }),
    supabaseAdmin.from("messages").select("*", { count: "exact", head: true }).gte("created_at", dayStart),
    supabaseAdmin.from("messages").select("*", { count: "exact", head: true }).not("attachment_path", "is", null),
    supabaseAdmin.from("cleanup_jobs").select("*", { count: "exact", head: true }).eq("status", "queued"),
    supabaseAdmin.from("cleanup_jobs").select("*", { count: "exact", head: true }).eq("status", "running"),
    supabaseAdmin.from("cleanup_jobs").select("*", { count: "exact", head: true }).eq("status", "failed"),
    supabaseAdmin.from("security_events").select("*", { count: "exact", head: true }).eq("status", "open"),
    supabaseAdmin.from("admin_audit_log").select("*", { count: "exact", head: true }).gte("created_at", dayStart),
    supabaseAdmin.storage.getBucket(STORAGE_BUCKET),
  ]);

  const valueAt = <T,>(index: number): T | null => {
    const entry = queries[index];
    if (!entry || entry.status !== "fulfilled") return null;
    return entry.value as T;
  };
  const countAt = (index: number) => valueAt<{ count: number | null; error: unknown }>(index)?.count ?? 0;
  const errorAt = (index: number) => Boolean(valueAt<{ error: unknown }>(index)?.error) || queries[index]?.status === "rejected";

  const settings = valueAt<{ data: Record<string, unknown> | null; error: unknown }>(0)?.data ?? null;
  const rateLimits = valueAt<{ data: Record<string, unknown> | null; error: unknown }>(1)?.data ?? null;
  const bucket = valueAt<{ data: { id: string; name: string; public: boolean; file_size_limit?: number | null } | null; error: unknown }>(17)?.data ?? null;

  const dbErrors = queries.filter((_, index) => index < 17 && errorAt(index)).length;
  const env = [
    { key: "SUPABASE_URL", label: "Supabase URL", ok: hasEnv("SUPABASE_URL"), critical: true },
    { key: "SUPABASE_SERVICE_ROLE_KEY", label: "Service role key", ok: serviceRoleConfigured, critical: true },
    { key: "SESSION_SECRET", label: "Session secret", ok: hasEnv("SESSION_SECRET"), critical: true },
    { key: "ADMIN_SEED_EMAIL", label: "Seed admin email", ok: hasEnv("ADMIN_SEED_EMAIL"), critical: false },
    { key: "ADMIN_SEED_PIN", label: "Seed admin PIN", ok: hasEnv("ADMIN_SEED_PIN"), critical: false },
  ];

  const settingsMaxFileSize = typeof settings?.max_file_size_bytes === "number" ? settings.max_file_size_bytes : null;
  const rateLimitMaxUploadSize = typeof rateLimits?.max_upload_size_bytes === "number" ? rateLimits.max_upload_size_bytes : null;
  const checks = [
    {
      key: "database",
      label: "Database reachable",
      ok: dbErrors === 0,
      detail: dbErrors === 0 ? "All admin probes succeeded" : `${dbErrors} probe(s) failed`,
      severity: "critical" as const,
    },
    {
      key: "service_role",
      label: "Service role configured",
      ok: serviceRoleConfigured,
      detail: serviceRoleConfigured ? "Server can bypass locked-down RLS" : "Set SUPABASE_SERVICE_ROLE_KEY or NTC_SUPABASE_SERVICE_ROLE_KEY",
      severity: "critical" as const,
    },
    {
      key: "sessions",
      label: "Session secret configured",
      ok: hasEnv("SESSION_SECRET"),
      detail: hasEnv("SESSION_SECRET") ? "Admin cookies can be encrypted" : "SESSION_SECRET is missing",
      severity: "critical" as const,
    },
    {
      key: "storage_private",
      label: "Storage bucket is private",
      ok: bucket?.public === false,
      detail: bucket ? (bucket.public ? "Bucket is public" : "Bucket is private") : "Bucket not found",
      severity: "critical" as const,
    },
    {
      key: "upload_limits",
      label: "Upload limits aligned",
      ok: settingsMaxFileSize === 10 * 1024 * 1024 && rateLimitMaxUploadSize === 10 * 1024 * 1024,
      detail: `settings ${settingsMaxFileSize ?? "—"} / rate ${rateLimitMaxUploadSize ?? "—"}`,
      severity: "warning" as const,
    },
    {
      key: "cleanup_failures",
      label: "No failed cleanup jobs",
      ok: countAt(14) === 0,
      detail: `${countAt(14)} failed job(s)` ,
      severity: "warning" as const,
    },
    {
      key: "security_events",
      label: "No open security events",
      ok: countAt(15) === 0,
      detail: `${countAt(15)} open event(s)`,
      severity: "warning" as const,
    },
  ];

  return {
    ok: true as const,
    generatedAt: new Date().toISOString(),
    runtime: {
      uptimeSeconds: typeof process !== "undefined" && typeof process.uptime === "function" ? Math.round(process.uptime()) : null,
      nodeEnv: typeof process !== "undefined" ? process.env.NODE_ENV ?? null : null,
    },
    env,
    checks,
    status: checks.some((c) => !c.ok && c.severity === "critical")
      ? "critical"
      : checks.some((c) => !c.ok)
        ? "warning"
        : "healthy",
    metrics: {
      dashboardsTotal: countAt(2),
      dashboardsActive: countAt(3),
      dashboardsInactive: countAt(4),
      conversationsTotal: countAt(5),
      conversationsActive: countAt(6),
      conversationsClosed: countAt(7),
      conversationsActiveRecently: countAt(8),
      messagesTotal: countAt(9),
      messagesToday: countAt(10),
      filesIndexed: countAt(11),
      cleanupQueued: countAt(12),
      cleanupRunning: countAt(13),
      cleanupFailed: countAt(14),
      openSecurityEvents: countAt(15),
      auditEventsToday: countAt(16),
    },
    storage: bucket
      ? {
          id: bucket.id,
          name: bucket.name,
          public: bucket.public,
          fileSizeLimit: bucket.file_size_limit ?? null,
        }
      : null,
  };
});

export const adminGetSystemSettings = createServerFn({ method: "GET" }).handler(async () => {
  const admin = await requireAdminSession();
  if (!admin) return { ok: false as const, error: "UNAUTHORIZED" };
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin.from("admin_settings").select("*").eq("id", 1).maybeSingle();
  if (error) return { ok: false as const, error: "QUERY_FAILED" };
  return { ok: true as const, row: data };
});

export const adminUpdateSystemSettings = createServerFn({ method: "POST" }).middleware([csrfGuard])
  .inputValidator((input: unknown) =>
    z
      .object({
        platform_name: z.string().trim().min(1).max(80),
        maintenance_mode: z.boolean(),
        default_dashboard_duration_seconds: z.number().int().min(300).max(30 * 86_400),
        max_dashboard_duration_seconds: z.number().int().min(300).max(365 * 86_400),
        max_file_size_bytes: z.number().int().min(1024).max(100 * 1024 * 1024),
        allowed_file_types: z.array(z.string().trim().min(1).max(120)).min(1).max(50),
        cleanup_schedule_minutes: z.number().int().min(1).max(24 * 60),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const admin = await requireAdminRole("super_admin");
    if (!admin) return { ok: false as const, error: "UNAUTHORIZED" };
    if (isForbiddenAdmin(admin)) return roleDenied(admin.requiredRole);
    if (data.default_dashboard_duration_seconds > data.max_dashboard_duration_seconds) {
      return { ok: false as const, error: "DEFAULT_DURATION_EXCEEDS_MAX" };
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: before } = await supabaseAdmin.from("admin_settings").select("*").eq("id", 1).maybeSingle();
    const { data: row, error } = await supabaseAdmin
      .from("admin_settings")
      .update({ ...data, updated_at: new Date().toISOString() })
      .eq("id", 1)
      .select("*")
      .single();
    if (error) return { ok: false as const, error: "UPDATE_FAILED" };
    await audit("system.settings_update", {
      adminId: admin.adminId,
      email: admin.email,
      targetType: "admin_settings",
      targetId: "1",
      before,
      after: row,
    });
    return { ok: true as const, row };
  });

// ============ Phase J: Security, Realtime, Logs & Profile ==========

export const adminListSecurityEvents = createServerFn({ method: "POST" }).middleware([csrfGuard])
  .inputValidator((input: unknown) =>
    z
      .object({
        q: z.string().trim().max(120).optional().default(""),
        status: z.enum(["all", "open", "reviewed", "dismissed"]).optional().default("all"),
        severity: z.enum(["all", "info", "warning", "critical"]).optional().default("all"),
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
    let query = supabaseAdmin.from("security_events").select("*", { count: "exact" });
    if (data.q) query = query.or(`kind.ilike.%${data.q}%,message.ilike.%${data.q}%,ip.ilike.%${data.q}%,dashboard_id.ilike.%${data.q}%`);
    if (data.status !== "all") query = query.eq("status", data.status);
    if (data.severity !== "all") query = query.eq("severity", data.severity);
    const { data: rows, count, error } = await query.order("created_at", { ascending: false }).range(from, to);
    if (error) return { ok: false as const, error: "QUERY_FAILED" };
    return { ok: true as const, rows: rows ?? [], count: count ?? 0 };
  });

export const adminReviewSecurityEvent = createServerFn({ method: "POST" }).middleware([csrfGuard])
  .inputValidator((input: unknown) =>
    z.object({ id: z.string().uuid(), status: z.enum(["reviewed", "dismissed", "open"]) }).parse(input),
  )
  .handler(async ({ data }) => {
    const admin = await requireAdminRole("support");
    if (!admin) return { ok: false as const, error: "UNAUTHORIZED" };
    if (isForbiddenAdmin(admin)) return roleDenied(admin.requiredRole);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: before } = await supabaseAdmin.from("security_events").select("*").eq("id", data.id).maybeSingle();
    if (!before) return { ok: false as const, error: "NOT_FOUND" };
    const reviewed = data.status === "open" ? { reviewed_by: null, reviewed_at: null } : { reviewed_by: admin.adminId, reviewed_at: new Date().toISOString() };
    const { data: row, error } = await supabaseAdmin
      .from("security_events")
      .update({ status: data.status, ...reviewed })
      .eq("id", data.id)
      .select("*")
      .single();
    if (error) return { ok: false as const, error: "UPDATE_FAILED" };
    await audit("security_event.review", {
      adminId: admin.adminId,
      email: admin.email,
      targetType: "security_event",
      targetId: data.id,
      before,
      after: row,
    });
    return { ok: true as const, row };
  });

export const adminRealtimeOverview = createServerFn({ method: "GET" }).handler(async () => {
  const admin = await requireAdminSession();
  if (!admin) return { ok: false as const, error: "UNAUTHORIZED" };
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const fiveMinutesAgo = new Date(Date.now() - 5 * 60_000).toISOString();
  const fifteenMinutesAgo = new Date(Date.now() - 15 * 60_000).toISOString();
  const hourAgo = new Date(Date.now() - 60 * 60_000).toISOString();
  const [dashActive, chatsActive, chatsRecent, messagesRecent, uploadsRecent, securityOpen, bucket] = await Promise.all([
    supabaseAdmin.from("dashboards").select("*", { count: "exact", head: true }).eq("status", "active"),
    supabaseAdmin.from("conversations").select("*", { count: "exact", head: true }).eq("status", "active"),
    supabaseAdmin.from("conversations").select("*", { count: "exact", head: true }).eq("status", "active").gte("last_activity", fifteenMinutesAgo),
    supabaseAdmin.from("messages").select("*", { count: "exact", head: true }).gte("created_at", fiveMinutesAgo),
    supabaseAdmin.from("messages").select("*", { count: "exact", head: true }).gte("created_at", hourAgo).not("attachment_path", "is", null),
    supabaseAdmin.from("security_events").select("*", { count: "exact", head: true }).eq("status", "open"),
    supabaseAdmin.storage.getBucket(STORAGE_BUCKET),
  ]);
  const checks = [
    { key: "database", label: "Database change feed source", ok: !dashActive.error && !chatsActive.error && !messagesRecent.error, detail: "Core realtime tables are queryable" },
    { key: "active_chats", label: "Active chat presence", ok: (chatsActive.count ?? 0) >= 0, detail: `${chatsRecent.count ?? 0} chat(s) active in the last 15 minutes` },
    { key: "private_storage", label: "Private attachment bucket", ok: bucket.data?.public === false, detail: bucket.data ? (bucket.data.public ? "Bucket is public" : "Bucket is private") : "Bucket not found" },
    { key: "security_queue", label: "Security event queue", ok: (securityOpen.count ?? 0) === 0, detail: `${securityOpen.count ?? 0} open event(s)` },
  ];
  return {
    ok: true as const,
    generatedAt: new Date().toISOString(),
    status: checks.every((c) => c.ok) ? "healthy" : "review",
    checks,
    metrics: {
      activeDashboards: dashActive.count ?? 0,
      activeConversations: chatsActive.count ?? 0,
      activeRecently: chatsRecent.count ?? 0,
      messagesLast5Min: messagesRecent.count ?? 0,
      uploadsLastHour: uploadsRecent.count ?? 0,
      openSecurityEvents: securityOpen.count ?? 0,
    },
  };
});

export const adminProfile = createServerFn({ method: "GET" }).handler(async () => {
  const admin = await requireAdminSession();
  if (!admin) return { ok: false as const, error: "UNAUTHORIZED" };
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data, error } = await supabaseAdmin
    .from("admin_users")
    .select("id, email, role, failed_attempts, locked_until, last_login_at, last_login_ip, created_at, updated_at")
    .eq("id", admin.adminId)
    .maybeSingle();
  if (error) return { ok: false as const, error: "QUERY_FAILED" };
  if (!data) return { ok: false as const, error: "NOT_FOUND" };
  return { ok: true as const, profile: data };
});

export const adminChangePin = createServerFn({ method: "POST" }).middleware([csrfGuard])
  .inputValidator((input: unknown) =>
    z.object({ currentPin: z.string().regex(PIN_RE), newPin: z.string().regex(PIN_RE) }).parse(input),
  )
  .handler(async ({ data }) => {
    const admin = await requireAdminSession();
    if (!admin) return { ok: false as const, error: "UNAUTHORIZED" };
    if (data.currentPin === data.newPin) return { ok: false as const, error: "PIN_UNCHANGED" };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { verifyAdminPin, hashAdminPin } = await import("./admin.server");
    const { data: row } = await supabaseAdmin
      .from("admin_users")
      .select("id, email, pin_hash, pin_salt, pin_algo")
      .eq("id", admin.adminId)
      .maybeSingle();
    if (!row) return { ok: false as const, error: "NOT_FOUND" };
    const valid = await verifyAdminPin(data.currentPin, row.pin_hash, row.pin_salt);
    if (!valid) return { ok: false as const, error: "INVALID_CURRENT_PIN" };
    const next = await hashAdminPin(data.newPin);
    const { error } = await supabaseAdmin
      .from("admin_users")
      .update({ pin_hash: next.hash, pin_salt: next.salt, pin_algo: next.algo, updated_at: new Date().toISOString() })
      .eq("id", admin.adminId);
    if (error) return { ok: false as const, error: "UPDATE_FAILED" };
    await audit("admin.pin_change", {
      adminId: admin.adminId,
      email: admin.email,
      targetType: "admin_user",
      targetId: admin.adminId,
      metadata: { algo: next.algo },
    });
    return { ok: true as const };
  });
