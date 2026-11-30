"use client";
import Link from "next/link";
import { useState } from "react";
import { Guard, Money, PageHead, Section, Status, Table, Td, Empty, when, Tabs } from "@/components/ui";
import { BarChart, DataTable } from "@/components/data";
import { useAction, usePlatform } from "@/components/providers";
import { NETWORKS, explorerTxUrl, fmt, type Network } from "@/lib/engine";

export default function WalletPage() {
  return <Guard roles={["USER"]}><Wallet /></Guard>;
}

const KIND: Record<string, string> = { VIEW: "Ad view", REFERRAL_L1: "Invite, level 1", REFERRAL_L2: "Invite, level 2", STREAK_BONUS: "Streak bonus" };

function Wallet() {
  const { p, user } = usePlatform();
  const { run, busy } = useAction();
  const b = p.userBalance(user!.id);
  const tier = p.tierOf(p.raw().users.find((u) => u.id === user!.id)!);
  const withdrawals = p.withdrawalsFor(user!.id);
  const withdrawn = withdrawals.filter((w) => w.status === "COMPLETED").reduce((s, w) => s + w.netMicro, 0);
  const rewards = p.rewardsFor(user!.id);
  const ledger = p.ledgerFor(user!.id);
  const series = p.earningsSeries(user!.id, 14);
  const [tab, setTab] = useState<"rewards" | "withdrawals" | "ledger">("rewards");
  const [f, setF] = useState({ amount: "", network: "TRC-20" as Network, address: "" });
  const amt = Number(f.amount) || 0;
  const fee = (amt * tier.withdrawalFeePercent) / 100;

  const submit = () => run(async () => {
    await p.requestWithdrawal(user!.id, { amountUsdt: amt, network: f.network, address: f.address });
    setF({ ...f, amount: "" });
  }, "Withdrawal requested. You'll be notified when it's sent.");

  return (
    <>
      <PageHead title="Wallet" lead="Everything here is derived from your ledger entries, not from a stored total." />

      <dl className="panel grid grid-cols-2 divide-line md:grid-cols-4 md:divide-x">
        {[
          ["Available", b.available, "Ready to withdraw", "text-proof"],
          ["Pending", b.pending, `In the ${p.settings.reviewWindowHours}h review`, "text-pending"],
          ["In withdrawal", b.locked, "Waiting for payout", ""],
          ["Withdrawn", withdrawn, "Sent on-chain", "text-ink-soft"],
        ].map(([l, v, hint, cls]) => (
          <div key={l as string} className="p-5">
            <dt className="text-sm text-ink-soft">{l}</dt>
            <dd className={`display mt-1 text-2xl font-bold ${cls}`}><Money m={v as number} /></dd>
            <dd className="text-xs text-ink-faint">{hint}</dd>
          </div>
        ))}
      </dl>

      <Section title="Earnings" className="mt-8">
        <BarChart title="Rewards earned per day, last 14 days" days={series.map((d) => d.day)} format={(n) => `${fmt(n)} USDT`}
          series={[{ label: "Earned", color: "var(--color-proof)", values: series.map((d) => d.micro) }]} />
      </Section>

      <div className="mt-8 grid gap-8 lg:grid-cols-[360px_1fr]">
        <Section title="Withdraw">
          {user!.kycStatus !== "APPROVED" ? (
            <div className="text-sm text-ink-soft">
              <p>Verify your identity once before your first withdrawal.</p>
              <p className="mt-1">Status: <Status s={user!.kycStatus} /></p>
              <Link href="/account/#verify" className="btn btn-ink mt-4">Verify identity</Link>
            </div>
          ) : (
            <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); submit(); }}>
              <div>
                <label className="label" htmlFor="net">Network</label>
                <select id="net" className="field" value={f.network} onChange={(e) => setF({ ...f, network: e.target.value as Network })}>
                  {NETWORKS.map((n) => <option key={n}>{n}</option>)}
                </select>
              </div>
              <div>
                <label className="label" htmlFor="addr">USDT address</label>
                <input id="addr" className="field font-mono text-sm" required value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} placeholder={f.network === "TRC-20" ? "T…" : "0x…"} />
              </div>
              <div>
                <label className="label" htmlFor="amt">Amount</label>
                <div className="flex gap-2">
                  <input id="amt" type="number" min={p.settings.minWithdrawalUsdt} step="0.01" className="field num" required value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} />
                  <button type="button" className="btn btn-ghost" onClick={() => setF({ ...f, amount: String(Math.floor((b.available / 1e6) * 100) / 100) })}>Max</button>
                </div>
              </div>
              <div className="num rounded bg-paper px-3 py-2 text-sm text-ink-soft">
                Fee {tier.withdrawalFeePercent}%: {fee.toFixed(4)} USDT. You receive <strong className="text-ink">{Math.max(0, amt - fee).toFixed(4)} USDT</strong>.
              </div>
              <button className="btn btn-ink w-full" disabled={busy}>Request withdrawal</button>
              <p className="text-xs text-ink-faint">Minimum {p.settings.minWithdrawalUsdt} USDT. Payouts are checked and sent by our team, usually within a day. Double-check the network: USDT sent on the wrong one can&apos;t be recovered.</p>
            </form>
          )}
        </Section>

        <div>
          <Tabs value={tab} onChange={setTab} tabs={[{ id: "rewards", label: "Rewards" }, { id: "withdrawals", label: "Withdrawals" }, { id: "ledger", label: "Ledger entries" }]} />
          {tab === "rewards" && (
            <DataTable rows={rewards} rowKey={(r) => r.id} csv="viewproof-rewards" empty="Rewards from verified views show up here."
              initialSort={{ key: "earned", dir: "desc" }}
              filters={[{ label: "All rewards", test: () => true }, { label: "Pending", test: (r) => r.status === "PENDING" }, { label: "Released", test: (r) => r.status === "RELEASED" }, { label: "Cancelled", test: (r) => r.status === "CANCELLED" }]}
              columns={[
                { key: "earned", label: "Earned", value: (r) => r.createdAt, render: (r) => <span className="text-ink-soft">{when(r.createdAt)}</span> },
                { key: "kind", label: "Source", value: (r) => KIND[r.kind] },
                { key: "amount", label: "Amount (USDT)", value: (r) => r.amountMicro / 1e6, render: (r) => <Money m={r.amountMicro} /> },
                { key: "status", label: "Status", value: (r) => r.status, render: (r) => <Status s={r.status} /> },
                { key: "clears", label: "Clears", value: (r) => new Date(r.releaseAt).toISOString(), render: (r) => <span className="text-ink-soft">{when(r.releaseAt)}</span> },
              ]} />
          )}
          {tab === "withdrawals" && (withdrawals.length === 0 ? <Empty>No withdrawals yet.</Empty> : (
            <div className="panel px-5 md:px-6"><Table head={["Requested", "You receive", "Network", "Status", "Detail"]}>
              {withdrawals.map((w) => (
                <tr key={w.id}>
                  <Td className="text-ink-soft">{when(w.createdAt)}</Td><Td><Money m={w.netMicro} /></Td><Td>{w.network}</Td><Td><Status s={w.status} /></Td>
                  <Td className="text-ink-soft">{w.txHash ? <a className="text-cobalt hover:underline" href={explorerTxUrl(w.network, w.txHash)} target="_blank" rel="noreferrer">View transaction</a> : w.adminNote ?? "—"}</Td>
                </tr>
              ))}
            </Table></div>
          ))}
          {tab === "ledger" && (
            <div className="panel px-5 md:px-6"><Table head={["#", "Entry", "Change", "Hash"]}>
              {ledger.slice(0, 150).map((e) => {
                const mine = e.postings.filter((x) => x.account === `user:${user!.id}`);
                return (
                  <tr key={e.id}>
                    <Td className="num text-ink-faint">{e.seq}</Td>
                    <Td><div>{e.description}</div><div className="text-xs text-ink-faint">{when(e.createdAt)}</div></Td>
                    <Td className="num whitespace-nowrap">{mine.map((m) => <div key={m.bucket} className={m.delta > 0 ? "text-proof" : "text-ink-soft"}>{m.delta > 0 ? "+" : "−"}{fmt(Math.abs(m.delta))} {m.bucket}</div>)}</Td>
                    <Td className="font-mono text-xs text-ink-faint" ><span title={e.hash}>{e.hash.slice(0, 12)}</span></Td>
                  </tr>
                );
              })}
            </Table></div>
          )}
        </div>
      </div>
    </>
  );
}
