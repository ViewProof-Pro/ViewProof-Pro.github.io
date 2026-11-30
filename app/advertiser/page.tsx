"use client";
import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { BarChart3, Pencil, X } from "lucide-react";
import { Guard, Money, PageHead, Section, Status, Table, Td, Empty, when, Tabs } from "@/components/ui";
import { BarChart, DataTable } from "@/components/data";
import { useAction, usePlatform } from "@/components/providers";
import { NETWORKS, fmt, type Deposit, type Network } from "@/lib/engine";

export default function AdvertiserPage() {
  return <Guard roles={["ADVERTISER"]}><Advertiser /></Guard>;
}

function Advertiser() {
  const { p, user } = usePlatform();
  const r = p.advertiserReport(user!.id);
  const [tab, setTab] = useState<"campaigns" | "new" | "funds">("campaigns");
  const campaigns = p.campaignsFor(user!.id);
  const spend = (() => {
    const all = campaigns.map((c) => p.campaignSeries(c.id, 14));
    return (all[0] ?? p.campaignSeries("", 14)).map((d, i) => ({ day: d.day, valid: all.reduce((s, x) => s + x[i].valid, 0), invalid: all.reduce((s, x) => s + x[i].invalid, 0) }));
  })();
  return (
    <>
      <PageHead title="Campaigns" lead="Fund your balance with USDT, escrow a budget per campaign, and pay only for views that pass verification." />
      <dl className="panel mb-8 grid grid-cols-2 md:grid-cols-5 md:divide-x divide-line">
        {[
          ["Ad balance", <Money key="a" m={r.balance} digits={2} />],
          ["In escrow", <Money key="b" m={r.escrowed} digits={2} />],
          ["Spent", <Money key="c" m={r.spent} digits={2} />],
          ["Verified views", <span key="d" className="num">{r.validViews}</span>],
          ["Rejected views", <span key="e" className="num">{r.invalidViews}</span>],
        ].map(([l, v]) => (
          <div key={l as string} className="p-5"><dt className="text-sm text-ink-soft">{l}</dt><dd className="display mt-1 text-2xl font-bold">{v}</dd></div>
        ))}
      </dl>
      <Section title="Delivery" className="mb-8">
        <BarChart title="Verified views across all campaigns, last 14 days" days={spend.map((d) => d.day)}
          series={[{ label: "Verified", color: "var(--color-proof)", values: spend.map((d) => d.valid) }, { label: "Rejected", color: "var(--color-alert)", values: spend.map((d) => d.invalid) }]} />
      </Section>
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "campaigns", label: "Your campaigns" }, { id: "new", label: "New campaign" }, { id: "funds", label: "Add funds" }]} />
      {tab === "campaigns" && <CampaignList campaigns={campaigns} onNew={() => setTab("new")} />}
      {tab === "new" && <NewCampaign balance={r.balance} onDone={() => setTab("campaigns")} onFund={() => setTab("funds")} />}
      {tab === "funds" && <Funds />}
    </>
  );
}

type Camp = ReturnType<ReturnType<typeof usePlatform>["p"]["campaignsFor"]>[number];

