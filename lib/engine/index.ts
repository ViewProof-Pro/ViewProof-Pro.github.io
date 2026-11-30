"use client";
import { MemoryStorage, Platform } from "./platform.ts";
import { remoteFromEnv } from "./remote.ts";

let instance: Platform | null = null;

/**
 * One engine per browser tab. Data lives in a shared Supabase database when
 * NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY were set at build
 * time, otherwise in this browser's localStorage.
 */
export function getPlatform(): Platform {
  if (!instance) {
    const storage = typeof window !== "undefined" && window.localStorage ? window.localStorage : new MemoryStorage();
    const remote = typeof window !== "undefined" ? remoteFromEnv() : undefined;
    instance = new Platform(storage, { remote });
  }
  return instance;
}

export * from "./types.ts";
export * from "./util.ts";
export { Platform, MemoryStorage, type DbStatus } from "./platform.ts";
export { supabaseStore, type RemoteStore } from "./remote.ts";
export { DEMO_ACCOUNTS } from "./seed.ts";
