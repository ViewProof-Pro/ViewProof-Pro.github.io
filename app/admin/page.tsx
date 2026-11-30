"use client";
import { useState } from "react";
import { Guard, Money, PageHead, Section, Status, Table, Td, Empty, when, Tabs } from "@/components/ui";
import { useAction, usePlatform } from "@/components/providers";
import { explorerTxUrl, fmt, randomHex, type Settings } from "@/lib/engine";

export default function AdminPage() {
  return <Guard roles={["ADMIN"]}><Admin /></Guard>;
}

type Tab = "overview" | "deposits" | "withdrawals" | "kyc" | "campaigns" | "fraud" | "users" | "ledger" | "settings";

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
        { id: "users", label: "Users" }, { id: "ledger", label: "Ledger" }, { id: "settings", label: "Settings" },
      ]} />
      {tab === "overview" && <Overview />}
      {tab === "deposits" && <Deposits rows={L.deposits} />}
      {tab === "withdrawals" && <Withdrawals rows={L.withdrawals} />}
      {tab === "kyc" && <Kyc rows={L.kyc} />}
      {tab === "campaigns" && <Campaigns rows={L.campaigns} />}
      {tab === "fraud" && <Fraud rows={L.fraud} />}
      {tab === "users" && <Users rows={L.users} />}
      {tab === "ledger" && <Ledger rows={L.ledger} />}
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
  return (
    <div className="space-y-8">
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
      <History rows={rows.map((d) => ({ id: d.id, when: d.createdAt, who: d.who, amt: d.amountMicro, net: d.network, status: d.status }))} />
    </div>
  );
}

function History({ rows }: { rows: { id: string; when: number; who: string; amt: number; net: string; status: string }[] }) {
  return (
    <Section title="All">
      <Table head={["When", "Who", "Amount", "Network", "Status"]}>
        {rows.map((r) => <tr key={r.id}><Td className="text-ink-soft">{when(r.when)}</Td><Td>@{r.who}</Td><Td><Money m={r.amt} /></Td><Td>{r.net}</Td><Td><Status s={r.status} /></Td></tr>)}
      </Table>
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
      <History rows={rows.map((w) => ({ id: w.id, when: w.createdAt, who: w.who, amt: w.netMicro, net: w.network, status: w.status }))} />
    </div>
  );
}

function Kyc({ rows }: { rows: Lists["kyc"] }) {
  const { p, user } = usePlatform();
  const { run, busy } = useAction();
  return (
    <Section title="Identity submissions">
      {rows.length === 0 ? <Empty>No submissions.</Empty> : (
        <Table head={["Submitted", "User", "Legal name", "Document", "Status", ""]}>
          {rows.map((k) => (
            <tr key={k.id}>
              <Td className="text-ink-soft">{when(k.createdAt)}</Td><Td>@{k.who}</Td><Td>{k.legalName}<div className="text-xs text-ink-faint">{k.country}</div></Td>
              <Td>{k.documentType.toLowerCase().replace("_", " ")} ending {k.documentLast4}</Td><Td><Status s={k.status} /></Td>
              <Td className="whitespace-nowrap">{k.status === "PENDING" && (<>
                <button className="btn btn-proof !px-2 !py-1 text-xs" disabled={busy} onClick={() => run(() => p.reviewKyc(user!.id, k.id, true, ""), "Approved")}>Approve</button>
                <button className="btn btn-danger ml-1 !px-2 !py-1 text-xs" disabled={busy} onClick={() => { const r = prompt("Reason shown to the user:"); if (r) run(() => p.reviewKyc(user!.id, k.id, false, r), "Rejected"); }}>Reject</button>
              </>)}</Td>
            </tr>
          ))}
        </Table>
      )}
    </Section>
  );
}

