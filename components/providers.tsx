"use client";
import { createContext, useCallback, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { getPlatform, type Platform } from "@/lib/engine";
import type { PublicUser } from "@/lib/engine/platform";

interface Ctx {
  p: Platform;
  ready: boolean;
  user: PublicUser | null;
  version: number;
}
const PlatformCtx = createContext<Ctx | null>(null);

export function Providers({ children }: { children: ReactNode }) {
  const [p] = useState(() => getPlatform());
  const [ready, setReady] = useState(false);
  const version = useSyncExternalStore(p.subscribe, p.getVersion, () => 0);

  useEffect(() => {
    let alive = true;
    p.ready.then(() => alive && setReady(true));
    const onStorage = (e: StorageEvent) => {
      if (e.key?.startsWith("viewproof:")) p.reloadFromStorage();
    };
    window.addEventListener("storage", onStorage);
    // Offline app shell (production builds only, so dev reloads stay fresh).
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      const base = process.env.NEXT_PUBLIC_BASE_PATH || "";
      navigator.serviceWorker.register(`${base}/sw.js`, { scope: `${base}/` }).catch(() => undefined);
    }
    // Pull other visitors' changes (shared database only), then run background jobs.
    const tick = () => {
      if (document.hidden) return;
      void p.sync().then(() => p.tickJobs()).catch(() => undefined);
    };
    const t = setInterval(tick, 5000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      alive = false;
      window.removeEventListener("storage", onStorage);
      clearInterval(t);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [p]);

  const user = ready ? p.currentUser() : null;
  return (
    <PlatformCtx.Provider value={{ p, ready, user, version }}>
      <ToastHost>{children}</ToastHost>
    </PlatformCtx.Provider>
  );
}

export function usePlatform() {
  const c = useContext(PlatformCtx);
  if (!c) throw new Error("usePlatform outside Providers");
  return c;
}

// ───────── toasts ─────────
type Toast = { id: number; tone: "ok" | "err" | "info"; text: string };
const ToastCtx = createContext<(tone: Toast["tone"], text: string) => void>(() => {});

function ToastHost({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((tone: Toast["tone"], text: string) => {
    const id = Date.now() + Math.random();
    setItems((x) => [...x, { id, tone, text }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), tone === "err" ? 6000 : 4000);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="fixed bottom-4 right-4 z-[60] flex w-[min(92vw,380px)] flex-col gap-2" role="status" aria-live="polite">
        {items.map((t) => (
          <div
            key={t.id}
            className={`panel px-4 py-3 text-sm shadow-[0_6px_24px_-10px_rgba(22,35,58,.35)] border-l-4 ${
              t.tone === "ok" ? "border-l-proof" : t.tone === "err" ? "border-l-alert" : "border-l-cobalt"
            }`}
          >
            {t.text}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

export const useToast = () => useContext(ToastCtx);

/** Wrap an engine call: shows errors as toasts and tracks busy state. */
export function useAction() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = useCallback(
    async <T,>(fn: () => Promise<T>, success?: string): Promise<T | undefined> => {
      setBusy(true);
      try {
        const r = await fn();
        if (success) toast("ok", success);
        return r;
      } catch (e) {
        toast("err", e instanceof Error ? e.message : String(e));
        return undefined;
      } finally {
        setBusy(false);
      }
    },
    [toast],
  );
  return { run, busy };
}
