"use client";
import { useState } from "react";
import { Send } from "lucide-react";
import { Avatar, Guard, Money, PageHead, Section, Status, Table, Td, Empty, when, Tabs } from "@/components/ui";
import { BarChart, DataTable, Kpi } from "@/components/data";
import { useAction, usePlatform, useToast } from "@/components/providers";
import { explorerTxUrl, fmt, randomHex, type Settings } from "@/lib/engine";

const DEFAULT_SETTINGS_STREAKS = [{ day: 3, usdt: 0.05 }, { day: 7, usdt: 0.15 }, { day: 14, usdt: 0.35 }, { day: 30, usdt: 1 }];

export default function AdminPage() {
  return <Guard roles={["ADMIN"]}><Admin /></Guard>;
}

type Tab = "overview" | "deposits" | "withdrawals" | "kyc" | "campaigns" | "fraud" | "users" | "ledger" | "messages" | "settings";

function Admin() {
  const { p } = usePlatform();
  const L = p.adminLists();
  const [tab, setTab] = useState<Tab>("overview");
  const c = {
    deposits: L.deposits.filter((d) => d.status === "PENDING").length,
    withdrawals: L.withdrawals.filter((w) => w.status === "PENDING").length,
    kyc: L.kyc.filter((k) => k.status === "PENDING").length,
    campaigns: L.campaigns.filter((x) => x.status === "PENDING_REVIEW").length,
    fraud: L.fraud.filter((f) => f.status === "OPEN").length,
  };
  return (
    <>
      <PageHead title="Operations" lead="Verify money in and out, review people and campaigns, and keep the ledger honest." />
      <Tabs value={tab} onChange={setTab} tabs={[
        { id: "overview", label: "Overview" }, { id: "deposits", label: "Deposits", count: c.deposits },
        { id: "withdrawals", label: "Withdrawals", count: c.withdrawals }, { id: "kyc", label: "Identity", count: c.kyc },
        { id: "campaigns", label: "Campaigns", count: c.campaigns }, { id: "fraud", label: "Fraud", count: c.fraud },
        { id: "users", label: "Users" }, { id: "ledger", label: "Ledger" }, { id: "messages", label: "Messages" }, { id: "settings", label: "Settings" },
      ]} />
      {tab === "overview" && <Overview />}
      {tab === "deposits" && <Deposits rows={L.deposits} />}
      {tab === "withdrawals" && <Withdrawals rows={L.withdrawals} />}
      {tab === "kyc" && <Kyc rows={L.kyc} />}
      {tab === "campaigns" && <Campaigns rows={L.campaigns} />}
      {tab === "fraud" && <Fraud rows={L.fraud} />}
      {tab === "users" && <Users rows={L.users} />}
      {tab === "ledger" && <Ledger rows={L.ledger} />}
      {tab === "messages" && <Messages />}
      {tab === "settings" && <SettingsForm />}
    </>
  );
}

type Lists = ReturnType<ReturnType<typeof usePlatform>["p"]["adminLists"]>;