function Campaigns({ rows }: { rows: Lists["campaigns"] }) {
  const { p, user } = usePlatform();
  const { run, busy } = useAction();
  return (
    <Section title="All campaigns">
      <Table head={["Campaign", "Advertiser", "CPV", "Escrow", "Views", "Status", ""]}>
        {rows.map((c) => (
          <tr key={c.id}>
            <Td><div className="font-medium">{c.title}</div><div className="text-xs text-ink-soft">{c.headline}</div><a href={c.targetUrl} target="_blank" rel="noreferrer" className="text-xs text-cobalt hover:underline">{c.targetUrl}</a></Td>
            <Td>@{c.who}</Td><Td><Money m={c.cpvMicro} /></Td><Td><Money m={c.escrow} digits={2} /></Td><Td className="num">{c.validViews}</Td><Td><Status s={c.status} /></Td>
            <Td className="whitespace-nowrap">
              {c.status === "PENDING_REVIEW" && (<>
                <button className="btn btn-proof !px-2 !py-1 text-xs" disabled={busy} onClick={() => run(() => p.reviewCampaign(user!.id, c.id, true, ""), "Campaign live")}>Approve</button>
                <button className="btn btn-danger ml-1 !px-2 !py-1 text-xs" disabled={busy} onClick={() => { const r = prompt("Reason shown to the advertiser:"); if (r) run(() => p.reviewCampaign(user!.id, c.id, false, r), "Rejected, budget refunded"); }}>Reject</button>
              </>)}
              {c.status === "ACTIVE" && <button className="btn btn-ghost !px-2 !py-1 text-xs" disabled={busy} onClick={() => run(() => p.setCampaignStatus(user!.id, c.id, "PAUSED"), "Paused")}>Pause</button>}
            </Td>
          </tr>
        ))}
      </Table>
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
  return (
    <Section title={`${rows.length} accounts`}>
      <Table head={["User", "Role", "Plan", "Identity", "Available", "Pending", "Status", ""]}>
        {rows.map((u) => (
          <tr key={u.id}>
            <Td>@{u.username}<div className="text-xs text-ink-soft">{u.email}</div></Td><Td>{u.role.toLowerCase()}</Td><Td>{u.tier}</Td><Td><Status s={u.kycStatus} /></Td>
            <Td><Money m={u.role === "ADVERTISER" ? u.balance.adBalance : u.balance.available} /></Td><Td><Money m={u.balance.pending} /></Td><Td><Status s={u.status} /></Td>
            <Td>{u.id !== user!.id && (u.status === "ACTIVE"
              ? <button className="btn btn-danger !px-2 !py-1 text-xs" disabled={busy} onClick={() => run(() => p.setUserStatus(user!.id, u.id, "SUSPENDED"), "Suspended")}>Suspend</button>
              : u.status === "SUSPENDED" && <button className="btn btn-ghost !px-2 !py-1 text-xs" disabled={busy} onClick={() => run(() => p.setUserStatus(user!.id, u.id, "ACTIVE"), "Reactivated")}>Reactivate</button>)}</Td>
          </tr>
        ))}
      </Table>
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
  return (
    <Section title={`${rows.length} entries`}>
      <Table head={["#", "Entry", "Postings", "Hash"]}>
        {rows.slice(0, 200).map((e) => (
          <tr key={e.id}>
            <Td className="num text-ink-faint">{e.seq}</Td>
            <Td><div className="font-medium">{e.type.toLowerCase().replace(/_/g, " ")}</div><div className="text-xs text-ink-soft">{e.description}</div><div className="text-xs text-ink-faint">{when(e.createdAt)}</div></Td>
            <Td className="num text-xs">{e.postings.map((x, i) => <div key={i} className={x.delta > 0 ? "text-proof" : "text-ink-soft"}>{x.delta > 0 ? "+" : "−"}{fmt(Math.abs(x.delta))} {name(x.account)} ({x.bucket})</div>)}</Td>
            <Td className="font-mono text-xs text-ink-faint"><div title={e.hash}>{e.hash.slice(0, 16)}</div><div title={e.prevHash}>prev {e.prevHash.slice(0, 8)}</div></Td>
          </tr>
        ))}
      </Table>
    </Section>
  );
}

function SettingsForm() {
  const { p, user } = usePlatform();
  const { run, busy } = useAction();
  const [s, setS] = useState<Settings>(structuredClone(p.settings));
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
