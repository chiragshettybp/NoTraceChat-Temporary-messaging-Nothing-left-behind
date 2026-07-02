import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const BASE58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const CHAT_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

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
  pin: z.string().regex(/^\d{8}$/),
  durationSeconds: z.number().int().refine((value) =>
    (ALLOWED_DURATIONS as readonly number[]).includes(value),
  ),
});

function encodeBase58(bytes: Uint8Array, length: number): string {
  let out = "";
  for (let i = 0; i < length; i++) out += BASE58[bytes[i] % BASE58.length];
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
  const salt = Uint8Array.from(atob(saltB64), (c) => c.charCodeAt(0));
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(pin),
    { name: "PBKDF2" },
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: 600000, hash: "SHA-256" },
    keyMaterial,
    256,
  );
  return toB64(bits);
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store",
    },
  });
}

export const Route = createFileRoute("/api/public/create-dashboard")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        try {
          const parsed = createSchema.safeParse(await request.json().catch(() => null));
          if (!parsed.success) return json({ error: "INVALID_INPUT" }, 400);

          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          const { getSessionConfig } = await import("@/lib/session.server");
          const { useSession } = await import("@tanstack/react-start/server");

          let dashboardId = "";
          let publicChatCode = "";
          const now = new Date();
          const expiresAt = new Date(now.getTime() + parsed.data.durationSeconds * 1000);

          const saltBytes = new Uint8Array(16);
          crypto.getRandomValues(saltBytes);
          const saltB64 = toB64(saltBytes);
          const pinHash = await hashPin(parsed.data.pin, saltB64);

          for (let attempt = 0; attempt < 8; attempt++) {
            const idBytes = new Uint8Array(22);
            crypto.getRandomValues(idBytes);
            dashboardId = encodeBase58(idBytes, 22);
            publicChatCode = randomFromAlphabet(CHAT_CODE_ALPHABET, 6);

            const { error } = await supabaseAdmin.from("dashboards").insert({
              dashboard_id: dashboardId,
              pin_hash: pinHash,
              pin_salt: saltB64,
              pin_algo: "pbkdf2-sha256-600000",
              public_chat_code: publicChatCode,
              duration_seconds: parsed.data.durationSeconds,
              expires_at: expiresAt.toISOString(),
            });

            if (!error) break;
            if (error.code !== "23505" || attempt === 7) {
              console.error("create dashboard insert failed", error);
              return json({ error: "CREATE_FAILED" }, 500);
            }
          }

          const sessionConfig = {
            ...getSessionConfig(),
            maxAge: Math.max(1, Math.floor((expiresAt.getTime() - now.getTime()) / 1000)),
          };
          const session = await useSession<{ dashboardId: string; expiresAt: string }>(sessionConfig);
          await session.update({ dashboardId, expiresAt: expiresAt.toISOString() });

          return json({ dashboardId, publicChatCode, expiresAt: expiresAt.toISOString() });
        } catch (error) {
          console.error("create dashboard route failed", error);
          return json({ error: "CREATE_FAILED" }, 500);
        }
      },
    },
  },
});