function CampaignList({ campaigns, onNew }: { campaigns: Camp[]; onNew: () => void }) {
  const { p, user } = usePlatform();
  const { run, busy } = useAction();
  const [open, setOpen] = useState<string | null>(null);
  if (!campaigns.length) return <Empty>No campaigns yet. <button className="text-cobalt hover:underline" onClick={onNew}>Create your first one</button>.</Empty>;
  const sel = campaigns.find((c) => c.id === open);
  return (
    <div className="space-y-6">
      {sel && <CampaignDetail c={sel} onClose={() => setOpen(null)} />}
      <DataTable rows={campaigns} rowKey={(c) => c.id} csv="viewproof-campaigns" searchPlaceholder="Search campaigns…"
        initialSort={{ key: "created", dir: "desc" }}
        filters={[
          { label: "All campaigns", test: () => true },
          { label: "Running", test: (c) => c.status === "ACTIVE" },
          { label: "Paused", test: (c) => c.status === "PAUSED" },
          { label: "In review", test: (c) => c.status === "PENDING_REVIEW" },
          { label: "Finished", test: (c) => ["COMPLETED", "CANCELLED", "REJECTED"].includes(c.status) },
        ]}
        columns={[
          { key: "title", label: "Campaign", value: (c) => c.title, render: (c) => (
            <div>
              <button className="flex items-center gap-2 text-left font-medium hover:underline" onClick={() => setOpen(c.id === open ? null : c.id)}>
                <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: c.brandColor }} />{c.title}
              </button>
              {c.rejectionReason && <div className="text-xs text-alert">Rejected: {c.rejectionReason}</div>}
            </div>
          ) },
          { key: "status", label: "Status", value: (c) => c.status, render: (c) => <Status s={c.status} /> },
          { key: "cpv", label: "CPV (USDT)", value: (c) => c.cpvMicro / 1e6, render: (c) => <Money m={c.cpvMicro} /> },
          { key: "spent", label: "Spent (USDT)", value: (c) => c.spentMicro / 1e6, render: (c) => {
            const used = c.budgetMicro ? (c.spentMicro / c.budgetMicro) * 100 : 0;
            return <><div className="num text-xs text-ink-soft">{fmt(c.spentMicro, 2)} / {fmt(c.budgetMicro, 2)}</div><div className="mt-1 h-1.5 w-28 rounded bg-line"><div className="h-full rounded bg-ink" style={{ width: `${used}%` }} /></div></>;
          } },
          { key: "budget", label: "Budget (USDT)", value: (c) => c.budgetMicro / 1e6, render: (c) => <Money m={c.budgetMicro} digits={2} /> },
          { key: "views", label: "Verified views", value: (c) => c.validViews, render: (c) => <span className="num">{c.validViews}<span className="text-ink-faint"> / {c.invalidViews} rejected</span></span> },
          { key: "created", label: "Created", value: (c) => new Date(c.createdAt).toISOString().slice(0, 10), render: (c) => <span className="text-ink-soft">{new Date(c.createdAt).toLocaleDateString()}</span> },
          { key: "actions", label: "", noCsv: true, sortable: false, render: (c) => (
            <div className="flex flex-wrap justify-end gap-1 whitespace-nowrap">
              <button className="btn btn-ghost !px-2 !py-1 text-xs" onClick={() => setOpen(c.id === open ? null : c.id)}><BarChart3 size={13} />Details</button>
              {c.status === "ACTIVE" && <button className="btn btn-ghost !px-2 !py-1 text-xs" disabled={busy} onClick={() => run(() => p.setCampaignStatus(user!.id, c.id, "PAUSED"), "Paused")}>Pause</button>}
              {c.status === "PAUSED" && <button className="btn btn-ghost !px-2 !py-1 text-xs" disabled={busy} onClick={() => run(() => p.setCampaignStatus(user!.id, c.id, "ACTIVE"), "Resumed")}>Resume</button>}
              {["ACTIVE", "PAUSED", "PENDING_REVIEW"].includes(c.status) && (
                <button className="btn btn-danger !px-2 !py-1 text-xs" disabled={busy} onClick={() => confirm("End this campaign? Unused budget returns to your ad balance.") && run(() => p.setCampaignStatus(user!.id, c.id, "CANCELLED"), "Campaign ended, budget returned")}>End</button>
              )}
            </div>
          ) },
        ]} />
    </div>
  );
}

