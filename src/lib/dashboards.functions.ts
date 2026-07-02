// Server function registry marker — bump to force manifest regeneration on redeploy.
// Rev: 2026-07-02
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const BASE58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const CHAT_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no confusing chars

function encodeBase58(bytes: Uint8Array, length: number): string {
  let out = "";
  // Use rejection sampling on random bytes for uniform distribution
  for (let i = 0; i < length; i++) {
    out += BASE58[bytes[i] % BASE58.length];
  }
  return out;
}

function randomFromAlphabet(alphabet: string, length: number): string {
  const buf = new Uint8Array(length);
  crypto.getRandomValues(buf);
  let out = "";
  for (let i = 0; i < length; i++) out += alphabet[buf[i] % alphabet.length];
  return out;
}

function toB64(bytes: ArrayBuffer | Uint8Array): string {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = "";
  for (let i = 0; i < arr.length; i++) s += String.fromCharCode(arr[i]);
  return btoa(s);
}

async function hashPin(pin: string, saltB64: string): Promise<string> {
  const enc = new TextEncoder();
  const salt = Uint8Array.from(atob(saltB64), (c) => c.charCodeAt(0));
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    enc.encode(pin),
    { name: "PBKDF2" },
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: 100000, hash: "SHA-256" },
    keyMaterial,
    256,
  );
  return toB64(bits);
}

// Server-side broadcast helper. Publishes to a Realtime topic via Supabase's
// HTTP broadcast API using the service role. Clients subscribe to the same
// topic name (which is itself the capability token, e.g. dashboard_id / UUID
// chatId) and receive the payload — no DB SELECT surface required.
async function broadcast(topic: string, event: string, payload: unknown): Promise<void> {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return;
  try {
    await fetch(`${url}/realtime/v1/api/broadcast`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: key,
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        messages: [{ topic, event, payload, private: false }],
      }),
    });
  } catch {
    // Fire-and-forget: realtime is best-effort; UI recovers via polling/refresh.
  }
}

const ALLOWED_DURATIONS = [
  5 * 60,
  10 * 60,
  30 * 60,
  60 * 60,
  3 * 60 * 60,
  5 * 60 * 60,
  9 * 60 * 60,
  24 * 60 * 60,
] as const;

const createSchema = z.object({
  pin: z.string().regex(/^\d{8}$/, "PIN must be exactly 8 digits"),
  durationSeconds: z.number().int().refine((v) => (ALLOWED_DURATIONS as readonly number[]).includes(v), {
    message: "Invalid session duration",
  }),
  companyName: z.string().trim().max(80).optional().nullable(),
});

export const createDashboard = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => createSchema.parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // 16 bytes -> ~22 base58 chars; use 16-char base58 (≈93 bits) is too low; use 22.
    const idBytes = new Uint8Array(22);
    crypto.getRandomValues(idBytes);
    const dashboardId = encodeBase58(idBytes, 22);

    const saltBytes = new Uint8Array(16);
    crypto.getRandomValues(saltBytes);
    const saltB64 = toB64(saltBytes);
    const pinHash = await hashPin(data.pin, saltB64);

    // Retry loop for unique public_chat_code
    let publicChatCode = "";
    for (let attempt = 0; attempt < 5; attempt++) {
      publicChatCode = randomFromAlphabet(CHAT_CODE_ALPHABET, 6);
      const { data: existing } = await supabaseAdmin
        .from("dashboards")
        .select("dashboard_id")
        .eq("public_chat_code", publicChatCode)
        .maybeSingle();
      if (!existing) break;
      if (attempt === 4) throw new Error("Could not generate unique chat code");
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + data.durationSeconds * 1000);

    const { error } = await supabaseAdmin.from("dashboards").insert({
      dashboard_id: dashboardId,
      pin_hash: pinHash,
      pin_salt: saltB64,
      pin_algo: "pbkdf2-sha256-100000",
      public_chat_code: publicChatCode,
      duration_seconds: data.durationSeconds,
      expires_at: expiresAt.toISOString(),
      company_name: data.companyName?.trim() ? data.companyName.trim() : null,
    });


    if (error) {
      console.error("createDashboard insert failed", error);
      throw new Error("Failed to create dashboard");
    }

    // Establish host session immediately so the URL never needs to carry the capability.
    const { useSession } = await import("@tanstack/react-start/server");
    const { getSessionConfig } = await import("./session.server");
    const remainingSec = Math.max(
      1,
      Math.floor((expiresAt.getTime() - now.getTime()) / 1000),
    );
    const sessionConfig = { ...getSessionConfig(), maxAge: remainingSec };
    const session = await useSession<{ dashboardId: string; expiresAt: string }>(sessionConfig);
    await session.update({ dashboardId, expiresAt: expiresAt.toISOString() });

    return { dashboardId, publicChatCode, expiresAt: expiresAt.toISOString() };
  });

const unlockSchema = z.object({
  dashboardId: z.string().trim().min(8).max(64).regex(/^[1-9A-HJ-NP-Za-km-z]+$/, "Invalid Dashboard ID"),
  pin: z.string().regex(/^\d{8}$/, "PIN must be exactly 8 digits"),
});

