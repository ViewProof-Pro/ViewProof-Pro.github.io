"use client";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { usePlatform } from "./providers";
import { fmt, type Micro, type Role } from "@/lib/engine";

export function Money({ m, digits = 4, unit = true, className = "" }: { m: Micro; digits?: number; unit?: boolean; className?: string }) {
  return (
    <span className={`num ${className}`}>
      {fmt(m, digits)}
      {unit && <span className="ml-1 text-[0.7em] font-medium text-ink-faint">USDT</span>}
    </span>
  );
}

const TONES: Record<string, string> = {
  ACTIVE: "bg-proof-tint text-proof", APPROVED: "bg-proof-tint text-proof", COMPLETED: "bg-proof-tint text-proof",
  RELEASED: "bg-proof-tint text-proof", CONFIRMED: "bg-alert-tint text-alert",
  PENDING: "bg-pending-tint text-pending", PENDING_REVIEW: "bg-pending-tint text-pending", AWAITING_TX: "bg-pending-tint text-pending",
  PENDING_VERIFICATION: "bg-pending-tint text-pending", OPEN: "bg-pending-tint text-pending", STARTED: "bg-cobalt-tint text-cobalt",
  PAUSED: "bg-paper text-ink-soft", NONE: "bg-paper text-ink-soft", EXPIRED: "bg-paper text-ink-faint", DISMISSED: "bg-paper text-ink-faint",
  CANCELLED: "bg-paper text-ink-faint", REJECTED: "bg-alert-tint text-alert", INVALID: "bg-alert-tint text-alert",
  SUSPENDED: "bg-alert-tint text-alert", BANNED: "bg-alert-tint text-alert",
};
export function Status({ s }: { s: string }) {
  const label = s.toLowerCase().replace(/_/g, " ");
  return <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${TONES[s] ?? "bg-paper text-ink-soft"}`}>{label[0].toUpperCase() + label.slice(1)}</span>;
}

export function PageHead({ title, lead, children }: { title: string; lead?: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
      <div className="max-w-2xl">
        <h1 className="text-3xl font-bold md:text-4xl">{title}</h1>
        {lead && <p className="mt-2 text-ink-soft">{lead}</p>}
      </div>
      {children}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-[6px] border border-dashed border-line px-4 py-8 text-center text-sm text-ink-soft">{children}</div>;
}

export function Section({ title, aside, children, className = "" }: { title: string; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`panel p-5 md:p-6 ${className}`}>
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <h2 className="text-lg font-semibold">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { id: T; label: string; count?: number }[]; value: T; onChange: (t: T) => void }) {
  return (
    <div role="tablist" className="mb-6 flex gap-1 overflow-x-auto border-b border-line">
      {tabs.map((t) => (
        <button
          key={t.id}
          role="tab"
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
          className={`-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium ${
            value === t.id ? "border-ink text-ink" : "border-transparent text-ink-soft hover:text-ink"
          }`}
        >
          {t.label}
          {t.count ? <span className="ml-1.5 rounded-full bg-pending-tint px-1.5 text-xs text-pending">{t.count}</span> : null}
        </button>
      ))}
    </div>
  );
}

export function Loading() {
  return <div className="py-24 text-center text-ink-soft">Opening your workspace…</div>;
}

/** Client-side route guard (the site is static, so guards run in the browser). */
export function Guard({ roles, children }: { roles?: Role[]; children: ReactNode }) {
  const { ready, user } = usePlatform();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted || !ready) return <Loading />;
  if (!user) {
    return (
      <div className="mx-auto max-w-md py-24 text-center">
        <h1 className="text-2xl font-bold">Log in to continue</h1>
        <p className="mt-2 text-ink-soft">This page needs an account.</p>
        <Link href="/login/" className="btn btn-ink mt-6">Log in</Link>
      </div>
    );
  }
  if (roles && !roles.includes(user.role)) {
    return (
      <div className="mx-auto max-w-md py-24 text-center">
        <h1 className="text-2xl font-bold">Not available for your account</h1>
        <p className="mt-2 text-ink-soft">This area is for {roles.map((r) => r.toLowerCase()).join(" or ")} accounts.</p>
        <Link href="/" className="btn btn-ghost mt-6">Go home</Link>
      </div>
    );
  }
  return <>{children}</>;
}

export function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <div className="-mx-5 overflow-x-auto md:-mx-6">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead className="border-y border-line bg-paper/60 text-ink-soft">
          <tr>{head.map((h) => <th key={h} className="px-5 py-2 font-medium md:px-6">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
    </div>
  );
}

export const Td = ({ children, className = "" }: { children: ReactNode; className?: string }) => (
  <td className={`px-5 py-2.5 align-top md:px-6 ${className}`}>{children}</td>
);

export function when(ts: number) {
  return new Date(ts).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}