function CampaignDetail({ c, onClose }: { c: Camp; onClose: () => void }) {
  const { p, user } = usePlatform();
  const { run, busy } = useAction();
  const series = p.campaignSeries(c.id, 14);
  const balance = p.userBalance(user!.id).adBalance;
  const [top, setTop] = useState(25);
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState({ headline: c.headline, body: c.body, brandColor: c.brandColor, targetUrl: c.targetUrl });
  const running = ["ACTIVE", "PAUSED", "PENDING_REVIEW"].includes(c.status);
  const total = c.validViews + c.invalidViews;
  const remaining = c.budgetMicro - c.spentMicro;
  return (
    <Section title={c.title} aside={<button className="rounded p-1 text-ink-soft hover:text-ink" aria-label="Close details" onClick={onClose}><X size={18} /></button>}>
      <dl className="mb-6 grid grid-cols-2 gap-4 text-sm md:grid-cols-5">
        <div><dt className="text-ink-soft">Status</dt><dd><Status s={c.status} /></dd></div>
        <div><dt className="text-ink-soft">Remaining budget</dt><dd className="font-semibold"><Money m={remaining} digits={2} /></dd></div>
        <div><dt className="text-ink-soft">Views left</dt><dd className="num font-semibold">{Math.floor(remaining / c.cpvMicro).toLocaleString()}</dd></div>
        <div><dt className="text-ink-soft">Verification rate</dt><dd className="num font-semibold">{total ? Math.round((c.validViews / total) * 100) : 100}%</dd></div>
        <div><dt className="text-ink-soft">Cost per verified view</dt><dd className="font-semibold"><Money m={c.cpvMicro} /></dd></div>
      </dl>
      <BarChart title="Views per day, last 14 days" days={series.map((d) => d.day)}
        series={[{ label: "Verified", color: "var(--color-proof)", values: series.map((d) => d.valid) }, { label: "Rejected", color: "var(--color-alert)", values: series.map((d) => d.invalid) }]} />
      {running && (
        <div className="mt-6 grid gap-6 border-t border-line pt-6 md:grid-cols-2">
          <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); run(() => p.topUpCampaign(user!.id, c.id, top), `Added ${top} USDT to the budget`); }}>
            <label className="label" htmlFor="topup">Add to budget (USDT)</label>
            <div className="flex gap-2">
              <input id="topup" type="number" min={1} step="1" className="field num" value={top} onChange={(e) => setTop(Number(e.target.value))} />
              <button className="btn btn-ink shrink-0" disabled={busy}>Top up</button>
            </div>
            <p className="text-xs text-ink-faint">Ad balance available: <Money m={balance} digits={2} />. Buys about {Math.floor((top * 1e6) / c.cpvMicro).toLocaleString()} more views.</p>
          </form>
          <div>
            {!edit ? (
              <>
                <div className="label">Creative</div>
                <p className="font-medium">{c.headline}</p>
                <p className="text-sm text-ink-soft">{c.body}</p>
                <button className="btn btn-ghost mt-2" onClick={() => setEdit(true)}><Pencil size={14} />Edit creative</button>
              </>
            ) : (
              <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); run(async () => { await p.updateCampaignCreative(user!.id, c.id, f); setEdit(false); }, p.settings.campaignsRequireReview ? "Saved. The campaign is back in review." : "Saved"); }}>
                <div><label className="label" htmlFor="eh">Headline</label><input id="eh" className="field" maxLength={80} required value={f.headline} onChange={(e) => setF({ ...f, headline: e.target.value })} /></div>
                <div><label className="label" htmlFor="eb">Body</label><textarea id="eb" className="field" rows={2} maxLength={200} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></div>
                <div className="grid grid-cols-[1fr_90px] gap-2">
                  <div><label className="label" htmlFor="eu">Landing page</label><input id="eu" type="url" className="field" required value={f.targetUrl} onChange={(e) => setF({ ...f, targetUrl: e.target.value })} /></div>
                  <div><label className="label" htmlFor="ec">Colour</label><input id="ec" type="color" className="field h-[42px] !p-1" value={f.brandColor} onChange={(e) => setF({ ...f, brandColor: e.target.value })} /></div>
                </div>
                {p.settings.campaignsRequireReview && <p className="text-xs text-pending">Saving sends the campaign back to review; it pauses until approved.</p>}
                <div className="flex gap-2"><button className="btn btn-ink" disabled={busy}>Save</button><button type="button" className="btn btn-ghost" onClick={() => setEdit(false)}>Cancel</button></div>
              </form>
            )}
          </div>
        </div>
      )}
    </Section>
  );
}

