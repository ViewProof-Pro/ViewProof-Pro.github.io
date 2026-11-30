import { sha256 } from "./engine/util.ts";

/** A coarse device fingerprint used for duplicate-account detection. */
export async function deviceFingerprint(): Promise<string> {
  if (typeof window === "undefined") return "server";
  const parts = [
    navigator.userAgent, navigator.language, screen.width, screen.height, screen.colorDepth,
    Intl.DateTimeFormat().resolvedOptions().timeZone, navigator.hardwareConcurrency ?? 0,
  ];
  return (await sha256(parts.join("|"))).slice(0, 24);
}