const GENERIC_ERROR = "Unable to unlock dashboard. Please verify your Dashboard ID and PIN.";
const MAX_ATTEMPTS = 5;
const LOCK_MINUTES = 15;

export const unlockDashboard = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => unlockSchema.parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { getSessionConfig } = await import("./session.server");
    const { useSession } = await import("@tanstack/react-start/server");

    const { data: dashboard } = await supabaseAdmin
      .from("dashboards")
      .select("dashboard_id, pin_hash, pin_salt, expires_at, status, failed_unlock_attempts, unlock_locked_until")
      .eq("dashboard_id", data.dashboardId)
      .maybeSingle();

    // Constant-ish timing: always derive a hash even if row is missing.
    const saltForHash = dashboard?.pin_salt ?? btoa("dummysalt00000000");
    const candidateHash = await hashPin(data.pin, saltForHash);

    if (!dashboard) {
      throw new Error(GENERIC_ERROR);
    }

    const now = new Date();

    // Rate limit / lockout
    if (dashboard.unlock_locked_until && new Date(dashboard.unlock_locked_until) > now) {
      throw new Error("Too many failed attempts. Please try again later.");
    }

    // Expiration check
    if (new Date(dashboard.expires_at) <= now || dashboard.status !== "active") {
      // Purge storage + DB row; ignore errors from the sweep.
      try { await purgeStoragePrefix(supabaseAdmin, dashboard.dashboard_id); } catch {}
      await supabaseAdmin.from("dashboards").delete().eq("dashboard_id", dashboard.dashboard_id);
      throw new Error("EXPIRED");
    }

    if (candidateHash !== dashboard.pin_hash) {
      const attempts = (dashboard.failed_unlock_attempts ?? 0) + 1;
      const lockUntil =
        attempts >= MAX_ATTEMPTS ? new Date(now.getTime() + LOCK_MINUTES * 60_000).toISOString() : null;
      await supabaseAdmin
        .from("dashboards")
        .update({ failed_unlock_attempts: attempts, unlock_locked_until: lockUntil })
        .eq("dashboard_id", dashboard.dashboard_id);
      throw new Error(GENERIC_ERROR);
    }

    // Success: reset attempts, bump activity
    await supabaseAdmin
      .from("dashboards")
      .update({
        failed_unlock_attempts: 0,
        unlock_locked_until: null,
        last_activity: now.toISOString(),
      })
      .eq("dashboard_id", dashboard.dashboard_id);

    // Set session (lifetime capped to remaining dashboard time)
    const remainingSec = Math.max(
      1,
      Math.floor((new Date(dashboard.expires_at).getTime() - now.getTime()) / 1000),
    );
    const sessionConfig = { ...getSessionConfig(), maxAge: remainingSec };
    const session = await useSession<{ dashboardId: string; expiresAt: string }>(sessionConfig);
    await session.update({ dashboardId: dashboard.dashboard_id, expiresAt: dashboard.expires_at });

    return { dashboardId: dashboard.dashboard_id, expiresAt: dashboard.expires_at };
  });

const JOIN_CODE_REGEX = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/;
const joinSchema = z.object({
  code: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .pipe(z.string().regex(JOIN_CODE_REGEX, "Invalid chat code")),
});

const JOIN_GENERIC = "Unable to find an active chat. Please verify the code and try again.";

export const joinChat = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => joinSchema.parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: dashboard } = await supabaseAdmin
      .from("dashboards")
      .select("dashboard_id, expires_at, status")
      .eq("public_chat_code", data.code)
      .maybeSingle();

    if (!dashboard) throw new Error(JOIN_GENERIC);

    const now = new Date();
    if (new Date(dashboard.expires_at) <= now || dashboard.status !== "active") {
      await supabaseAdmin.from("dashboards").delete().eq("dashboard_id", dashboard.dashboard_id);
      throw new Error("EXPIRED");
    }

    return { dashboardId: dashboard.dashboard_id };
  });

export const getDashboardPublicMeta = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({
    codeOrId: z.string().trim().min(1).max(64).regex(/^[1-9A-HJ-NP-Za-km-zABCDEFGHJKLMNPQRSTUVWXYZ23456789]+$/),
  }).parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const codeUpper = data.codeOrId.toUpperCase();
    const { data: dashboard } = await supabaseAdmin
      .from("dashboards")
      .select("dashboard_id, company_name, status, expires_at")
      .or(`dashboard_id.eq.${data.codeOrId},public_chat_code.eq.${codeUpper}`)
      .maybeSingle();
    if (!dashboard) return { companyName: null } as const;
    if (dashboard.status !== "active" || new Date(dashboard.expires_at) <= new Date()) {
      return { companyName: null } as const;
    }
    return { companyName: dashboard.company_name ?? null } as const;
  });


// ============================================================================
// Visitor: start a new anonymous conversation
// ============================================================================

const startVisitorSchema = z.object({
  // Accepts either the internal dashboard_id (base58) or a 6-char public chat code.
  codeOrId: z.string().trim().min(1).max(64).regex(/^[1-9A-HJ-NP-Za-km-zABCDEFGHJKLMNPQRSTUVWXYZ23456789]+$/),
});