function NewCampaign({ balance, onDone, onFund }: { balance: number; onDone: () => void; onFund: () => void }) {
  const { p, user } = usePlatform();
  const { run, busy } = useAction();
  const st = p.settings;
  const [f, setF] = useState({ title: "", headline: "", body: "", targetUrl: "https://", brandColor: "#2c4fd6", youtube: "", durationSeconds: 15, cpvUsdt: 0.04, budgetUsdt: 50 });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setF({ ...f, [k]: e.target.type === "number" || e.target.type === "range" ? Number(e.target.value) : e.target.value });
  const views = f.cpvUsdt > 0 ? Math.floor(f.budgetUsdt / f.cpvUsdt) : 0;
  const viewer = (f.cpvUsdt * st.userRewardPercent) / 100;

  return (
    <div className="grid gap-8 lg:grid-cols-[1fr_380px]">
      <form className="panel space-y-4 p-6" onSubmit={(e) => { e.preventDefault(); run(async () => { await p.createCampaign(user!.id, f); onDone(); }, st.campaignsRequireReview ? "Campaign submitted for review" : "Campaign live"); }}>
        <div className="grid gap-4 md:grid-cols-2">
          <div><label className="label" htmlFor="t">Campaign name</label><input id="t" className="field" required value={f.title} onChange={set("title")} placeholder="Brand — offer" /></div>
          <div><label className="label" htmlFor="u">Landing page</label><input id="u" type="url" className="field" required value={f.targetUrl} onChange={set("targetUrl")} /></div>
        </div>
        <div><label className="label" htmlFor="h">Headline</label><input id="h" className="field" required maxLength={80} value={f.headline} onChange={set("headline")} /></div>
        <div><label className="label" htmlFor="b">Body text</label><textarea id="b" className="field" rows={2} maxLength={200} value={f.body} onChange={set("body")} /></div>
        <div className="grid gap-4 md:grid-cols-[1fr_120px]">
          <div><label className="label" htmlFor="y">YouTube video (optional)</label><input id="y" className="field" value={f.youtube} onChange={set("youtube")} placeholder="https://youtu.be/…" /></div>
          <div><label className="label" htmlFor="c">Brand colour</label><input id="c" type="color" className="field h-[42px] !p-1" value={f.brandColor} onChange={set("brandColor")} /></div>
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          <div><label className="label" htmlFor="d">Length (seconds)</label><input id="d" type="number" className="field num" min={st.minDurationSeconds} max={st.maxDurationSeconds} value={f.durationSeconds} onChange={set("durationSeconds")} /></div>
          <div><label className="label" htmlFor="cpv">Cost per view (USDT)</label><input id="cpv" type="number" className="field num" min={st.minCpvUsdt} step="0.005" value={f.cpvUsdt} onChange={set("cpvUsdt")} /></div>
          <div><label className="label" htmlFor="bg">Budget (USDT)</label><input id="bg" type="number" className="field num" min={1} step="1" value={f.budgetUsdt} onChange={set("budgetUsdt")} /></div>
        </div>
        <p className="num text-sm text-ink-soft">Buys up to <strong className="text-ink">{views.toLocaleString()}</strong> verified views. Each viewer receives {viewer.toFixed(4)} USDT. Your ad balance: <Money m={balance} digits={2} />.</p>
        {balance < f.budgetUsdt * 1e6 && <p className="text-sm text-pending">Not enough balance for this budget. <button type="button" className="text-cobalt hover:underline" onClick={onFund}>Add funds</button></p>}
        <button className="btn btn-ink" disabled={busy}>{st.campaignsRequireReview ? "Escrow budget and submit for review" : "Escrow budget and launch"}</button>
      </form>
      <div>
        <div className="mb-2 text-sm text-ink-soft">Preview</div>
        <div className="overflow-hidden rounded-[6px] p-6 text-white" style={{ background: `linear-gradient(135deg, ${f.brandColor}, #16233a)` }}>
          <div className="text-xs text-white/70">Sponsored</div>
          <div className="display mt-2 text-2xl font-bold">{f.headline || "Your headline"}</div>
          <p className="mt-2 text-sm text-white/85">{f.body || "A sentence about your offer."}</p>
        </div>
      </div>
    </div>
  );
}

