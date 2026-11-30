"use client";
import { useEffect, useRef, useState } from "react";
import { ExternalLink, Eye, EyeOff, Flame } from "lucide-react";
import { Guard, Money, PageHead, Empty } from "@/components/ui";
import { useAction, usePlatform, useToast } from "@/components/providers";
import type { ViewSession } from "@/lib/engine";

export default function WatchPage() {
  return <Guard roles={["USER"]}><Watch /></Guard>;
}

type Done = { ok: true; reward: number; releaseAt: number; title: string; streak: number; bonus: number } | { ok: false; reasons: string[]; title: string };

function Watch() {
  const { p, user } = usePlatform();
  const { run, busy } = useAction();
  const toast = useToast();
  const [session, setSession] = useState<ViewSession | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const feed = p.feed(user!.id);

  // Resume a session left open in this tab or another.
  useEffect(() => {
    if (!session && feed.activeSessionToken) {
      const s = p.raw().sessions.find((x) => x.token === feed.activeSessionToken);
      if (s) setSession(s);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const start = (id: string) => run(async () => {
    setDone(null);
    setSession(await p.startView(user!.id, id));
    window.scrollTo({ top: 0, behavior: "smooth" });
  });

  const pct = Math.min(100, Math.round((feed.viewsToday / Math.max(1, feed.dailyCap)) * 100));

  return (
    <>
      <PageHead title="Watch" lead={`${feed.tier.name} plan: ${feed.dailyCap} verified views a day. Rewards stay pending for ${p.settings.reviewWindowHours} hours before you can withdraw them.`}>
        <div className="w-full md:w-64">
          <div className="flex justify-between text-sm"><span className="text-ink-soft">Today</span><span className="num font-semibold">{feed.viewsToday} / {feed.dailyCap}</span></div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-line"><div className="h-full bg-ink transition-[width]" style={{ width: `${pct}%` }} /></div>
        </div>
      </PageHead>

      {session && (
        <Player
          session={session}
          onFinish={(r) => { setSession(null); setDone(r); }}
          onAbandon={() => run(async () => { await p.abandonView(user!.id, session.token); setSession(null); toast("info", "Ad closed. No reward for this one."); })}
        />
      )}

      {done && !session && <Outcome done={done} onClose={() => setDone(null)} />}

      {!session && <StreakCard />}

      {!session && (
        <section aria-label="Available ads">
          <h2 className="mb-3 text-lg font-semibold">Available now</h2>
          {feed.ads.length === 0 ? (
            <Empty>No funded campaigns are running right now. New ones appear here as soon as an advertiser&apos;s budget is approved.</Empty>
          ) : (
            <ul className="divide-y divide-line border-y border-line">
              {feed.ads.map((a) => (
                <li key={a.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center">
                  <span className="h-10 w-1.5 shrink-0 rounded-full max-sm:hidden" style={{ background: a.brandColor }} />
                  <div className="flex-1">
                    <div className="font-semibold">{a.title}</div>
                    <div className="text-sm text-ink-soft">{a.headline}</div>
                  </div>
                  <div className="num text-sm text-ink-soft sm:w-20">{a.durationSeconds} s</div>
                  <div className="sm:w-32 sm:text-right"><Money m={a.rewardMicro} className="font-semibold text-proof" /></div>
                  <button className="btn btn-ink whitespace-nowrap sm:w-32" disabled={busy || feed.remaining <= 0} onClick={() => start(a.id)}>
                    {a.watchedToday ? "Watch again" : "Watch"}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {feed.remaining <= 0 && <p className="mt-4 text-sm text-pending">You&apos;ve used today&apos;s views. Slots reset at midnight.</p>}
        </section>
      )}
    </>
  );
}

function Player({ session, onFinish, onAbandon }: { session: ViewSession; onFinish: (d: Done) => void; onAbandon: () => void }) {
  const { p, user } = usePlatform();
  const { run, busy } = useAction();
  const c = p.campaign(session.campaignId)!;
  const [visible, setVisible] = useState(0);
  const [hidden, setHidden] = useState(0);
  const [tabHidden, setTabHidden] = useState(false);
  const ref = useRef({ visible: 0, hidden: 0 });
  const need = Math.ceil(session.durationSeconds * 0.75);

  useEffect(() => {
    const onVis = () => setTabHidden(document.hidden);
    document.addEventListener("visibilitychange", onVis);
    const t = setInterval(() => {
      if (document.hidden) ref.current.hidden++;
      else if (ref.current.visible < session.durationSeconds) ref.current.visible++;
      setVisible(ref.current.visible);
      setHidden(ref.current.hidden);
    }, 1000);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", onVis); };
  }, [session.durationSeconds]);

  const claim = () => run(async () => {
    const r = await p.completeView(user!.id, session.token, { visibleSeconds: ref.current.visible, hiddenSeconds: ref.current.hidden });
    onFinish(r.ok ? { ok: true, reward: r.rewardMicro, releaseAt: r.releaseAt, title: c.title, streak: r.streakDays, bonus: r.bonusMicro } : { ok: false, reasons: r.reasons, title: c.title });
  });

  const left = session.durationSeconds - visible;
  const progress = (visible / session.durationSeconds) * 100;

  return (
    <section className="panel mb-10 overflow-hidden" aria-label="Ad player">
      <div className="relative min-h-72 p-8 text-white md:p-12" style={{ background: `linear-gradient(135deg, ${c.brandColor}, #16233a)` }}>
        {c.youtubeId ? (
          <div className="mx-auto aspect-video max-w-3xl overflow-hidden rounded">
            <iframe className="h-full w-full" src={`https://www.youtube-nocookie.com/embed/${c.youtubeId}?autoplay=1&mute=1&controls=0&rel=0`} title={c.title} allow="autoplay; encrypted-media" />
          </div>
        ) : (
          <div className="max-w-2xl">
            <div className="text-sm text-white/70">Sponsored by {c.title.split(" — ")[0]}</div>
            <div className="display mt-3 text-4xl font-bold md:text-5xl">{c.headline}</div>
            {c.body && <p className="mt-4 text-lg text-white/85">{c.body}</p>}
          </div>
        )}
        <a href={c.targetUrl} target="_blank" rel="noopener noreferrer sponsored" className="mt-6 inline-flex items-center gap-1.5 text-sm text-white/80 underline-offset-2 hover:underline">
          Visit {new URL(c.targetUrl).hostname} after the timer <ExternalLink size={14} />
        </a>
      </div>
      <div className="h-1.5 bg-line"><div className="h-full bg-proof transition-[width] duration-1000 ease-linear" style={{ width: `${progress}%` }} /></div>
      <div className="flex flex-col gap-4 p-5 md:flex-row md:items-center md:justify-between">
        <div className="text-sm">
          <div className="flex items-center gap-2 font-medium">
            {tabHidden ? <EyeOff size={16} className="text-alert" /> : <Eye size={16} className="text-proof" />}
            {tabHidden ? "Paused: this tab is hidden" : left > 0 ? `${left}s left on screen` : "Watched in full"}
          </div>
          <div className="num mt-0.5 text-ink-soft">
            On screen {visible}s of {session.durationSeconds}s · needs {need}s{hidden > 0 && ` · hidden ${hidden}s`} · reward <Money m={session.rewardMicro} />
          </div>
        </div>
        <div className="flex gap-2">
          <button className="btn btn-ghost" onClick={onAbandon} disabled={busy}>Close ad</button>
          <button className="btn btn-proof" onClick={claim} disabled={busy || visible < need}>
            {visible < need ? `Claim in ${need - visible}s` : "Claim reward"}
          </button>
        </div>
      </div>
    </section>
  );
}

function Outcome({ done, onClose }: { done: Done; onClose: () => void }) {
  return (
    <div className={`panel mb-10 flex flex-col gap-4 p-6 md:flex-row md:items-center ${done.ok ? "" : "border-alert/40"}`} role="status">
      {done.ok ? <span className="stamp stamp-in self-start text-lg">Verified</span> : <span className="stamp self-start !border-alert !text-alert">Not counted</span>}
      <div className="flex-1">
        <div className="font-semibold">{done.title}</div>
        {done.ok ? (
          <>
            <p className="text-ink-soft"><Money m={done.reward} className="font-semibold text-proof" /> added to pending. It becomes withdrawable on {new Date(done.releaseAt).toLocaleString()}.</p>
            {done.bonus > 0 ? (
              <p className="mt-1 inline-flex items-center gap-1 font-medium text-pending"><Flame size={15} />{done.streak}-day streak bonus: <Money m={done.bonus} /></p>
            ) : done.streak > 1 ? <p className="mt-1 inline-flex items-center gap-1 text-sm text-pending"><Flame size={14} />{done.streak}-day streak</p> : null}
          </>
        ) : (
          <ul className="list-disc pl-5 text-ink-soft">{done.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
        )}
      </div>
      <button className="btn btn-ghost" onClick={onClose}>Dismiss</button>
    </div>
  );
}

function StreakCard() {
  const { p, user } = usePlatform();
  const st = p.streakFor(user!.id);
  const goal = st.next?.day ?? Math.max(st.days, 1);
  const pct = Math.min(100, (st.days / goal) * 100);
  return (
    <section className="panel mb-8 flex flex-col gap-4 p-5 sm:flex-row sm:items-center" aria-label="Daily streak">
      <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full ${st.days ? "bg-pending-tint text-pending" : "bg-paper text-ink-faint"}`}><Flame size={24} /></div>
      <div className="flex-1">
        <div className="font-semibold">{st.days ? `${st.days}-day streak` : "Start a streak"}{st.todayDone && <span className="ml-2 text-sm font-normal text-proof">Today done ✓</span>}</div>
        <div className="text-sm text-ink-soft">
          {st.next
            ? <>Watch at least one ad a day. Reach <strong>{st.next.day} days</strong> for a <Money m={st.next.micro} /> bonus.</>
            : "You've passed every milestone. Keep it going!"}
          {st.best > 0 && <> Best: {st.best} day{st.best === 1 ? "" : "s"}.</>}
        </div>
        {st.next && <div className="mt-2 h-1.5 max-w-sm overflow-hidden rounded-full bg-line"><div className="h-full bg-pending" style={{ width: `${pct}%` }} /></div>}
      </div>
    </section>
  );
}