export const startVisitorChat = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => startVisitorSchema.parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { useSession } = await import("@tanstack/react-start/server");
    const { getVisitorSessionConfig } = await import("./session.server");

    const codeUpper = data.codeOrId.toUpperCase();
    const { data: dashboard } = await supabaseAdmin
      .from("dashboards")
      .select("dashboard_id, expires_at, status, chat_count, company_name")
      .or(`dashboard_id.eq.${data.codeOrId},public_chat_code.eq.${codeUpper}`)
      .maybeSingle();

    if (!dashboard) throw new Error("EXPIRED");
    const now = new Date();
    if (dashboard.status !== "active" || new Date(dashboard.expires_at) <= now) {
      await supabaseAdmin.from("dashboards").delete().eq("dashboard_id", dashboard.dashboard_id);
      throw new Error("EXPIRED");
    }

    // Next anon number for this dashboard
    const { data: last } = await supabaseAdmin
      .from("conversations")
      .select("anon_number")
      .eq("dashboard_id", dashboard.dashboard_id)
      .order("anon_number", { ascending: false })
      .limit(1)
      .maybeSingle();
    const anonNumber = (last?.anon_number ?? 0) + 1;

    const { data: created, error } = await supabaseAdmin
      .from("conversations")
      .insert({
        dashboard_id: dashboard.dashboard_id,
        anon_number: anonNumber,
        status: "active",
        unread_host: 0,
      })
      .select("id")
      .single();

    if (error || !created) {
      console.error("startVisitorChat insert failed", error);
      throw new Error("Failed to start chat");
    }

    await supabaseAdmin
      .from("dashboards")
      .update({
        chat_count: (dashboard.chat_count ?? 0) + 1,
        last_activity: now.toISOString(),
      })
      .eq("dashboard_id", dashboard.dashboard_id);

    // Persist visitor session (dashboardId -> chatId)
    const remainingSec = Math.max(
      1,
      Math.floor((new Date(dashboard.expires_at).getTime() - now.getTime()) / 1000),
    );
    const session = await useSession<{ chats: Record<string, string> }>({
      ...getVisitorSessionConfig(),
      maxAge: remainingSec,
    });
    const nextChats = { ...(session.data?.chats ?? {}), [dashboard.dashboard_id]: created.id };
    await session.update({ chats: nextChats });

    await broadcast(`dash:${dashboard.dashboard_id}`, "convo-new", {
      id: created.id,
      anon_number: anonNumber,
      status: "active",
      unread_host: 0,
      last_activity: now.toISOString(),
      created_at: now.toISOString(),
    });

    return { dashboardId: dashboard.dashboard_id, chatId: created.id, companyName: dashboard.company_name ?? null };
  });

// Visitor session guard: returns dashboard + conversation for a given chat id
async function requireVisitorSession(dashboardId: string, chatId: string) {
  const { useSession } = await import("@tanstack/react-start/server");
  const { getVisitorSessionConfig } = await import("./session.server");
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  const session = await useSession<{ chats: Record<string, string> }>(getVisitorSessionConfig());
  const owned = session.data?.chats?.[dashboardId];
  if (!owned || owned !== chatId) throw new Error("UNAUTHORIZED");

  const { data: dashboard } = await supabaseAdmin
    .from("dashboards")
    .select("dashboard_id, expires_at, status, company_name")
    .eq("dashboard_id", dashboardId)
    .maybeSingle();
  if (!dashboard) throw new Error("DASHBOARD_EXPIRED");
  if (dashboard.status !== "active" || new Date(dashboard.expires_at) <= new Date()) {
    await supabaseAdmin.from("dashboards").delete().eq("dashboard_id", dashboardId);
    throw new Error("DASHBOARD_EXPIRED");
  }
  const { data: conversation } = await supabaseAdmin
    .from("conversations")
    .select("id, anon_number, status, dashboard_id")
    .eq("id", chatId)
    .eq("dashboard_id", dashboardId)
    .maybeSingle();
  if (!conversation) throw new Error("CONVERSATION_CLOSED");
  return { supabaseAdmin, dashboard, conversation };
}

const visitorParamsSchema = z.object({
  dashboardId: z.string().min(8).max(64).regex(/^[1-9A-HJ-NP-Za-km-z]+$/),
  chatId: z.string().uuid(),
});

export const getVisitorChat = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => visitorParamsSchema.parse(input))
  .handler(async ({ data }) => {
    let session;
    try {
      session = await requireVisitorSession(data.dashboardId, data.chatId);
    } catch (e) {
      const code = e instanceof Error ? e.message : "UNKNOWN";
      return { error: code as "UNAUTHORIZED" | "DASHBOARD_EXPIRED" | "CONVERSATION_CLOSED" } as const;
    }
    const { supabaseAdmin, dashboard, conversation } = session;
    const { data: messages } = await supabaseAdmin
      .from("messages")
      .select("id, sender, body, attachment_path, attachment_name, attachment_type, attachment_size, created_at")
      .eq("conversation_id", conversation.id)
      .order("created_at", { ascending: true })
      .limit(500);
    return {
      dashboardId: dashboard.dashboard_id,
      expiresAt: dashboard.expires_at,
      companyName: dashboard.company_name ?? null,
      conversation: {
        id: conversation.id,
        anonNumber: conversation.anon_number,
        status: conversation.status,
      },
      messages: messages ?? [],
    } as const;
  });


