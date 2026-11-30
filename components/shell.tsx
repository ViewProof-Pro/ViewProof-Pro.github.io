"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Bell, LogOut, Menu, X } from "lucide-react";
import { usePlatform } from "./providers";
import { when } from "./ui";

export function Mark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <rect x="2" y="2" width="28" height="28" rx="4" fill="none" stroke="currentColor" strokeWidth="2.5" />
      <path d="M7 16c3-5 6-7 9-7s6 2 9 7c-3 5-6 7-9 7s-6-2-9-7z" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M12.5 16.2l2.4 2.4 4.6-5" fill="none" stroke="var(--color-proof)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const NAV = {
  GUEST: [{ href: "/how-it-works/", label: "How it works" }, { href: "/plans/", label: "Plans" }],
  USER: [
    { href: "/watch/", label: "Watch" }, { href: "/wallet/", label: "Wallet" },
    { href: "/referrals/", label: "Referrals" }, { href: "/plans/", label: "Plans" }, { href: "/account/", label: "Account" },
  ],
  ADVERTISER: [{ href: "/advertiser/", label: "Campaigns" }, { href: "/account/", label: "Account" }, { href: "/how-it-works/", label: "How it works" }],
  ADMIN: [{ href: "/admin/", label: "Operations" }, { href: "/how-it-works/", label: "How it works" }],
};

export function Shell({ children }: { children: React.ReactNode }) {
  const { p, user, ready } = usePlatform();
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [bell, setBell] = useState(false);
  const bellRef = useRef<HTMLDivElement>(null);
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (bellRef.current && !bellRef.current.contains(e.target as Node)) setBell(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);

  const links = NAV[user?.role ?? "GUEST"];
  const notes = user ? p.notificationsFor(user.id).slice(0, 8) : [];
  const unread = user ? p.notificationsFor(user.id).filter((n) => !n.read).length : 0;
  const isActive = (href: string) => path === href || path === href.replace(/\/$/, "");

  const logout = () => { p.logout(); router.push("/"); };

  return (
    <div className="flex min-h-screen flex-col">
      <DemoBanner />
      <header className="sticky top-0 z-40 border-b border-line bg-paper/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-4">
          <Link href="/" className="flex items-center gap-2 text-ink">
            <Mark />
            <span className="display text-xl font-bold">ViewProof</span>
          </Link>
          <nav className="hidden flex-1 items-center gap-1 md:flex" aria-label="Main">
            {links.map((l) => (
              <Link key={l.href} href={l.href}
                className={`rounded px-3 py-1.5 text-sm font-medium ${isActive(l.href) ? "bg-sheet text-ink shadow-[inset_0_0_0_1px_var(--color-line)]" : "text-ink-soft hover:text-ink"}`}>
                {l.label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            {ready && user ? (
              <>
                <div className="relative" ref={bellRef}>
                  <button className="relative rounded p-2 text-ink-soft hover:text-ink" aria-label={`Notifications, ${unread} unread`} onClick={() => setBell((b) => !b)}>
                    <Bell size={19} />
                    {unread > 0 && <span className="num absolute right-0.5 top-0.5 min-w-4 rounded-full bg-alert px-1 text-[10px] font-semibold leading-4 text-white">{unread}</span>}
                  </button>
                  {bell && (
                    <div className="panel absolute right-0 top-11 w-[min(92vw,360px)] shadow-[0_12px_40px_-16px_rgba(22,35,58,.45)]">
                      <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
                        <span className="text-sm font-semibold">Notifications</span>
                        {unread > 0 && <button className="text-xs text-cobalt hover:underline" onClick={() => p.markRead(user.id)}>Mark all read</button>}
                      </div>
                      <ul className="max-h-96 divide-y divide-line overflow-y-auto">
                        {notes.length === 0 && <li className="px-4 py-6 text-center text-sm text-ink-soft">Nothing yet.</li>}
                        {notes.map((n) => (
                          <li key={n.id} className={`px-4 py-3 text-sm ${n.read ? "" : "bg-cobalt-tint/40"}`}>
                            <div className="font-medium">{n.title}</div>
                            <div className="text-ink-soft">{n.body}</div>
                            <div className="mt-1 text-xs text-ink-faint">{when(n.createdAt)}</div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
                <span className="hidden text-sm text-ink-soft lg:inline">@{user.username}</span>
                <button onClick={logout} className="btn btn-ghost hidden !px-3 md:inline-flex"><LogOut size={16} />Log out</button>
              </>
            ) : ready ? (
              <div className="hidden items-center gap-2 md:flex">
                <Link href="/login/" className="btn !px-3 text-ink-soft hover:text-ink">Log in</Link>
                <Link href="/register/" className="btn btn-ink">Create account</Link>
              </div>
            ) : null}
            <button className="rounded p-2 md:hidden" aria-label="Menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
              {open ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>
        {open && (
          <nav className="border-t border-line bg-paper px-4 py-3 md:hidden" aria-label="Mobile">
            {links.map((l) => <Link key={l.href} href={l.href} className="block py-2 font-medium">{l.label}</Link>)}
            {user ? <button onClick={logout} className="block py-2 font-medium text-alert">Log out</button> : (
              <><Link href="/login/" className="block py-2 font-medium">Log in</Link><Link href="/register/" className="block py-2 font-medium">Create account</Link></>
            )}
          </nav>
        )}
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10">{children}</main>
      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-6 text-sm text-ink-soft md:flex-row md:justify-between">
          <span>ViewProof · advertiser-funded rewards with a public, hash-chained ledger.</span>
          <span>Earnings depend on live campaigns and are never guaranteed.</span>
        </div>
      </footer>
    </div>
  );
}

function DemoBanner() {
  const { p, user, ready } = usePlatform();
  const db = p.dbStatus();
  const home = (process.env.NEXT_PUBLIC_BASE_PATH || "") + "/";
  const reset = async () => {
    const msg = db.mode === "cloud"
      ? "Reset the SHARED database? Every account, balance and campaign will be erased for all visitors."
      : "Reset the demo workspace? All local data will be erased.";
    if (!confirm(msg)) return;
    try {
      await p.resetDemo(user?.id);
      location.href = home;
    } catch (e) {
      alert(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <div className="bg-ink px-4 py-1.5 text-center text-xs text-white/80">
      {!ready ? (
        <>Demo workspace. No real USDT moves.</>
      ) : db.mode === "cloud" ? (
        <>
          Demo workspace shared through the database
          {db.state === "error" ? <span className="text-amber-300"> (offline: {db.error})</span> : null}. No real USDT moves.{" "}
          {user?.role === "ADMIN" && (
            <button className="underline underline-offset-2 hover:text-white" onClick={reset}>Reset database</button>
          )}
        </>
      ) : (
        <>
          Demo workspace: accounts and balances live only in this browser and no real USDT moves.{" "}
          <button className="underline underline-offset-2 hover:text-white" onClick={reset}>Reset demo</button>
        </>
      )}
    </div>
  );
}
