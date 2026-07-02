// SERVER-ONLY helpers for the /onlyadmin module.
// Never import from client bundles (route files or *.functions.ts modules load
// this only inside handler bodies).

import { getCookie, setCookie, useSession } from "@tanstack/react-start/server";

const ADMIN_COOKIE_NAME = "ntc_admin";
const ADMIN_SESSION_TTL_SECONDS = 60 * 30; // 30 min sliding
const LOGIN_MAX_ATTEMPTS = 10;
const LOGIN_LOCKOUT_SECONDS = 15 * 60;
const PIN_ITERATIONS = 100_000;

export type AdminSessionData = {
  adminId?: string;
  email?: string;
  role?: string;
  issuedAt?: number;
};

function password(): string {
  const p = process.env.SESSION_SECRET;
  if (!p) throw new Error("SESSION_SECRET not configured");
  return p;
}

export function adminSessionConfig() {
  return {
    password: password(),
    name: ADMIN_COOKIE_NAME,
    maxAge: ADMIN_SESSION_TTL_SECONDS,
    cookie: {
      httpOnly: true,
      sameSite: "strict" as const,
      secure: true,
      path: "/",
    },
  };
}

export async function getAdminSession() {
  return useSession<AdminSessionData>(adminSessionConfig());
}

// ------------------ PIN hashing (PBKDF2-SHA256, 100k — Workers-safe) ------------------

function toB64(bytes: ArrayBuffer | Uint8Array): string {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = "";
  for (let i = 0; i < arr.length; i++) s += String.fromCharCode(arr[i]);
  return btoa(s);
}

function fromB64(s: string): Uint8Array {
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
}

export function randomSaltB64(bytes = 16): string {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return toB64(buf);
}

async function pbkdf2(pin: string, saltB64: string): Promise<string> {
  const enc = new TextEncoder();
  const salt = fromB64(saltB64);
  const km = await crypto.subtle.importKey(
    "raw",
    enc.encode(pin),
    { name: "PBKDF2" },
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: salt as BufferSource, iterations: PIN_ITERATIONS, hash: "SHA-256" },
    km,
    256,
  );
  return toB64(bits);
}

export async function hashAdminPin(pin: string): Promise<{ hash: string; salt: string; algo: string }> {
  const salt = randomSaltB64();
  const hash = await pbkdf2(pin, salt);
  return { hash, salt, algo: `pbkdf2-sha256-${PIN_ITERATIONS}` };
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return mismatch === 0;
}

export async function verifyAdminPin(pin: string, hash: string, salt: string): Promise<boolean> {
  const derived = await pbkdf2(pin, salt);
  return timingSafeEqual(derived, hash);
}

// ------------------ Login rate limiting (in-memory + DB lockout) ------------------

// Best-effort per-worker IP bucket. Permanent lockout is stored on admin_users.locked_until.
const loginBuckets = new Map<string, { count: number; resetAt: number }>();

export function checkLoginBucket(ip: string): { blocked: boolean; retryAfter?: number } {
  const now = Date.now();
  const bucket = loginBuckets.get(ip);
  if (!bucket || bucket.resetAt < now) {
    loginBuckets.set(ip, { count: 1, resetAt: now + 15 * 60_000 });
    return { blocked: false };
  }
  bucket.count += 1;
  if (bucket.count > 5) {
    return { blocked: true, retryAfter: Math.ceil((bucket.resetAt - now) / 1000) };
  }
  return { blocked: false };
}

export function clearLoginBucket(ip: string) {
  loginBuckets.delete(ip);
}

export { ADMIN_COOKIE_NAME, ADMIN_SESSION_TTL_SECONDS, LOGIN_MAX_ATTEMPTS, LOGIN_LOCKOUT_SECONDS };

// Legacy cookie shim so we can use getCookie/setCookie if we ever need them.
export { getCookie, setCookie };