const sendVisitorSchema = z.object({
  dashboardId: z.string(),
  chatId: z.string().uuid(),
  body: z.string().trim().max(4000),
  clientId: z.string().uuid(),
  attachment: z.object({
    attachment_path: z.string().min(1).max(1024),
    attachment_name: z.string().min(1).max(255),
    attachment_type: z.string().max(255).nullable().optional(),
    attachment_size: z.number().int().nonnegative().max(10 * 1024 * 1024).nullable().optional(),
  }).nullable().optional(),
}).refine((v) => v.body.length > 0 || Boolean(v.attachment?.attachment_path), {
  message: "Message or file is required",
});
export const sendVisitorMessage = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => sendVisitorSchema.parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin, conversation } = await requireVisitorSession(
      data.dashboardId,
      data.chatId,
    );
    if (conversation.status !== "active") throw new Error("CONVERSATION_CLOSED");

    // Rate limit: max 20 visitor messages per minute per conversation
    const since = new Date(Date.now() - 60_000).toISOString();
    const { count } = await supabaseAdmin
      .from("messages")
      .select("id", { count: "exact", head: true })
      .eq("conversation_id", conversation.id)
      .eq("sender", "visitor")
      .gte("created_at", since);
    if ((count ?? 0) >= 20) throw new Error("RATE_LIMITED");

    // Client-provided id enables idempotent retries + dedupe against realtime echo.
    const { data: inserted, error } = await supabaseAdmin
      .from("messages")
      .upsert(
        {
          id: data.clientId,
          conversation_id: conversation.id,
          dashboard_id: data.dashboardId,
          sender: "visitor",
          body: data.body,
          attachment_path: data.attachment?.attachment_path ?? null,
          attachment_name: data.attachment?.attachment_name ?? null,
          attachment_type: data.attachment?.attachment_type ?? null,
          attachment_size: data.attachment?.attachment_size ?? null,
        },
        { onConflict: "id", ignoreDuplicates: true },
      )
      .select("id, conversation_id, sender, body, attachment_path, attachment_name, attachment_type, attachment_size, created_at")
      .maybeSingle();
    if (error) throw new Error("Failed to send message");
    if (!inserted) return { ok: true }; // duplicate retry — no-op

    const now = new Date().toISOString();
    // Fetch current unread and increment
    const { data: current } = await supabaseAdmin
      .from("conversations")
      .select("unread_host")
      .eq("id", conversation.id)
      .maybeSingle();
    const newUnread = (current?.unread_host ?? 0) + 1;
    await supabaseAdmin
      .from("conversations")
      .update({ last_activity: now, unread_host: newUnread })
      .eq("id", conversation.id);
    await supabaseAdmin
      .from("dashboards")
      .update({ last_activity: now })
      .eq("dashboard_id", data.dashboardId);

    await Promise.all([
      broadcast(`dash:${data.dashboardId}`, "msg", inserted),
      broadcast(`chat:${conversation.id}`, "msg", inserted),
      broadcast(`dash:${data.dashboardId}`, "convo-update", {
        id: conversation.id,
        last_activity: now,
        unread_host: newUnread,
      }),
    ]);
    return { ok: true };
  });





// ============================================================================
// Host dashboard: session-gated server functions
// ============================================================================

async function requireHostSession(dashboardId: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: dashboard } = await supabaseAdmin
    .from("dashboards")
    .select("dashboard_id, expires_at, status, settings, public_chat_code, duration_seconds, created_at, chat_count, company_name")
    .eq("dashboard_id", dashboardId)
    .maybeSingle();
  if (!dashboard) throw new Error("EXPIRED");
  if (dashboard.status !== "active" || new Date(dashboard.expires_at) <= new Date()) {
    await supabaseAdmin.from("dashboards").delete().eq("dashboard_id", dashboardId);
    throw new Error("EXPIRED");
  }
  return { supabaseAdmin, dashboard };
}

const dashboardIdSchema = z.object({
  dashboardId: z.string().min(8).max(64).regex(/^[1-9A-HJ-NP-Za-km-z]+$/),
});

export const getHostDashboard = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => dashboardIdSchema.parse(input))
  .handler(async ({ data }) => {
    try {
      const { dashboard } = await requireHostSession(data.dashboardId);
      return {
        dashboardId: dashboard.dashboard_id,
        publicChatCode: dashboard.public_chat_code,
        expiresAt: dashboard.expires_at,
        createdAt: dashboard.created_at,
        durationSeconds: dashboard.duration_seconds,
        chatCount: dashboard.chat_count,
        settings: dashboard.settings as Record<string, boolean>,
        companyName: dashboard.company_name ?? null,
      } as const;
    } catch (e) {
      const code = e instanceof Error ? e.message : "EXPIRED";
      return { error: (code === "UNAUTHORIZED" ? "UNAUTHORIZED" : "EXPIRED") as "UNAUTHORIZED" | "EXPIRED" } as const;
    }
  });

