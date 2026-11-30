/**
 * Optional shared database for the platform engine.
 *
 * Without it, every visitor gets a private workspace in localStorage.
 * With it, every visitor reads and writes one shared workspace stored in a
 * Supabase (Postgres) table. Writes use optimistic concurrency: each save
 * says which revision it was based on, and the database refuses the save if
 * someone else got there first, handing back the newer copy to retry on.
 *
 * Talks to Supabase's REST API with fetch, so no SDK dependency is needed.
 * The SQL that creates the table and functions is in supabase/schema.sql.
 */
import type { DB } from "./types.ts";

export type SaveResult =
  | { ok: true; rev: number }
  | { ok: false; rev: number; data: DB | null };

export interface RemoteStore {
  readonly label: string;
  load(): Promise<{ rev: number; data: DB } | null>;
  /** Fetch only the current revision number (cheap change check). */
  head(): Promise<number>;
  save(expectedRev: number, data: DB): Promise<SaveResult>;
  reset(): Promise<void>;
}

export class RemoteError extends Error {}

export function supabaseStore(url: string, anonKey: string, workspace = "main"): RemoteStore {
  const base = url.replace(/\/+$/, "") + "/rest/v1";
  const headers = {
    apikey: anonKey,
    Authorization: `Bearer ${anonKey}`,
    "Content-Type": "application/json",
  };

  async function call<T>(path: string, init?: RequestInit): Promise<T> {
    let res: Response;
    try {
      res = await fetch(base + path, { ...init, headers: { ...headers, ...(init?.headers ?? {}) }, cache: "no-store" });
    } catch {
      throw new RemoteError("Can't reach the database. Check your connection and try again.");
    }
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      if (res.status === 404 || /does not exist|schema cache/i.test(body)) {
        throw new RemoteError("Database is reachable but not set up. Run supabase/schema.sql in the Supabase SQL editor.");
      }
      if (res.status === 401 || res.status === 403) {
        throw new RemoteError("Database refused the key. Check SUPABASE_ANON_KEY in the repository variables.");
      }
      throw new RemoteError(`Database error ${res.status}: ${body.slice(0, 200)}`);
    }
    const text = await res.text();
    return (text ? JSON.parse(text) : null) as T;
  }

  const rpc = <T>(fn: string, args: Record<string, unknown>) =>
    call<T>(`/rpc/${fn}`, { method: "POST", body: JSON.stringify(args) });

  return {
    label: new URL(url).host,
    async load() {
      const rows = await call<{ rev: number; data: DB }[]>(
        `/viewproof_state?id=eq.${encodeURIComponent(workspace)}&select=rev,data`,
      );
      const r = rows?.[0];
      return r ? { rev: Number(r.rev), data: r.data } : null;
    },
    async head() {
      const rows = await call<{ rev: number }[]>(
        `/viewproof_state?id=eq.${encodeURIComponent(workspace)}&select=rev`,
      );
      return rows?.[0] ? Number(rows[0].rev) : 0;
    },
    async save(expectedRev, data) {
      const r = await rpc<{ ok: boolean; rev: number; data: DB | null }>("vp_save", {
        p_id: workspace,
        p_expected: expectedRev,
        p_data: data,
      });
      return r.ok ? { ok: true, rev: Number(r.rev) } : { ok: false, rev: Number(r.rev), data: r.data };
    },
    async reset() {
      await rpc("vp_reset", { p_id: workspace });
    },
  };
}

/** Build-time configuration (GitHub → Settings → Secrets and variables → Actions → Variables). */
export function remoteFromEnv(): RemoteStore | undefined {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !key) return undefined;
  try {
    new URL(url);
  } catch {
    console.warn("[viewproof] NEXT_PUBLIC_SUPABASE_URL is not a valid URL; using browser storage.");
    return undefined;
  }
  return supabaseStore(url, key, process.env.NEXT_PUBLIC_SUPABASE_WORKSPACE?.trim() || "main");
}
