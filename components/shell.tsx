"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, Download, LogOut, Megaphone, Menu, UserRound, X } from "lucide-react";
import { usePlatform } from "./providers";
import { Avatar, ago } from "./ui";
import { ThemeToggle } from "./theme";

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
    { href: "/referrals/", label: "Referrals" }, { href: "/leaderboard/", label: "Leaderboard" }, { href: "/plans/", label: "Plans" },
  ],
  ADVERTISER: [{ href: "/advertiser/", label: "Campaigns" }, { href: "/how-it-works/", label: "How it works" }],
  ADMIN: [{ href: "/admin/", label: "Operations" }, { href: "/how-it-works/", label: "How it works" }],
};

function useClickAway(onAway: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onAway(); };
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") onAway(); };
    document.addEventListener("mousedown", h);
    document.addEventListener("keydown", k);
    return () => { document.removeEventListener("mousedown", h); document.removeEventListener("keydown", k); };
  }, [onAway]);
  return ref;
}

export function Shell({ children }: { children: React.ReactNode }) {
  const { p, user, ready } = usePlatform();
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [bell, setBell] = useState(false);
  const [menu, setMenu] = useState(false);
  const closeBell = useCallback(() => setBell(false), []);
  const closeMenu = useCallback(() => setMenu(false), []);
  const bellRef = useClickAway(closeBell);
  const menuRef = useClickAway(closeMenu);
  useEffect(() => { setOpen(false); setBell(false); setMenu(false); }, [path]);

  const links = NAV[user?.role ?? "GUEST"];
  const all = user ? p.notificationsFor(user.id) : [];
  const notes = all.slice(0, 8);
  const unread = all.filter((n) => !n.read).length;
  const isActive = (href: string) => path === href || path === href.replace(/\/$/, "");
  const announcement = ready ? p.settings.announcement?.trim() : "";

  const logout = () => { p.logout(); router.push("/"); };

  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="skip">Skip to content</a>
      <DemoBanner />
      {announcement && (
        <div className="border-b border-cobalt/30 bg-cobalt-tint px-4 py-2 text-center text-sm text-ink" role="note">
          <Megaphone size={14} className="mr-1.5 inline -translate-y-px text-cobalt" />{announcement}
        </div>
      )}
      <OfflineNotice />
      <header className="sticky top-0 z-40 border-b border-line bg-paper/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-4">
          <Link href="/" className="flex items-center gap-2 text-ink">
            <Mark />
            <span className="display text-xl font-bold">ViewProof</span>
          </Link>
          <nav className="hidden flex-1 items-center gap-1 md:flex" aria-label="Main">
            {links.map((l) => (
              <Link key={l.href} href={l.href} aria-current={isActive(l.href) ? "page" : undefined}
                className={`rounded px-3 py-1.5 text-sm font-medium ${isActive(l.href) ? "bg-sheet text-ink shadow-[inset_0_0_0_1px_var(--color-line)]" : "text-ink-soft hover:text-ink"}`}>
                {l.label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-1">
            <ThemeToggle />
            {ready && user ? (
              <>
                <div className="relative" ref={bellRef}>
                  <button className="relative rounded p-2 text-ink-soft hover:text-ink" aria-label={`Notifications, ${unread} unread`} aria-expanded={bell} onClick={() => setBell((b) => !b)}>
                    <Bell size={19} />
                    {unread > 0 && <span className="num absolute right-0.5 top-0.5 min-w-4 rounded-full bg-alert px-1 text-[10px] font-semibold leading-4 text-white">{unread > 99 ? "99+" : unread}</span>}
                  </button>
                  {bell && (
                    <div className="panel absolute right-0 top-11 w-[min(92vw,360px)] shadow-[0_12px_40px_-16px_rgba(0,0,0,.45)]">
                      <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
                        <span className="text-sm font-semibold">Notifications</span>
                        {unread > 0 && <button className="text-xs text-cobalt hover:underline" onClick={() => p.markRead(user.id)}>Mark all read</button>}
                      </div>
                      <ul className="max-h-96 divide-y divide-line overflow-y-auto">
                        {notes.length === 0 && <li className="px-4 py-6 text-center text-sm text-ink-soft">You&apos;re all caught up.</li>}
                        {notes.map((n) => (
                          <li key={n.id}>
                            <button className={`block w-full px-4 py-3 text-left text-sm hover:bg-paper ${n.read ? "" : "bg-cobalt-tint/40"}`} onClick={() => !n.read && p.markRead(user.id, n.id)}>
                              <div className="font-medium">{n.title}</div>
                              <div className="text-ink-soft">{n.body}</div>
                              <div className="mt-1 text-xs text-ink-faint">{ago(n.createdAt, p.now())}</div>
                            </button>
                          </li>
                        ))}
                      </ul>
                      <Link href="/notifications/" className="block border-t border-line px-4 py-2.5 text-center text-sm font-medium text-cobalt hover:underline">See all notifications</Link>
                    </div>
                  )}
                </div>
                <div className="relative" ref={menuRef}>
                  <button className="flex items-center gap-2 rounded p-1 hover:bg-sheet" aria-label="Account menu" aria-expanded={menu} onClick={() => setMenu((m) => !m)}>
                    <Avatar user={user} size={30} />
                    <span className="hidden text-sm text-ink-soft lg:inline">@{user.username}</span>
                  </button>
                  {menu && (
                    <div className="panel absolute right-0 top-11 w-56 py-1 shadow-[0_12px_40px_-16px_rgba(0,0,0,.45)]" role="menu">
                      <div className="border-b border-line px-4 py-2.5">
                        <div className="truncate text-sm font-semibold">{user.name}</div>
                        <div className="truncate text-xs text-ink-soft">{user.email}</div>
                      </div>
                      <Link role="menuitem" href="/account/" className="flex items-center gap-2 px-4 py-2 text-sm hover:bg-paper"><UserRound size={15} />Account &amp; security</Link>
                      <Link role="menuitem" href="/notifications/" className="flex items-center gap-2 px-4 py-2 text-sm hover:bg-paper"><Bell size={15} />Notifications</Link>
                      <button role="menuitem" onClick={logout} className="flex w-full items-center gap-2 px-4 py-2 text-left text-sm text-alert hover:bg-paper"><LogOut size={15} />Log out</button>
                    </div>
                  )}
                </div>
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
            {user ? (
              <>
                <Link href="/account/" className="block py-2 font-medium">Account</Link>
                <Link href="/notifications/" className="block py-2 font-medium">Notifications{unread ? ` (${unread})` : ""}</Link>
                <button onClick={logout} className="block py-2 font-medium text-alert">Log out</button>
              </>
            ) : (
              <><Link href="/login/" className="block py-2 font-medium">Log in</Link><Link href="/register/" className="block py-2 font-medium">Create account</Link></>
            )}
          </nav>
        )}
      </header>
      <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 py-10">{children}</main>
      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-6 text-sm text-ink-soft md:flex-row md:items-center md:justify-between">
          <span>ViewProof · advertiser-funded rewards with a public, hash-chained ledger.</span>
          <nav className="flex flex-wrap gap-x-4 gap-y-1" aria-label="Footer">
            <Link href="/how-it-works/" className="hover:text-ink">How it works</Link>
            <Link href="/plans/" className="hover:text-ink">Plans</Link>
            <Link href="/terms/" className="hover:text-ink">Terms</Link>
            <Link href="/privacy/" className="hover:text-ink">Privacy</Link>
            <InstallButton />
          </nav>
        </div>
      </footer>
    </div>
  );
}

function OfflineNotice() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const on = () => setOnline(navigator.onLine);
    on();
    window.addEventListener("online", on);
    window.addEventListener("offline", on);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", on); };
  }, []);
  if (online) return null;
  return <div className="bg-pending-tint px-4 py-1.5 text-center text-sm text-pending" role="status">You&apos;re offline. Changes can&apos;t be saved until you reconnect.</div>;
}

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

/** "Install app" link shown when the browser offers PWA installation. */
function InstallButton() {
  const [evt, setEvt] = useState<InstallEvent | null>(null);
  useEffect(() => {
    const h = (e: Event) => { e.preventDefault(); setEvt(e as InstallEvent); };
    window.addEventListener("beforeinstallprompt", h);
    const done = () => setEvt(null);
    window.addEventListener("appinstalled", done);
    return () => { window.removeEventListener("beforeinstallprompt", h); window.removeEventListener("appinstalled", done); };
  }, []);
  if (!evt) return null;
  return (
    <button className="inline-flex items-center gap-1 font-medium text-cobalt hover:underline" onClick={async () => { await evt.prompt(); await evt.userChoice; setEvt(null); }}>
      <Download size={14} />Install app
    </button>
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
    <div className="bg-[#0b1220] px-4 py-1.5 text-center text-xs text-white/80">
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