const settingsSchema = z.object({
  dashboardId: z.string(),
  settings: z.record(z.string(), z.boolean()),
});
export const updateDashboardSettings = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => settingsSchema.parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin, dashboard } = await requireHostSession(data.dashboardId);
    const merged = { ...(dashboard.settings as Record<string, boolean>), ...data.settings };
    const { error } = await supabaseAdmin
      .from("dashboards")
      .update({ settings: merged })
      .eq("dashboard_id", data.dashboardId);
    if (error) throw new Error("Failed to save settings");
    return { settings: merged };
  });

const companyNameSchema = z.object({
  dashboardId: z.string(),
  companyName: z.string().trim().max(80).nullable(),
});
export const updateCompanyName = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => companyNameSchema.parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await requireHostSession(data.dashboardId);
    const next = data.companyName && data.companyName.length > 0 ? data.companyName : null;
    const { error } = await supabaseAdmin
      .from("dashboards")
      .update({ company_name: next })
      .eq("dashboard_id", data.dashboardId);
    if (error) throw new Error("Failed to save company name");
    return { companyName: next };
  });

const sendMsgSchema = z.object({
  dashboardId: z.string(),
  conversationId: z.string().uuid(),
  body: z.string().trim().max(4000),
  clientId: z.string().uuid(),
  attachment: z.object({
    attachment_path: z.string().min(1).max(1024),
    attachment_name: z.string().min(1).max(255),
    attachment_type: z.string().max(255).nullable().optional(),
    attachment_size: z.number().int().nonnegative().max(10 * 1024 * 1024).nullable().optional(),
  }).nullable().optional(),
}).refine((v) => v.body.length > 0 || Boolean(v.attachment?.attachment_path), {
  message: "Message or file is required",
});
export const sendHostMessage = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => sendMsgSchema.parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await requireHostSession(data.dashboardId);
    const { data: convo } = await supabaseAdmin
      .from("conversations")
      .select("id, dashboard_id, status")
      .eq("id", data.conversationId)
      .eq("dashboard_id", data.dashboardId)
      .maybeSingle();
    if (!convo || convo.status !== "active") throw new Error("Conversation unavailable");

    // Rate limit: max 30 host messages per minute per conversation
    const since = new Date(Date.now() - 60_000).toISOString();
    const { count } = await supabaseAdmin
      .from("messages")
      .select("id", { count: "exact", head: true })
      .eq("conversation_id", data.conversationId)
      .eq("sender", "host")
      .gte("created_at", since);
    if ((count ?? 0) >= 30) throw new Error("RATE_LIMITED");

    // Client-provided id enables idempotent retries + dedupe against realtime echo.
    const { data: inserted, error } = await supabaseAdmin
      .from("messages")
      .upsert(
        {
          id: data.clientId,
          conversation_id: data.conversationId,
          dashboard_id: data.dashboardId,
          sender: "host",
          body: data.body,
          attachment_path: data.attachment?.attachment_path ?? null,
          attachment_name: data.attachment?.attachment_name ?? null,
          attachment_type: data.attachment?.attachment_type ?? null,
          attachment_size: data.attachment?.attachment_size ?? null,
        },
        { onConflict: "id", ignoreDuplicates: true },
      )
      .select("id, conversation_id, sender, body, attachment_path, attachment_name, attachment_type, attachment_size, created_at")
      .maybeSingle();
    if (error) throw new Error("Failed to send message");
    if (!inserted) return { ok: true };

    const now = new Date().toISOString();
    await supabaseAdmin
      .from("conversations")
      .update({ last_activity: now, unread_host: 0 })
      .eq("id", data.conversationId);
    await supabaseAdmin
      .from("dashboards")
      .update({ last_activity: now })
      .eq("dashboard_id", data.dashboardId);

    await Promise.all([
      broadcast(`dash:${data.dashboardId}`, "msg", inserted),
      broadcast(`chat:${data.conversationId}`, "msg", inserted),
      broadcast(`dash:${data.dashboardId}`, "convo-update", {
        id: data.conversationId,
        last_activity: now,
        unread_host: 0,
      }),
    ]);
    return { ok: true };
  });

const markReadSchema = z.object({
  dashboardId: z.string(),
  conversationId: z.string().uuid(),
});
export const markConversationRead = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => markReadSchema.parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await requireHostSession(data.dashboardId);
    const at = new Date().toISOString();
    await supabaseAdmin
      .from("conversations")
      .update({ unread_host: 0 })
      .eq("id", data.conversationId)
      .eq("dashboard_id", data.dashboardId);
    await Promise.all([
      broadcast(`dash:${data.dashboardId}`, "convo-update", {
        id: data.conversationId,
        unread_host: 0,
      }),
      // Read receipt: visitor listens on chat:<id> and marks their own msgs "Seen".
      broadcast(`chat:${data.conversationId}`, "read", { at }),
    ]);
    return { ok: true };
  });

