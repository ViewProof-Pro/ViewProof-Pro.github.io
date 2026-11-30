"use client";
import { useState } from "react";
import { Flame, Trophy } from "lucide-react";
import { Avatar, Empty, Guard, Money, PageHead } from "@/components/ui";
import { usePlatform } from "@/components/providers";

export default function LeaderboardPage() {
  return <Guard roles={["USER"]}><Leaderboard /></Guard>;
}

function Leaderboard() {
  const { p, user } = usePlatform();
  const [days, setDays] = useState(7);
  const lb = p.leaderboard(days, user!.id);
  const medal = ["text-[#c9a227]", "text-[#9aa3ad]", "text-[#b87333]"];
  return (
    <>
      <PageHead title="Leaderboard" lead="Most verified views. Only views that pass verification count, and other viewers' names are partly hidden.">
        <div role="group" aria-label="Period" className="inline-flex rounded border border-line p-0.5">
          {[[1, "Today"], [7, "7 days"], [30, "30 days"]].map(([d, l]) => (
            <button key={d} className={`rounded px-3 py-1.5 text-sm font-medium ${days === d ? "bg-ink text-paper" : "text-ink-soft hover:text-ink"}`} aria-pressed={days === d} onClick={() => setDays(d as number)}>{l}</button>
          ))}
        </div>
      </PageHead>
      {lb.me && (
        <div className="panel mb-6 flex items-center gap-4 border-l-4 border-l-proof p-5">
          <div className="display num text-3xl font-bold">#{lb.me.rank}</div>
          <div className="flex-1 text-sm text-ink-soft">Your rank out of {lb.total} active viewers. <strong className="text-ink">{lb.me.views}</strong> verified views, <Money m={lb.me.earned} /> earned.</div>
        </div>
      )}
      {lb.top.length === 0 ? <Empty>No verified views in this period yet. Be the first.</Empty> : (
        <ol className="panel divide-y divide-line">
          {lb.top.map((r) => (
            <li key={r.userId} className={`flex items-center gap-4 px-5 py-3 ${r.isMe ? "bg-proof-tint/50" : ""}`}>
              <span className={`num w-8 text-right font-bold ${medal[r.rank - 1] ?? "text-ink-faint"}`}>{r.rank <= 3 ? <Trophy size={18} className="ml-auto" aria-label={`Rank ${r.rank}`} /> : r.rank}</span>
              <Avatar user={{ username: r.name.replace(/[^a-z0-9_]/gi, "") || "x", avatar: r.avatar }} size={32} />
              <span className="flex-1 font-medium">{r.name}{r.isMe && <span className="ml-2 rounded-full bg-proof px-2 py-0.5 text-xs text-paper">You</span>}</span>
              {r.streak > 1 && <span className="hidden items-center gap-1 text-sm text-pending sm:inline-flex" title={`${r.streak}-day streak`}><Flame size={14} />{r.streak}</span>}
              <span className="num w-20 text-right font-semibold">{r.views}<span className="ml-1 text-xs font-normal text-ink-faint">views</span></span>
              <span className="hidden w-32 text-right sm:block"><Money m={r.earned} /></span>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