function Funds() {
  const { p, user } = usePlatform();
  const { run, busy } = useAction();
  const deposits = p.depositsFor(user!.id);
  const open = deposits.find((d) => d.status === "AWAITING_TX" && d.expiresAt > p.now());
  const [f, setF] = useState({ network: "TRC-20" as Network, amount: 100 });
  return (
    <div className="grid gap-8 lg:grid-cols-[380px_1fr]">
      {open ? <OpenDeposit d={open} /> : (
        <Section title="Start a deposit">
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); run(() => p.createDeposit(user!.id, { network: f.network, amountUsdt: f.amount })); }}>
            <div><label className="label" htmlFor="dn">Network</label>
              <select id="dn" className="field" value={f.network} onChange={(e) => setF({ ...f, network: e.target.value as Network })}>{NETWORKS.map((n) => <option key={n}>{n}</option>)}</select></div>
            <div><label className="label" htmlFor="da">Amount (USDT)</label><input id="da" type="number" min={5} className="field num" value={f.amount} onChange={(e) => setF({ ...f, amount: Number(e.target.value) })} /></div>
            <button className="btn btn-ink w-full" disabled={busy}>Get deposit address</button>
            <p className="text-xs text-ink-faint">You&apos;ll have 30 minutes to send the transfer and paste its transaction hash. Our team confirms it on-chain before crediting.</p>
          </form>
        </Section>
      )}
      <Section title="Deposit history">
        {deposits.length === 0 ? <Empty>No deposits yet.</Empty> : (
          <Table head={["Started", "Amount", "Network", "Status", "Note"]}>
            {deposits.map((d) => <tr key={d.id}><Td className="text-ink-soft">{when(d.createdAt)}</Td><Td><Money m={d.amountMicro} digits={2} /></Td><Td>{d.network}</Td><Td><Status s={d.status} /></Td><Td className="text-ink-soft">{d.adminNote ?? "—"}</Td></tr>)}
          </Table>
        )}
      </Section>
    </div>
  );
}

function OpenDeposit({ d }: { d: Deposit }) {
  const { p, user } = usePlatform();
  const { run, busy } = useAction();
  const [qr, setQr] = useState("");
  const [tx, setTx] = useState("");
  const [left, setLeft] = useState(0);
  useEffect(() => { QRCode.toDataURL(d.platformAddress, { margin: 1, width: 220, color: { dark: "#16233a", light: "#ffffff" } }).then(setQr); }, [d.platformAddress]);
  useEffect(() => {
    const t = setInterval(() => setLeft(Math.max(0, d.expiresAt - p.now())), 1000);
    setLeft(Math.max(0, d.expiresAt - p.now()));
    return () => clearInterval(t);
  }, [d.expiresAt, p]);
  const mm = Math.floor(left / 60000), ss = Math.floor((left % 60000) / 1000);
  return (
    <Section title={`Send ${fmt(d.amountMicro, 2)} USDT`} aside={<span className="num text-sm text-pending">{mm}:{String(ss).padStart(2, "0")} left</span>}>
      <div className="text-center">
        {qr && <img src={qr} alt={`QR code for ${d.network} address`} className="mx-auto h-44 w-44" />}
        <div className="mt-2 text-sm text-ink-soft">{d.network} address</div>
        <div className="mt-1 break-all font-mono text-sm">{d.platformAddress}</div>
        <button className="mt-1 text-xs text-cobalt hover:underline" onClick={() => navigator.clipboard.writeText(d.platformAddress)}>Copy address</button>
      </div>
      <p className="mt-4 rounded bg-alert-tint px-3 py-2 text-xs text-alert">Demo address. Don&apos;t send real funds to it.</p>
      <form className="mt-4 space-y-3" onSubmit={(e) => { e.preventDefault(); run(() => p.submitDepositTx(user!.id, d.id, tx), "Sent for verification"); }}>
        <div><label className="label" htmlFor="tx">Transaction hash</label><input id="tx" className="field font-mono text-xs" required value={tx} onChange={(e) => setTx(e.target.value)} placeholder={d.network === "TRC-20" ? "64 hex characters" : "0x + 64 hex characters"} /></div>
        <div className="flex gap-2">
          <button className="btn btn-ink flex-1" disabled={busy}>Submit for verification</button>
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => run(() => p.cancelDeposit(user!.id, d.id))}>Cancel</button>
        </div>
      </form>
    </Section>
  );
}