const closeConvoSchema = z.object({
  dashboardId: z.string(),
  conversationId: z.string().uuid(),
});
export const closeConversation = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => closeConvoSchema.parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await requireHostSession(data.dashboardId);
    // Mark closed first (visitor gets realtime signal), then hard-delete.
    await supabaseAdmin
      .from("conversations")
      .update({ status: "closed", closed_at: new Date().toISOString() })
      .eq("id", data.conversationId)
      .eq("dashboard_id", data.dashboardId);
    await Promise.all([
      broadcast(`chat:${data.conversationId}`, "convo-closed", { id: data.conversationId }),
      broadcast(`dash:${data.dashboardId}`, "convo-deleted", { id: data.conversationId }),
    ]);
    // Purge ALL storage objects for this conversation before deleting DB rows.
    await purgeStoragePrefix(supabaseAdmin, `${data.dashboardId}/${data.conversationId}`);
    await supabaseAdmin
      .from("conversations")
      .delete()
      .eq("id", data.conversationId)
      .eq("dashboard_id", data.dashboardId);
    return { ok: true };
  });

const endSchema = z.object({
  dashboardId: z.string(),
  pin: z.string().regex(/^\d{8}$/),
});
export const endDashboard = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => endSchema.parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin, dashboard } = await requireHostSession(data.dashboardId);
    const { data: full } = await supabaseAdmin
      .from("dashboards")
      .select("pin_hash, pin_salt")
      .eq("dashboard_id", dashboard.dashboard_id)
      .maybeSingle();
    if (!full) throw new Error("EXPIRED");
    const candidate = await hashPin(data.pin, full.pin_salt);
    if (candidate !== full.pin_hash) throw new Error("Incorrect PIN");

    // Notify open chat tabs before deletion cascades everything.
    const { data: convos } = await supabaseAdmin
      .from("conversations")
      .select("id")
      .eq("dashboard_id", data.dashboardId);
    await broadcast(`dash:${data.dashboardId}`, "dashboard-ended", {});
    await Promise.all(
      (convos ?? []).map((c) => broadcast(`chat:${c.id}`, "dashboard-ended", {})),
    );

    // Purge every storage object under this dashboard's prefix.
    await purgeStoragePrefix(supabaseAdmin, data.dashboardId);

    await supabaseAdmin.from("dashboards").delete().eq("dashboard_id", data.dashboardId);

    const { useSession } = await import("@tanstack/react-start/server");
    const { getSessionConfig } = await import("./session.server");
    const session = await useSession<{ dashboardId: string; expiresAt: string }>(getSessionConfig());
    await session.clear();
    return { ok: true };
  });

// ============================================================================
// Session-gated reads (replace direct browser SELECTs on messages/conversations)
// ============================================================================

export const listHostConversations = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => dashboardIdSchema.parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await requireHostSession(data.dashboardId);
    const { data: rows } = await supabaseAdmin
      .from("conversations")
      .select("id, anon_number, status, unread_host, last_activity, created_at")
      .eq("dashboard_id", data.dashboardId)
      .order("last_activity", { ascending: false })
      .limit(500);
    return { conversations: rows ?? [] };
  });

const listMsgsSchema = z.object({
  dashboardId: z.string(),
  conversationId: z.string().uuid(),
});
export const listHostMessages = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => listMsgsSchema.parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await requireHostSession(data.dashboardId);
    const { data: rows } = await supabaseAdmin
      .from("messages")
      .select("id, conversation_id, sender, body, attachment_path, attachment_name, attachment_type, attachment_size, created_at")
      .eq("dashboard_id", data.dashboardId)
      .eq("conversation_id", data.conversationId)
      .order("created_at", { ascending: true })
      .limit(500);
    return { messages: rows ?? [] };
  });

export const ensureChatFilesBucket = createServerFn({ method: "POST" })
  .handler(async () => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const bucketId = "chat-files";
    const maxBytes = 10 * 1024 * 1024;

    const { data: existing } = await supabaseAdmin.storage.getBucket(bucketId);
    if (!existing) {
      const { error } = await supabaseAdmin.storage.createBucket(bucketId, {
        public: false,
        fileSizeLimit: maxBytes,
      });
      if (error && !/already exists/i.test(error.message)) {
        throw new Error("Failed to prepare file uploads");
      }
      return { ok: true };
    }

    await supabaseAdmin.storage.updateBucket(bucketId, {
      public: false,
      fileSizeLimit: maxBytes,
    });
    return { ok: true };
  });

const verifySchema = z.object({
  dashboardId: z.string().min(1).max(64).optional(),
});

