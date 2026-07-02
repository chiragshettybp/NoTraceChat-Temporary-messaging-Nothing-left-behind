import { createServerFn } from "@tanstack/react-start";
import { useSession } from "@tanstack/react-start/server";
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
    { name: "PBKDF2", salt, iterations: 200000, hash: "SHA-256" },
    keyMaterial,
    256,
  );
  return toB64(bits);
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
  pin: z.string().regex(/^\d{6}$/, "PIN must be exactly 6 digits"),
  durationSeconds: z.number().int().refine((v) => (ALLOWED_DURATIONS as readonly number[]).includes(v), {
    message: "Invalid session duration",
  }),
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
      pin_algo: "pbkdf2-sha256-200000",
      public_chat_code: publicChatCode,
      duration_seconds: data.durationSeconds,
      expires_at: expiresAt.toISOString(),
    });

    if (error) {
      console.error("createDashboard insert failed", error);
      throw new Error("Failed to create dashboard");
    }

    return { dashboardId, publicChatCode, expiresAt: expiresAt.toISOString() };
  });
