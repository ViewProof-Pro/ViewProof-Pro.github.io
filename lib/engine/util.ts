import type { Micro, Network } from "./types.ts";

export const MICRO = 1_000_000;

export const toMicro = (usdt: number): Micro => Math.round(usdt * MICRO);
export const fromMicro = (m: Micro): number => m / MICRO;

export function fmt(m: Micro, digits = 4): string {
  const v = m / MICRO;
  return v.toLocaleString("en-US", { minimumFractionDigits: Math.min(2, digits), maximumFractionDigits: digits });
}

const enc = new TextEncoder();

function hex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function sha256(text: string): Promise<string> {
  return hex(await crypto.subtle.digest("SHA-256", enc.encode(text)));
}

export function randomHex(bytes = 16): string {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function uid(prefix: string): string {
  return `${prefix}_${randomHex(8)}`;
}

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function randomCode(len: number): string {
  const a = new Uint8Array(len);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
}

export function randomDigits(len: number): string {
  const a = new Uint32Array(len);
  crypto.getRandomValues(a);
  return Array.from(a, (n) => String(n % 10)).join("");
}

/** PBKDF2-SHA256, 120k iterations. */
export async function hashPassword(password: string, saltHex?: string) {
  const salt = saltHex ?? randomHex(16);
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: enc.encode(salt), iterations: 120_000 },
    key,
    256,
  );
  return { hash: hex(bits), salt };
}

export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

export function passwordProblems(pw: string): string[] {
  const p: string[] = [];
  if (pw.length < 8) p.push("at least 8 characters");
  if (!/[A-Z]/.test(pw)) p.push("an uppercase letter");
  if (!/[a-z]/.test(pw)) p.push("a lowercase letter");
  if (!/[0-9]/.test(pw)) p.push("a number");
  if (!/[^A-Za-z0-9]/.test(pw)) p.push("a symbol");
  return p;
}

export function isValidAddress(network: Network, address: string): boolean {
  const a = address.trim();
  if (network === "TRC-20") return /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(a);
  return /^0x[a-fA-F0-9]{40}$/.test(a);
}

export function isValidTxHash(network: Network, tx: string): boolean {
  const t = tx.trim();
  if (network === "TRC-20") return /^[a-fA-F0-9]{64}$/.test(t);
  return /^0x[a-fA-F0-9]{64}$/.test(t);
}

export function explorerTxUrl(network: Network, tx: string): string {
  if (network === "TRC-20") return `https://tronscan.org/#/transaction/${tx}`;
  if (network === "BEP-20") return `https://bscscan.com/tx/${tx}`;
  return `https://etherscan.io/tx/${tx}`;
}

export const DAY = 86_400_000;
export const HOUR = 3_600_000;

export function startOfDay(ts: number): number {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function maskEmail(e: string): string {
  return e.replace(/^(.{2})[^@]*(@.*)$/, "$1***$2");
}

export function youtubeIdFrom(input: string): string | undefined {
  const s = input.trim();
  if (!s) return undefined;
  if (/^[\w-]{11}$/.test(s)) return s;
  const m = s.match(/(?:v=|youtu\.be\/|embed\/|shorts\/)([\w-]{11})/);
  return m?.[1];
}