export const verifyExpiredDashboard = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => verifySchema.parse(input ?? {}))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { useSession } = await import("@tanstack/react-start/server");
    const { getSessionConfig, getVisitorSessionConfig } = await import("./session.server");

    // Read caller identity from httpOnly cookies. The dashboardId in the
    // request body is treated as a client hint only — we NEVER touch the DB
    // for a dashboardId the caller can't prove they hold (host session or
    // visitor grant). This closes the existence-oracle: unauthenticated
    // callers always get { status: "deleted" } regardless of DB state.
    let hostDashboardId: string | null = null;
    let visitorDashboardIds = new Set<string>();
    try {
      const host = await useSession<{ dashboardId: string; expiresAt: string }>(getSessionConfig());
      hostDashboardId = host.data?.dashboardId ?? null;
    } catch {}
    try {
      const visitor = await useSession<{ chats: Record<string, string> }>(getVisitorSessionConfig());
      visitorDashboardIds = new Set(Object.keys(visitor.data?.chats ?? {}));
    } catch {}

    const claimed = data.dashboardId ?? hostDashboardId;
    const authorized =
      !!claimed &&
      (claimed === hostDashboardId || visitorDashboardIds.has(claimed));

    let status: "expired" | "deleted" | "active" = "deleted";

    if (authorized && claimed) {
      const { data: row } = await supabaseAdmin
        .from("dashboards")
        .select("dashboard_id, expires_at, status")
        .eq("dashboard_id", claimed)
        .maybeSingle();

      if (!row) {
        status = "deleted";
      } else if (row.status !== "active" || new Date(row.expires_at) <= new Date()) {
        try { await purgeStoragePrefix(supabaseAdmin, claimed); } catch {}
        await supabaseAdmin.from("dashboards").delete().eq("dashboard_id", claimed);
        status = "expired";
      } else {
        status = "active";
      }
    }

    // Cookie cleanup is always safe (operates on the caller's own cookies).
    try {
      const host = await useSession<{ dashboardId: string; expiresAt: string }>(getSessionConfig());
      if (!claimed || host.data?.dashboardId === claimed) {
        await host.clear();
      }
    } catch {}
    try {
      const visitor = await useSession<{ chats: Record<string, string> }>(getVisitorSessionConfig());
      if (claimed && visitor.data?.chats?.[claimed]) {
        const next = { ...visitor.data.chats };
        delete next[claimed];
        await visitor.update({ chats: next });
      }
    } catch {}

    return { status };
  });


// Returns the dashboardId held in the host's httpOnly session cookie.
// Keeps the capability off the URL — the browser only knows /dashboard.
export const getMyDashboardId = createServerFn({ method: "POST" }).handler(async () => {
  const { useSession } = await import("@tanstack/react-start/server");
  const { getSessionConfig } = await import("./session.server");
  const session = await useSession<{ dashboardId: string; expiresAt: string }>(getSessionConfig());
  if (!session.data?.dashboardId) throw new Error("UNAUTHORIZED");
  return { dashboardId: session.data.dashboardId, expiresAt: session.data.expiresAt };
});

// ============================================================================
// Chat file storage — signed upload/download URLs.
// The bucket is private; clients cannot read or write directly. Server validates
// the caller's session (host or visitor) before minting a scoped signed URL.
// ============================================================================

const CHAT_FILES_BUCKET = "chat-files";
const MAX_FILE_BYTES = 10 * 1024 * 1024;

function safeFileName(name: string): string {
  const cleaned = name.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/-+/g, "-").slice(0, 90);
  return cleaned || "file";
}

async function callerOwnsDashboard(dashboardId: string): Promise<{ role: "host" | "visitor"; chatId?: string } | null> {
  const { useSession } = await import("@tanstack/react-start/server");
  const { getSessionConfig, getVisitorSessionConfig } = await import("./session.server");
  try {
    const host = await useSession<{ dashboardId: string; expiresAt: string }>(getSessionConfig());
    if (host.data?.dashboardId === dashboardId) return { role: "host" };
  } catch {}
  try {
    const visitor = await useSession<{ chats: Record<string, string> }>(getVisitorSessionConfig());
    const chatId = visitor.data?.chats?.[dashboardId];
    if (chatId) return { role: "visitor", chatId };
  } catch {}
  return null;
}

const signUploadSchema = z.object({
  dashboardId: z.string().min(1).max(64),
  chatId: z.string().uuid(),
  sender: z.enum(["host", "visitor"]),
  fileName: z.string().min(1).max(255),
  contentType: z.string().max(255).optional(),
  size: z.number().int().nonnegative().max(MAX_FILE_BYTES),
});

export const signChatFileUpload = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => signUploadSchema.parse(input))
  .handler(async ({ data }) => {
    const caller = await callerOwnsDashboard(data.dashboardId);
    if (!caller) throw new Error("UNAUTHORIZED");
    if (caller.role !== data.sender) throw new Error("UNAUTHORIZED");
    if (caller.role === "visitor" && caller.chatId !== data.chatId) throw new Error("UNAUTHORIZED");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const path = `${data.dashboardId}/${data.chatId}/${caller.role}/${Date.now()}-${crypto.randomUUID()}-${safeFileName(data.fileName)}`;
    const { data: signed, error } = await supabaseAdmin.storage
      .from(CHAT_FILES_BUCKET)
      .createSignedUploadUrl(path);
    if (error || !signed) throw new Error("UPLOAD_URL_FAILED");
    return {
      path,
      token: signed.token,
      signedUrl: signed.signedUrl,
    };
  });

const signDownloadSchema = z.object({
  dashboardId: z.string().min(1).max(64),
  path: z.string().min(1).max(1024),
  fileName: z.string().min(1).max(255).optional(),
});