function Overview() {
  const { p, user } = usePlatform();
  const { run, busy } = useAction();
  const s = p.solvency();
  const [check, setCheck] = useState<Awaited<ReturnType<typeof p.verifyLedger>> | null>(null);
  const L = p.adminLists();
  const k = p.adminKpis();
  const series = p.platformSeries(14);
  return (
    <div className="space-y-8">
      <dl className="panel grid grid-cols-2 divide-line md:grid-cols-4 lg:grid-cols-6 md:divide-x">
        <Kpi label="Viewers" value={k.users} hint={`${k.signups7d} new accounts this week`} />
        <Kpi label="Advertisers" value={k.advertisers} hint={`${k.activeCampaigns} live campaigns`} />
        <Kpi label="Views today" value={k.viewsToday} hint={`${k.activeToday} active viewers`} />
        <Kpi label="Active (7 days)" value={k.active7d} hint="Viewers with a verified view" />
        <Kpi label="Verification rate" value={`${Math.round(k.validRate * 100)}%`} hint="Verified ÷ all finished views" tone={k.validRate < 0.8 ? "text-pending" : "text-proof"} />
        <Kpi label="Pending reviews" value={L.deposits.filter((d) => d.status === "PENDING").length + L.withdrawals.filter((w) => w.status === "PENDING").length + L.kyc.filter((x) => x.status === "PENDING").length + L.campaigns.filter((x) => x.status === "PENDING_REVIEW").length} hint="Across all queues" />
      </dl>

      <div className="grid gap-8 lg:grid-cols-2">
        <Section title="Activity">
          <BarChart title="Verified views and sign-ups per day" days={series.map((d) => d.day)}
            series={[{ label: "Views", color: "var(--color-cobalt)", values: series.map((d) => d.views) }, { label: "Sign-ups", color: "var(--color-pending)", values: series.map((d) => d.signups) }]} />
        </Section>
        <Section title="Revenue">
          <BarChart title="Platform revenue and fees per day (USDT)" days={series.map((d) => d.day)} format={(n) => fmt(n, 2)}
            series={[{ label: "Revenue", color: "var(--color-proof)", values: series.map((d) => d.revenue) }]} />
        </Section>
      </div>

      <div className={`panel border-l-4 p-6 ${s.solvent ? "border-l-proof" : "border-l-alert"}`}>
        <div className="flex flex-col gap-6 md:flex-row md:items-center">
          <div className="md:w-56">
            <div className="text-sm text-ink-soft">Reserve coverage</div>
            <div className={`display num text-5xl font-bold ${s.solvent ? "text-proof" : "text-alert"}`}>{Number.isFinite(s.ratio) ? s.ratio.toFixed(3) : "∞"}×</div>
            <div className="text-sm text-ink-soft">{s.solvent ? "Every obligation is covered" : "Payouts are blocked by the circuit breaker"}</div>
          </div>
          <dl className="grid flex-1 grid-cols-2 gap-4 md:grid-cols-4">
            <div><dt className="text-sm text-ink-soft">USDT held</dt><dd className="font-semibold"><Money m={s.reserves} digits={2} /></dd></div>
            <div><dt className="text-sm text-ink-soft">Owed to viewers</dt><dd className="font-semibold"><Money m={s.userRewards} digits={2} /></dd></div>
            <div><dt className="text-sm text-ink-soft">Campaign escrow</dt><dd className="font-semibold"><Money m={s.escrow} digits={2} /></dd></div>
            <div><dt className="text-sm text-ink-soft">Advertiser balances</dt><dd className="font-semibold"><Money m={s.advertiser} digits={2} /></dd></div>
            <div><dt className="text-sm text-ink-soft">Deposits verified</dt><dd className="font-semibold"><Money m={s.deposited} digits={2} /></dd></div>
            <div><dt className="text-sm text-ink-soft">Paid out</dt><dd className="font-semibold"><Money m={s.paidOut} digits={2} /></dd></div>
            <div><dt className="text-sm text-ink-soft">Platform revenue</dt><dd className="font-semibold"><Money m={s.revenue} digits={2} /></dd></div>
            <div><dt className="text-sm text-ink-soft">Withdrawal fees</dt><dd className="font-semibold"><Money m={s.fees} digits={2} /></dd></div>
          </dl>
        </div>
      </div>

      <div className="grid gap-8 lg:grid-cols-2">
        <Section title="Ledger audit" aside={<button className="btn btn-ink" disabled={busy} onClick={() => run(async () => setCheck(await p.verifyLedger()))}>Verify now</button>}>
          {!check ? <p className="text-sm text-ink-soft">Recomputes every hash in the chain, checks each entry balances to zero, and reconciles every wallet against its reward and withdrawal records.</p> : (
            <div className="text-sm">
              <p className={check.ok ? "font-semibold text-proof" : "font-semibold text-alert"}>
                {check.ok ? "Ledger verified." : `${check.problems.length} problem${check.problems.length > 1 ? "s" : ""} found.`}
              </p>
              <p className="num text-ink-soft">{check.entries} entries, {check.walletsChecked} wallets, net sum {check.netSum}.</p>
              {check.problems.length > 0 && <ul className="mt-2 list-disc pl-5 text-alert">{check.problems.slice(0, 10).map((x) => <li key={x}>{x}</li>)}</ul>}
            </div>
          )}
        </Section>
        <Section title="Demo clock">
          <p className="text-sm text-ink-soft">Move this workspace&apos;s clock forward to see pending rewards clear and plans expire. Clock is {Math.round(p.raw().clockOffsetMs / 3_600_000)}h ahead of real time.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {[1, 24, 48].map((h) => <button key={h} className="btn btn-ghost" disabled={busy} onClick={() => run(() => p.timeTravel(user!.id, h), `Clock moved forward ${h}h`)}>+{h} hours</button>)}
            <button className="btn btn-ghost" onClick={() => { const blob = new Blob([p.exportJSON()], { type: "application/json" }); const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "viewproof-export.json"; a.click(); }}>Export data</button>
          </div>
        </Section>
      </div>

      <Section title="Recent activity">
        {L.audit.length === 0 ? <Empty>No admin actions yet.</Empty> : (
          <Table head={["When", "Who", "Action", "Detail"]}>
            {L.audit.slice(0, 15).map((a) => <tr key={a.id}><Td className="text-ink-soft">{when(a.createdAt)}</Td><Td>@{a.who}</Td><Td>{a.action.toLowerCase().replace(/_/g, " ")}</Td><Td className="text-ink-soft">{a.detail ?? a.target ?? ""}</Td></tr>)}
          </Table>
        )}
      </Section>
    </div>
  );
}

