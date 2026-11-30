"use client";
import { useEffect, useState } from "react";
import { usePlatform } from "./providers";
import { sha256 } from "@/lib/engine";

/** The signature element: an itemised receipt of where one view's CPV goes. */
export function SplitReceipt({ interactive = true }: { interactive?: boolean }) {
  const { p, ready } = usePlatform();
  const st = ready ? p.settings : { userRewardPercent: 50, level1Percent: 5, level2Percent: 2 };
  const [cpv, setCpv] = useState(0.04);
  const [hash, setHash] = useState("…");
  const you = (cpv * st.userRewardPercent) / 100;
  const l1 = (cpv * st.level1Percent) / 100;
  const l2 = (cpv * st.level2Percent) / 100;
  const platform = cpv - you - l1 - l2;
  useEffect(() => {
    sha256(`view:${cpv.toFixed(3)}:${st.userRewardPercent}`).then(setHash);
  }, [cpv, st.userRewardPercent]);
  const f = (n: number) => n.toFixed(4);
  const rows: [string, number, string][] = [
    ["You, the viewer", you, `${st.userRewardPercent}%`],
    ["Whoever invited you", l1, `${st.level1Percent}%`],
    ["Whoever invited them", l2, `${st.level2Percent}%`],
    ["ViewProof (operations, review, payouts)", platform, `${(100 - st.userRewardPercent - st.level1Percent - st.level2Percent).toFixed(0)}%`],
  ];
  return (
    <div className="relative mx-auto w-full max-w-sm">
      <div className="perf" />
      <div className="bg-sheet px-6 pb-6 pt-4 shadow-[0_24px_60px_-30px_rgba(22,35,58,.5)]">
        <div className="flex items-start justify-between border-b border-dashed border-line pb-3">
          <div>
            <div className="display text-lg font-bold">View receipt</div>
            <div className="text-xs text-ink-faint">Ceylon Tea Co. · 15 s ad · watched 15 s</div>
          </div>
          <span className="stamp stamp-in mt-1">Verified</span>
        </div>
        <div className="flex items-baseline justify-between py-3 text-sm">
          <span className="text-ink-soft">Advertiser paid</span>
          <span className="num display text-2xl font-bold">{cpv.toFixed(3)} <span className="text-sm font-medium text-ink-faint">USDT</span></span>
        </div>
        {interactive && (
          <label className="block pb-3">
            <span className="sr-only">Cost per view</span>
            <input type="range" min={0.01} max={0.2} step={0.005} value={cpv} onChange={(e) => setCpv(Number(e.target.value))}
              className="w-full accent-[var(--color-ink)]" aria-label="Cost per view in USDT" />
            <span className="text-xs text-ink-faint">Drag to try a different cost per view</span>
          </label>
        )}
        <dl className="space-y-2 border-t border-dashed border-line pt-3 text-sm">
          {rows.map(([k, v, pct], i) => (
            <div key={k} className="flex items-baseline gap-2">
              <dt className={i === 0 ? "font-semibold" : "text-ink-soft"}>{k}</dt>
              <span className="flex-1 border-b border-dotted border-line" />
              <span className="num text-xs text-ink-faint">{pct}</span>
              <dd className={`num w-20 text-right ${i === 0 ? "font-semibold text-proof" : ""}`}>{f(v)}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-4 border-t border-dashed border-line pt-3 text-[11px] leading-snug text-ink-faint break-all">
          Ledger hash {hash.slice(0, 40)}…
        </div>
      </div>
      <div className="perf rotate-180" />
    </div>
  );
}