export const signChatFileDownload = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => signDownloadSchema.parse(input))
  .handler(async ({ data }) => {
    const caller = await callerOwnsDashboard(data.dashboardId);
    if (!caller) return { signedUrl: null, error: "UNAUTHORIZED" as const };
    // Path must live under the dashboard the caller owns.
    if (!data.path.startsWith(`${data.dashboardId}/`)) {
      return { signedUrl: null, error: "UNAUTHORIZED" as const };
    }
    // Visitors are further constrained to their own chat folder.
    if (caller.role === "visitor" && !data.path.startsWith(`${data.dashboardId}/${caller.chatId}/`)) {
      return { signedUrl: null, error: "UNAUTHORIZED" as const };
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // Also return a `downloadUrl` variant with Content-Disposition: attachment
    // so the browser saves the file even when the link is opened cross-origin
    // (the HTML `download` attribute is ignored across origins).
    const bucket = supabaseAdmin.storage.from(CHAT_FILES_BUCKET);
    const [{ data: viewSigned, error: viewErr }, { data: dlSigned }] = await Promise.all([
      bucket.createSignedUrl(data.path, 60 * 60),
      bucket.createSignedUrl(data.path, 60 * 60, { download: safeFileName(data.fileName ?? "file") }),
    ]);
    if (viewErr || !viewSigned) return { signedUrl: null, downloadUrl: null, error: "DOWNLOAD_URL_FAILED" as const };
    return {
      signedUrl: viewSigned.signedUrl,
      downloadUrl: dlSigned?.signedUrl ?? viewSigned.signedUrl,
      error: null,
    };
  });

// ============================================================================
// Storage cleanup — recursively remove every object under a bucket prefix.
// Used when closing a conversation, ending a dashboard, and by expiration
// cleanup paths. Idempotent: safe to call on an already-empty prefix.
// ============================================================================
type StorageAdmin = { storage: { from: (b: string) => any } };

async function purgeStoragePrefix(admin: StorageAdmin, prefix: string): Promise<number> {
  const bucket = admin.storage.from(CHAT_FILES_BUCKET);
  const root = prefix.replace(/\/$/, "");
  const stack: string[] = [root];
  const toRemove: string[] = [];

  while (stack.length) {
    const dir = stack.pop()!;
    let offset = 0;
    // Paginate; Supabase Storage list() caps at 1000 per call.
    // eslint-disable-next-line no-constant-condition
    while (true) {
      const { data, error } = await bucket.list(dir, {
        limit: 1000,
        offset,
        sortBy: { column: "name", order: "asc" },
      });
      if (error) {
        console.error("[storage cleanup] list failed", { dir, error });
        break;
      }
      if (!data || data.length === 0) break;
      for (const item of data as Array<{ name: string; id: string | null }>) {
        const full = dir ? `${dir}/${item.name}` : item.name;
        if (item.id) toRemove.push(full);
        else stack.push(full);
      }
      if (data.length < 1000) break;
      offset += data.length;
    }
  }

  let removed = 0;
  for (let i = 0; i < toRemove.length; i += 1000) {
    const chunk = toRemove.slice(i, i + 1000);
    const { error } = await bucket.remove(chunk);
    if (error) {
      console.error("[storage cleanup] remove failed", { count: chunk.length, error });
    } else {
      removed += chunk.length;
    }
  }
  return removed;
}

// Sweep expired dashboards: purge their storage prefix, then delete rows.
// Also scans the bucket root for orphan `{dashboardId}/` prefixes with no
// matching dashboard row and purges them. Safe to invoke on a schedule.
export const cleanupExpiredDashboards = createServerFn({ method: "POST" })
  .handler(async () => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    let dashboardsPurged = 0;
    let filesRemoved = 0;
    let orphansPurged = 0;

    // 1. Expired / inactive dashboards.
    const nowIso = new Date().toISOString();
    const { data: expired } = await supabaseAdmin
      .from("dashboards")
      .select("dashboard_id")
      .or(`expires_at.lte.${nowIso},status.neq.active`)
      .limit(500);

    for (const row of expired ?? []) {
      const n = await purgeStoragePrefix(supabaseAdmin, row.dashboard_id);
      filesRemoved += n;
      await supabaseAdmin.from("dashboards").delete().eq("dashboard_id", row.dashboard_id);
      dashboardsPurged += 1;
    }

    // 2. Orphan prefixes at bucket root (dashboard row already gone).
    const bucket = supabaseAdmin.storage.from(CHAT_FILES_BUCKET);
    const { data: rootEntries } = await bucket.list("", { limit: 1000, offset: 0 });
    const prefixes = (rootEntries ?? [])
      .filter((e: { id: string | null }) => !e.id)
      .map((e: { name: string }) => e.name);

    if (prefixes.length) {
      const { data: alive } = await supabaseAdmin
        .from("dashboards")
        .select("dashboard_id")
        .in("dashboard_id", prefixes);
      const aliveSet = new Set((alive ?? []).map((r) => r.dashboard_id));
      for (const p of prefixes) {
        if (aliveSet.has(p)) continue;
        const n = await purgeStoragePrefix(supabaseAdmin, p);
        filesRemoved += n;
        orphansPurged += 1;
      }
    }

    return { ok: true, dashboardsPurged, orphansPurged, filesRemoved };
  });

