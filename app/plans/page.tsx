"use client";
import Link from "next/link";
import { Check } from "lucide-react";
import { Money, PageHead } from "@/components/ui";
import { useAction, usePlatform } from "@/components/providers";
import { fmt } from "@/lib/engine";

export default function Plans() {
  const { p, user, ready } = usePlatform();
  const { run, busy } = useAction();
  if (!ready) return null;
  const tiers = p.tiers();
  const st = p.settings;
  const live = p.raw().campaigns.filter((c) => c.status === "ACTIVE" && c.budgetMicro - c.spentMicro >= c.cpvMicro);
  const avg = live.length ? live.reduce((s, c) => s + Math.floor((c.cpvMicro * st.userRewardPercent) / 100), 0) / live.length : 0;
  const me = user ? p.raw().users.find((u) => u.id === user.id) : undefined;
  const current = me ? p.tierOf(me) : tiers.find((t) => t.isDefault)!;
  const free = tiers.find((t) => t.isDefault)!;
  const available = user ? p.userBalance(user.id).available : 0;

  return (
    <>
      <PageHead title="Plans" lead="Paid plans add daily view slots and lower the withdrawal fee. They do not raise what each view pays, and extra slots only earn if enough funded campaigns are live." />
      <div className="grid gap-6 md:grid-cols-3">
        {tiers.map((t) => {
          const extraViews = (t.dailyAdLimit - free.dailyAdLimit) * (t.durationDays || 30);
          const upside = extraViews * avg;
          const isCurrent = current.id === t.id;
          return (
            <div key={t.id} className={`panel flex flex-col p-6 ${isCurrent ? "border-ink shadow-[inset_0_0_0_1px_var(--color-ink)]" : ""}`}>
              <div className="flex items-baseline justify-between">
                <h2 className="text-2xl font-bold">{t.name}</h2>
                {isCurrent && <span className="text-sm font-medium text-proof">Your plan</span>}
              </div>
              <div className="display mt-3 text-4xl font-bold">{t.priceMicro ? fmt(t.priceMicro, 0) : "0"} <span className="text-base font-medium text-ink-faint">USDT{t.durationDays ? ` / ${t.durationDays} days` : ""}</span></div>
              <ul className="mt-5 flex-1 space-y-2 text-sm">
                {t.features.map((f) => <li key={f} className="flex gap-2"><Check size={16} className="mt-0.5 shrink-0 text-proof" />{f}</li>)}
              </ul>
              {!t.isDefault && (
                <p className="num mt-5 rounded bg-paper p-3 text-xs text-ink-soft">
                  At today&apos;s average reward of {fmt(avg)} USDT, filling every extra slot for {t.durationDays} days would earn about{" "}
                  <strong className={upside > t.priceMicro ? "text-proof" : "text-alert"}>{fmt(upside, 2)} USDT</strong> against a price of {fmt(t.priceMicro, 0)}.
                  {upside <= t.priceMicro && " At current volume this plan costs more than it adds."}
                </p>
              )}
              {user?.role === "USER" && !t.isDefault && (
                <button className="btn btn-ink mt-5" disabled={busy || available < t.priceMicro}
                  onClick={() => confirm(`Pay ${fmt(t.priceMicro, 2)} USDT from your available balance for ${t.name}? This can't be refunded.`) && run(() => p.purchaseTier(user.id, t.id), `${t.name} plan active`)}>
                  {isCurrent ? "Extend 30 days" : `Switch to ${t.name}`}
                </button>
              )}
              {user?.role === "USER" && !t.isDefault && available < t.priceMicro && <p className="mt-2 text-xs text-ink-faint">Paid from your available balance (<Money m={available} />).</p>}
              {!user && <Link href="/register/" className="btn btn-ghost mt-5">Start free</Link>}
            </div>
          );
        })}
      </div>
      {me?.tierExpiresAt && <p className="mt-6 text-sm text-ink-soft">Your {current.name} plan runs until {new Date(me.tierExpiresAt).toLocaleDateString()}.</p>}
    </>
  );
}