function Deposits({ rows }: { rows: Lists["deposits"] }) {
  const { p, user } = usePlatform();
  const { run, busy } = useAction();
  const [note, setNote] = useState<Record<string, string>>({});
  const pending = rows.filter((d) => d.status === "PENDING");
  return (
    <div className="space-y-8">
      <Section title="Waiting for on-chain check">
        {pending.length === 0 ? <Empty>No deposits to verify.</Empty> : (
          <ul className="divide-y divide-line">
            {pending.map((d) => (
              <li key={d.id} className="flex flex-col gap-3 py-4 md:flex-row md:items-center">
                <div className="flex-1">
                  <div className="font-semibold"><Money m={d.amountMicro} digits={2} /> on {d.network} from @{d.who}</div>
                  <a className="break-all font-mono text-xs text-cobalt hover:underline" href={explorerTxUrl(d.network, d.txHash!)} target="_blank" rel="noreferrer">{d.txHash}</a>
                </div>
                <input className="field md:w-56" placeholder="Note (optional)" value={note[d.id] ?? ""} onChange={(e) => setNote({ ...note, [d.id]: e.target.value })} />
                <div className="flex gap-2">
                  <button className="btn btn-proof" disabled={busy} onClick={() => run(() => p.reviewDeposit(user!.id, d.id, true, note[d.id] ?? ""), "Deposit credited")}>Credit</button>
                  <button className="btn btn-danger" disabled={busy} onClick={() => run(() => p.reviewDeposit(user!.id, d.id, false, note[d.id] || "Transaction not found on-chain"), "Deposit rejected")}>Reject</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Section>
      <History name="deposits" rows={rows.map((d) => ({ id: d.id, when: d.createdAt, who: d.who, amt: d.amountMicro, net: d.network, status: d.status, tx: d.txHash }))} />
    </div>
  );
}

function History({ rows, name }: { rows: { id: string; when: number; who: string; amt: number; net: string; status: string; tx?: string }[]; name: string }) {
  return (
    <Section title="All">
      <DataTable rows={rows} rowKey={(r) => r.id} csv={`viewproof-${name}`} initialSort={{ key: "when", dir: "desc" }}
        filters={[{ label: "All statuses", test: () => true }, ...[...new Set(rows.map((r) => r.status))].map((st) => ({ label: st.toLowerCase().replace(/_/g, " "), test: (r: { status: string }) => r.status === st }))]}
        columns={[
          { key: "when", label: "When", value: (r) => new Date(r.when).toISOString(), render: (r) => <span className="text-ink-soft">{when(r.when)}</span> },
          { key: "who", label: "User", value: (r) => r.who, render: (r) => <>@{r.who}</> },
          { key: "amt", label: "Amount (USDT)", value: (r) => r.amt / 1e6, render: (r) => <Money m={r.amt} /> },
          { key: "net", label: "Network", value: (r) => r.net },
          { key: "status", label: "Status", value: (r) => r.status, render: (r) => <Status s={r.status} /> },
          { key: "tx", label: "Transaction", value: (r) => r.tx ?? "", render: (r) => r.tx ? <span className="font-mono text-xs text-ink-faint" title={r.tx}>{r.tx.slice(0, 12)}…</span> : <span className="text-ink-faint">—</span> },
        ]} />
    </Section>
  );
}

function Withdrawals({ rows }: { rows: Lists["withdrawals"] }) {
  const { p, user } = usePlatform();
  const { run, busy } = useAction();
  const [tx, setTx] = useState<Record<string, string>>({});
  const pending = rows.filter((w) => w.status === "PENDING");
  return (
    <div className="space-y-8">
      <Section title="Waiting for payout">
        <p className="mb-4 text-sm text-ink-soft">Send the net amount from the treasury wallet, then paste the transaction hash here to close the request.</p>
        {pending.length === 0 ? <Empty>No withdrawals waiting.</Empty> : (
          <ul className="divide-y divide-line">
            {pending.map((w) => (
              <li key={w.id} className="flex flex-col gap-3 py-4 lg:flex-row lg:items-center">
                <div className="flex-1">
                  <div className="font-semibold">Send <Money m={w.netMicro} /> on {w.network} to @{w.who}</div>
                  <div className="break-all font-mono text-xs text-ink-soft">{w.address}</div>
                  <div className="text-xs text-ink-faint">Requested {fmt(w.amountMicro)}, fee {fmt(w.feeMicro)}</div>
                </div>
                <div className="flex gap-2 lg:w-[420px]">
                  <input className="field font-mono text-xs" placeholder="Payout tx hash" value={tx[w.id] ?? ""} onChange={(e) => setTx({ ...tx, [w.id]: e.target.value })} />
                  <button className="btn btn-ghost !px-2 text-xs" title="Fill a fake hash for the demo" onClick={() => setTx({ ...tx, [w.id]: (w.network === "TRC-20" ? "" : "0x") + randomHex(32) })}>Demo</button>
                </div>
                <div className="flex gap-2">
                  <button className="btn btn-proof" disabled={busy} onClick={() => run(() => p.reviewWithdrawal(user!.id, w.id, { approve: true, txHash: tx[w.id] ?? "" }), "Payout recorded")}>Mark sent</button>
                  <button className="btn btn-danger" disabled={busy} onClick={() => { const reason = prompt("Why is this withdrawal rejected? The user will see this."); if (reason) run(() => p.reviewWithdrawal(user!.id, w.id, { approve: false, reason }), "Withdrawal rejected, funds returned"); }}>Reject</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Section>
      <History name="withdrawals" rows={rows.map((w) => ({ id: w.id, when: w.createdAt, who: w.who, amt: w.netMicro, net: w.network, status: w.status, tx: w.txHash }))} />
    </div>
  );
}

/** Run a review for each selected row, one at a time, and report how many succeeded. */
function useBulk() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const go = async <T,>(rows: T[], fn: (r: T) => Promise<unknown>, verb: string, done: () => void) => {
    setBusy(true);
    let ok = 0;
    const errors: string[] = [];
    for (const r of rows) {
      try { await fn(r); ok++; } catch (e) { errors.push(e instanceof Error ? e.message : String(e)); }
    }
    setBusy(false);
    done();
    if (ok) toast("ok", `${verb} ${ok} item${ok > 1 ? "s" : ""}`);
    if (errors.length) toast("err", `${errors.length} failed: ${errors[0]}`);
  };
  return { go, busy };
}

function Kyc({ rows }: { rows: Lists["kyc"] }) {
  const { p, user } = usePlatform();
  const { run, busy } = useAction();
  const bulk = useBulk();
  return (
    <Section title="Identity submissions">
      <DataTable rows={rows} rowKey={(k) => k.id} csv="viewproof-identity" empty="No submissions." initialSort={{ key: "when", dir: "desc" }}
        filters={[{ label: "Pending", test: (k) => k.status === "PENDING" }, { label: "All", test: () => true }, { label: "Approved", test: (k) => k.status === "APPROVED" }, { label: "Rejected", test: (k) => k.status === "REJECTED" }]}
        selectable={(k) => k.status === "PENDING"}
        bulk={(sel, clear) => (
          <>
            <button className="btn btn-proof !px-2 !py-1 text-xs" disabled={bulk.busy} onClick={() => bulk.go(sel, (k) => p.reviewKyc(user!.id, k.id, true, ""), "Approved", clear)}>Approve selected</button>
            <button className="btn btn-danger !px-2 !py-1 text-xs" disabled={bulk.busy} onClick={() => { const r = prompt("Reason shown to each user:"); if (r) bulk.go(sel, (k) => p.reviewKyc(user!.id, k.id, false, r), "Rejected", clear); }}>Reject selected</button>
          </>
        )}
        columns={[
          { key: "when", label: "Submitted", value: (k) => new Date(k.createdAt).toISOString(), render: (k) => <span className="text-ink-soft">{when(k.createdAt)}</span> },
          { key: "who", label: "User", value: (k) => k.who, render: (k) => <>@{k.who}</> },
          { key: "name", label: "Legal name", value: (k) => k.legalName, render: (k) => <>{k.legalName}<div className="text-xs text-ink-faint">{k.country}</div></> },
          { key: "doc", label: "Document", value: (k) => `${k.documentType.toLowerCase().replace("_", " ")} ending ${k.documentLast4}` },
          { key: "status", label: "Status", value: (k) => k.status, render: (k) => <Status s={k.status} /> },
          { key: "act", label: "", noCsv: true, render: (k) => k.status === "PENDING" && (
            <div className="flex gap-1 whitespace-nowrap">
              <button className="btn btn-proof !px-2 !py-1 text-xs" disabled={busy} onClick={() => run(() => p.reviewKyc(user!.id, k.id, true, ""), "Approved")}>Approve</button>
              <button className="btn btn-danger !px-2 !py-1 text-xs" disabled={busy} onClick={() => { const r = prompt("Reason shown to the user:"); if (r) run(() => p.reviewKyc(user!.id, k.id, false, r), "Rejected"); }}>Reject</button>
            </div>
          ) },
        ]} />
    </Section>
  );
}

function Campaigns({ rows }: { rows: Lists["campaigns"] }) {
  const { p, user } = usePlatform();
  const { run, busy } = useAction();
  const bulk = useBulk();
  return (
    <Section title="Campaigns">
      <DataTable rows={rows} rowKey={(c) => c.id} csv="viewproof-campaigns-all" initialSort={{ key: "created", dir: "desc" }}
        filters={[
          { label: "All campaigns", test: () => true }, { label: "Needs review", test: (c) => c.status === "PENDING_REVIEW" },
          { label: "Running", test: (c) => c.status === "ACTIVE" }, { label: "Paused", test: (c) => c.status === "PAUSED" },
          { label: "Finished", test: (c) => ["COMPLETED", "CANCELLED", "REJECTED"].includes(c.status) },
        ]}
        selectable={(c) => c.status === "PENDING_REVIEW" || c.status === "ACTIVE"}
        bulk={(sel, clear) => (
          <>
            <button className="btn btn-proof !px-2 !py-1 text-xs" disabled={bulk.busy} onClick={() => bulk.go(sel.filter((c) => c.status === "PENDING_REVIEW"), (c) => p.reviewCampaign(user!.id, c.id, true, ""), "Approved", clear)}>Approve selected</button>
            <button className="btn btn-ghost !px-2 !py-1 text-xs" disabled={bulk.busy} onClick={() => bulk.go(sel.filter((c) => c.status === "ACTIVE"), (c) => p.setCampaignStatus(user!.id, c.id, "PAUSED"), "Paused", clear)}>Pause selected</button>
          </>
        )}
        columns={[
          { key: "title", label: "Campaign", value: (c) => c.title, render: (c) => <><div className="font-medium">{c.title}</div><div className="text-xs text-ink-soft">{c.headline}</div><a href={c.targetUrl} target="_blank" rel="noreferrer" className="text-xs text-cobalt hover:underline">{c.targetUrl}</a></> },
          { key: "who", label: "Advertiser", value: (c) => c.who, render: (c) => <>@{c.who}</> },
          { key: "cpv", label: "CPV (USDT)", value: (c) => c.cpvMicro / 1e6, render: (c) => <Money m={c.cpvMicro} /> },
          { key: "escrow", label: "Escrow (USDT)", value: (c) => c.escrow / 1e6, render: (c) => <Money m={c.escrow} digits={2} /> },
          { key: "views", label: "Views", value: (c) => c.validViews, render: (c) => <span className="num">{c.validViews}</span> },
          { key: "status", label: "Status", value: (c) => c.status, render: (c) => <Status s={c.status} /> },
          { key: "created", label: "Created", value: (c) => new Date(c.createdAt).toISOString().slice(0, 10), render: (c) => <span className="text-ink-soft">{new Date(c.createdAt).toLocaleDateString()}</span> },
          { key: "act", label: "", noCsv: true, render: (c) => (
            <div className="flex gap-1 whitespace-nowrap">
              {c.status === "PENDING_REVIEW" && (<>
                <button className="btn btn-proof !px-2 !py-1 text-xs" disabled={busy} onClick={() => run(() => p.reviewCampaign(user!.id, c.id, true, ""), "Campaign live")}>Approve</button>
                <button className="btn btn-danger !px-2 !py-1 text-xs" disabled={busy} onClick={() => { const r = prompt("Reason shown to the advertiser:"); if (r) run(() => p.reviewCampaign(user!.id, c.id, false, r), "Rejected, budget refunded"); }}>Reject</button>
              </>)}
              {c.status === "ACTIVE" && <button className="btn btn-ghost !px-2 !py-1 text-xs" disabled={busy} onClick={() => run(() => p.setCampaignStatus(user!.id, c.id, "PAUSED"), "Paused")}>Pause</button>}
              {c.status === "PAUSED" && <button className="btn btn-ghost !px-2 !py-1 text-xs" disabled={busy} onClick={() => run(() => p.setCampaignStatus(user!.id, c.id, "ACTIVE"), "Resumed")}>Resume</button>}
            </div>
          ) },
        ]} />
    </Section>
  );
}

function Fraud({ rows }: { rows: Lists["fraud"] }) {
  const { p, user } = usePlatform();
  const { run, busy } = useAction();
  return (
    <Section title="Fraud flags">
      <p className="mb-4 text-sm text-ink-soft">Open flags with a risk score of 80 or more hold that user&apos;s pending rewards. Confirming voids pending rewards, returns them to the advertisers and suspends the account.</p>
      {rows.length === 0 ? <Empty>No flags raised.</Empty> : (
        <Table head={["Raised", "User", "Signal", "Risk", "Status", ""]}>
          {rows.map((f) => (
            <tr key={f.id}>
              <Td className="text-ink-soft">{when(f.createdAt)}</Td><Td>@{f.who}</Td><Td>{f.kind.toLowerCase().replace(/_/g, " ")}<div className="text-xs text-ink-soft">{f.detail}</div></Td>
              <Td className={`num font-semibold ${f.riskScore >= 80 ? "text-alert" : "text-pending"}`}>{f.riskScore}</Td><Td><Status s={f.status} /></Td>
              <Td className="whitespace-nowrap">{f.status === "OPEN" && (<>
                <button className="btn btn-ghost !px-2 !py-1 text-xs" disabled={busy} onClick={() => run(() => p.resolveFraud(user!.id, f.id, false), "Dismissed")}>Dismiss</button>
                <button className="btn btn-danger ml-1 !px-2 !py-1 text-xs" disabled={busy} onClick={() => confirm(`Confirm fraud for @${f.who}? Their pending rewards are voided and the account is suspended.`) && run(() => p.resolveFraud(user!.id, f.id, true), "Confirmed and suspended")}>Confirm</button>
              </>)}</Td>
            </tr>
          ))}
        </Table>
      )}
    </Section>
  );
}

function Users({ rows }: { rows: Lists["users"] }) {
  const { p, user } = usePlatform();
  const { run, busy } = useAction();
  const bulk = useBulk();
  return (
    <Section title={`${rows.length} accounts`}>
      <DataTable rows={rows} rowKey={(u) => u.id} csv="viewproof-users" searchPlaceholder="Search name, username, email…" initialSort={{ key: "joined", dir: "desc" }}
        filters={[
          { label: "Everyone", test: () => true }, { label: "Viewers", test: (u) => u.role === "USER" }, { label: "Advertisers", test: (u) => u.role === "ADVERTISER" },
          { label: "Admins", test: (u) => u.role === "ADMIN" }, { label: "Suspended", test: (u) => u.status === "SUSPENDED" }, { label: "Unverified email", test: (u) => u.status === "PENDING_VERIFICATION" },
        ]}
        selectable={(u) => u.id !== user!.id && (u.status === "ACTIVE" || u.status === "SUSPENDED")}
        bulk={(sel, clear) => (
          <>
            <button className="btn btn-danger !px-2 !py-1 text-xs" disabled={bulk.busy} onClick={() => confirm(`Suspend ${sel.length} account(s)?`) && bulk.go(sel.filter((u) => u.status === "ACTIVE"), (u) => p.setUserStatus(user!.id, u.id, "SUSPENDED"), "Suspended", clear)}>Suspend selected</button>
            <button className="btn btn-ghost !px-2 !py-1 text-xs" disabled={bulk.busy} onClick={() => bulk.go(sel.filter((u) => u.status === "SUSPENDED"), (u) => p.setUserStatus(user!.id, u.id, "ACTIVE"), "Reactivated", clear)}>Reactivate selected</button>
          </>
        )}
        columns={[
          { key: "user", label: "User", value: (u) => `${u.username} ${u.name} ${u.email}`, render: (u) => <div className="flex items-center gap-2"><Avatar user={u} size={28} /><div>@{u.username}<div className="text-xs text-ink-soft">{u.email}</div></div></div> },
          { key: "role", label: "Role", value: (u) => u.role.toLowerCase() },
          { key: "plan", label: "Plan", value: (u) => u.tier },
          { key: "kyc", label: "Identity", value: (u) => u.kycStatus, render: (u) => <Status s={u.kycStatus} /> },
          { key: "avail", label: "Available (USDT)", value: (u) => (u.role === "ADVERTISER" ? u.balance.adBalance : u.balance.available) / 1e6, render: (u) => <Money m={u.role === "ADVERTISER" ? u.balance.adBalance : u.balance.available} /> },
          { key: "pending", label: "Pending (USDT)", value: (u) => u.balance.pending / 1e6, render: (u) => <Money m={u.balance.pending} /> },
          { key: "status", label: "Status", value: (u) => u.status, render: (u) => <Status s={u.status} /> },
          { key: "joined", label: "Joined", value: (u) => new Date(u.createdAt).toISOString().slice(0, 10), render: (u) => <span className="text-ink-soft">{new Date(u.createdAt).toLocaleDateString()}</span> },
          { key: "act", label: "", noCsv: true, render: (u) => u.id !== user!.id && (u.status === "ACTIVE"
            ? <button className="btn btn-danger !px-2 !py-1 text-xs" disabled={busy} onClick={() => run(() => p.setUserStatus(user!.id, u.id, "SUSPENDED"), "Suspended")}>Suspend</button>
            : u.status === "SUSPENDED" && <button className="btn btn-ghost !px-2 !py-1 text-xs" disabled={busy} onClick={() => run(() => p.setUserStatus(user!.id, u.id, "ACTIVE"), "Reactivated")}>Reactivate</button>) },
        ]} />
    </Section>
  );
}

function Ledger({ rows }: { rows: Lists["ledger"] }) {
  const { p } = usePlatform();
  const name = (acct: string) => {
    const [kind, id] = acct.split(":");
    if (kind === "user") return "@" + (p.raw().users.find((u) => u.id === id)?.username ?? id);
    if (kind === "campaign") return "escrow: " + (p.raw().campaigns.find((c) => c.id === id)?.title ?? id);
    return acct;
  };
  const postings = (e: Lists["ledger"][number]) => e.postings.map((x) => `${x.delta > 0 ? "+" : "-"}${fmt(Math.abs(x.delta))} ${name(x.account)} (${x.bucket})`).join("; ");
  const types = [...new Set(rows.map((e) => e.type))];
  return (
    <Section title={`${rows.length} entries`}>
      <DataTable rows={rows} rowKey={(e) => e.id} csv="viewproof-ledger" searchPlaceholder="Search descriptions, accounts, hashes…" initialSort={{ key: "seq", dir: "desc" }} pageSize={50}
        filters={[{ label: "All entry types", test: () => true }, ...types.map((t) => ({ label: t.toLowerCase().replace(/_/g, " "), test: (e: { type: string }) => e.type === t }))]}
        columns={[
          { key: "seq", label: "#", value: (e) => e.seq, render: (e) => <span className="num text-ink-faint">{e.seq}</span> },
          { key: "entry", label: "Entry", value: (e) => `${e.type} ${e.description}`, render: (e) => <><div className="font-medium">{e.type.toLowerCase().replace(/_/g, " ")}</div><div className="text-xs text-ink-soft">{e.description}</div><div className="text-xs text-ink-faint">{when(e.createdAt)}</div></> },
          { key: "when", label: "Time", value: (e) => new Date(e.createdAt).toISOString(), render: (e) => <span className="text-xs text-ink-soft">{when(e.createdAt)}</span> },
          { key: "postings", label: "Postings", value: postings, sortable: false, render: (e) => <div className="num text-xs">{e.postings.map((x, i) => <div key={i} className={x.delta > 0 ? "text-proof" : "text-ink-soft"}>{x.delta > 0 ? "+" : "−"}{fmt(Math.abs(x.delta))} {name(x.account)} ({x.bucket})</div>)}</div> },
          { key: "hash", label: "Hash", value: (e) => e.hash, sortable: false, render: (e) => <div className="font-mono text-xs text-ink-faint"><div title={e.hash}>{e.hash.slice(0, 16)}</div><div title={e.prevHash}>prev {e.prevHash.slice(0, 8)}</div></div> },
        ]} />
    </Section>
  );
}

function Messages() {
  const { p, user } = usePlatform();
  const { run, busy } = useAction();
  const toast = useToast();
  const [b, setB] = useState({ title: "", body: "", audience: "ALL" as "ALL" | "USER" | "ADVERTISER" });
  const [ann, setAnn] = useState(p.settings.announcement ?? "");
  return (
    <div className="grid gap-8 lg:grid-cols-2">
      <Section title="Send a notification">
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); run(async () => { const n = await p.broadcast(user!.id, b); setB({ ...b, title: "", body: "" }); return n; }).then((n) => { if (n !== undefined) toast("ok", `Sent to ${n} account${n === 1 ? "" : "s"}`); }); }}>
          <div><label className="label" htmlFor="ba">Send to</label>
            <select id="ba" className="field" value={b.audience} onChange={(e) => setB({ ...b, audience: e.target.value as typeof b.audience })}>
              <option value="ALL">Everyone</option><option value="USER">Viewers</option><option value="ADVERTISER">Advertisers</option>
            </select></div>
          <div><label className="label" htmlFor="bt">Title</label><input id="bt" className="field" required maxLength={80} value={b.title} onChange={(e) => setB({ ...b, title: e.target.value })} /></div>
          <div><label className="label" htmlFor="bb">Message</label><textarea id="bb" className="field" rows={4} required maxLength={500} value={b.body} onChange={(e) => setB({ ...b, body: e.target.value })} /></div>
          <button className="btn btn-ink" disabled={busy}><Send size={15} />Send</button>
        </form>
      </Section>
      <Section title="Site announcement">
        <p className="mb-3 text-sm text-ink-soft">Shown in a banner at the top of every page for everyone, including visitors who aren&apos;t logged in. Leave empty to hide.</p>
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); run(() => p.updateSettings(user!.id, { announcement: ann.trim() }), ann.trim() ? "Announcement published" : "Announcement removed"); }}>
          <textarea className="field" rows={3} maxLength={200} value={ann} onChange={(e) => setAnn(e.target.value)} aria-label="Announcement text" placeholder="e.g. Withdrawals are processed within 24 hours this week." />
          <div className="flex gap-2">
            <button className="btn btn-ink" disabled={busy}>Publish</button>
            {p.settings.announcement && <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => { setAnn(""); run(() => p.updateSettings(user!.id, { announcement: "" }), "Announcement removed"); }}>Remove</button>}
          </div>
        </form>
      </Section>
    </div>
  );
}

function SettingsForm() {
  const { p, user } = usePlatform();
  const { run, busy } = useAction();
  const [s, setS] = useState<Settings>(() => ({ streakBonuses: DEFAULT_SETTINGS_STREAKS, ...structuredClone(p.settings) }));
  const num = (k: keyof Settings, label: string, step = 1) => (
    <div><label className="label" htmlFor={k}>{label}</label><input id={k} type="number" step={step} className="field num" value={s[k] as number} onChange={(e) => setS({ ...s, [k]: Number(e.target.value) })} /></div>
  );
  return (
    <form className="space-y-8" onSubmit={(e) => { e.preventDefault(); run(() => p.updateSettings(user!.id, s), "Settings saved"); }}>
      <DatabasePanel />
      <Section title="Revenue split per view">
        <div className="grid gap-4 md:grid-cols-3">{num("userRewardPercent", "Viewer share %")}{num("level1Percent", "Inviter share %", 0.5)}{num("level2Percent", "Second-level share %", 0.5)}</div>
        <p className="mt-2 text-sm text-ink-soft">Platform keeps {100 - s.userRewardPercent - s.level1Percent - s.level2Percent}%.</p>
      </Section>
      <Section title="Rules">
        <div className="grid gap-4 md:grid-cols-3">
          {num("reviewWindowHours", "Review window (hours)")}{num("minWithdrawalUsdt", "Minimum withdrawal (USDT)")}{num("minCpvUsdt", "Minimum CPV (USDT)", 0.005)}
          {num("minDurationSeconds", "Shortest ad (s)")}{num("maxDurationSeconds", "Longest ad (s)")}
        </div>
        <div className="mt-4 space-y-2 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" checked={s.campaignsRequireReview} onChange={(e) => setS({ ...s, campaignsRequireReview: e.target.checked })} />New campaigns need admin approval</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={s.solvencyBreaker} onChange={(e) => setS({ ...s, solvencyBreaker: e.target.checked })} />Block payouts that reserves can&apos;t cover</label>
        </div>
      </Section>
      <Section title="Streak bonuses">
        <p className="mb-3 text-sm text-ink-soft">Paid from platform revenue when a viewer reaches a day count in a row. Set an amount to 0 to switch a milestone off. Bonuses are only paid while revenue covers them.</p>
        <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-4">
          {(s.streakBonuses ?? []).map((b, i) => (
            <div key={i}>
              <label className="label" htmlFor={`sb${i}`}>Day {b.day} bonus (USDT)</label>
              <input id={`sb${i}`} type="number" min={0} step="0.01" className="field num" value={b.usdt}
                onChange={(e) => setS({ ...s, streakBonuses: (s.streakBonuses ?? []).map((x, j) => (j === i ? { ...x, usdt: Math.max(0, Number(e.target.value)) } : x)) })} />
            </div>
          ))}
        </div>
      </Section>
      <Section title="Treasury deposit addresses">
        <div className="space-y-3">
          {(Object.keys(s.depositAddresses) as (keyof Settings["depositAddresses"])[]).map((n) => (
            <div key={n}><label className="label" htmlFor={n}>{n}</label><input id={n} className="field font-mono text-sm" value={s.depositAddresses[n]} onChange={(e) => setS({ ...s, depositAddresses: { ...s.depositAddresses, [n]: e.target.value } })} /></div>
          ))}
        </div>
      </Section>
      <button className="btn btn-ink" disabled={busy}>Save settings</button>
    </form>
  );
}

function DatabasePanel() {
  const { p } = usePlatform();
  const { run, busy } = useAction();
  const db = p.dbStatus();
  const tone = db.mode === "local" ? "NONE" : db.state === "ok" ? "ACTIVE" : db.state === "error" ? "REJECTED" : "PENDING";
  const label = db.mode === "local" ? "Browser only" : db.state === "ok" ? "Connected" : db.state === "error" ? "Error" : "Connecting";
  return (
    <Section title="Database" aside={<span className={`rounded-full px-2 py-0.5 text-xs font-medium ${
      tone === "ACTIVE" ? "bg-proof-tint text-proof" : tone === "REJECTED" ? "bg-alert-tint text-alert" : tone === "PENDING" ? "bg-pending-tint text-pending" : "bg-paper text-ink-soft"
    }`}>{label}</span>}>
      {db.mode === "cloud" ? (
        <div className="space-y-2 text-sm">
          <p>Data is stored in a shared Supabase database at <span className="font-mono">{db.host}</span>, so every visitor sees the same workspace.</p>
          <p className="text-ink-soft">Revision <span className="num">{db.rev}</span>{db.lastSyncAt ? <> · last synced {new Date(db.lastSyncAt).toLocaleTimeString()}</> : null}</p>
          {db.error && <p className="text-alert">{db.error}</p>}
          <button type="button" className="btn" disabled={busy} onClick={() => run(() => p.sync(), "Synced with the database")}>Sync now</button>
        </div>
      ) : (
        <div className="space-y-2 text-sm">
          <p>No database is configured, so all data lives in <strong>this browser only</strong>. Other visitors and devices each get their own separate workspace.</p>
          <p className="text-ink-soft">
            To share one workspace between everyone, create a free Supabase project, run <span className="font-mono">supabase/schema.sql</span> in its SQL editor,
            then add the repository variables <span className="font-mono">SUPABASE_URL</span> and <span className="font-mono">SUPABASE_ANON_KEY</span> under
            GitHub → Settings → Secrets and variables → Actions → Variables and re-run the deploy workflow. Full steps are in the README.
          </p>
        </div>
      )}
    </Section>
  );
}
