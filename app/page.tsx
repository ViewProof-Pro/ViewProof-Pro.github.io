"use client";
import Link from "next/link";
import { SplitReceipt } from "@/components/receipt";
import { usePlatform } from "@/components/providers";
import { Money } from "@/components/ui";

export default function Home() {
  const { p, ready, user } = usePlatform();
  const s = ready ? p.solvency() : null;
  const live = ready ? p.raw().campaigns.filter((c) => c.status === "ACTIVE").length : 0;
  const home = user?.role === "ADMIN" ? "/admin/" : user?.role === "ADVERTISER" ? "/advertiser/" : "/watch/";

  return (
    <div className="space-y-20">
      <section className="grid items-center gap-12 pt-4 md:grid-cols-[1.15fr_1fr]">
        <div>
          <h1 className="text-[clamp(2.4rem,5.5vw,4.4rem)] font-extrabold leading-[1.02]">
            Every ad you watch comes with a receipt.
          </h1>
          <p className="mt-6 max-w-xl text-lg text-ink-soft">
            Advertisers pre-fund their campaigns. When you watch one of their ads all the way through,
            half of what they paid is yours, and the split is written to a ledger anyone can check.
            Joining is free.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            {user ? (
              <Link href={home} className="btn btn-ink !px-5 !py-3">Open your dashboard</Link>
            ) : (
              <>
                <Link href="/register/" className="btn btn-ink !px-5 !py-3">Create a free account</Link>
                <Link href="/register/?as=advertiser" className="btn btn-ghost !px-5 !py-3">Advertise with us</Link>
              </>
            )}
          </div>
          <p className="mt-4 text-sm text-ink-faint">Want a look around first? <Link href="/login/" className="text-cobalt underline-offset-2 hover:underline">Log in with a demo account</Link>.</p>
        </div>
        <SplitReceipt />
      </section>

      <section>
        <h2 className="text-2xl font-bold">How a reward reaches you</h2>
        <ol className="mt-6 grid gap-8 md:grid-cols-3">
          {[
            ["Watch with the tab open", "The timer only runs while the ad is on screen. Stay for at least 75% of it and the view counts."],
            ["Wait out the 48-hour review", "Rewards sit as pending while we check for bots and duplicate accounts. Most clear untouched."],
            ["Withdraw in USDT", "Verify your identity once, then withdraw from 10 USDT to a TRC-20, BEP-20 or ERC-20 address."],
          ].map(([t, d], i) => (
            <li key={t} className="border-t-2 border-ink pt-4">
              <div className="num display text-3xl font-bold text-ink-faint">{i + 1}</div>
              <h3 className="mt-2 text-lg font-semibold">{t}</h3>
              <p className="mt-1 text-ink-soft">{d}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="panel grid gap-6 p-6 md:grid-cols-[1fr_2fr] md:p-8">
        <div>
          <h2 className="text-2xl font-bold">Reserves you can see</h2>
          <p className="mt-2 text-ink-soft">
            Payouts stop automatically if what we hold ever drops below what we owe. These figures come straight from this workspace&apos;s ledger.
          </p>
          <Link href="/how-it-works/" className="mt-4 inline-block text-sm font-medium text-cobalt hover:underline">Read how we make money</Link>
        </div>
        {s && (
          <dl className="grid grid-cols-2 gap-x-6 gap-y-5 self-center md:grid-cols-4">
            <div><dt className="text-sm text-ink-soft">USDT held</dt><dd className="display mt-1 text-2xl font-bold"><Money m={s.reserves} digits={2} /></dd></div>
            <div><dt className="text-sm text-ink-soft">Owed to people</dt><dd className="display mt-1 text-2xl font-bold"><Money m={s.liabilities} digits={2} /></dd></div>
            <div><dt className="text-sm text-ink-soft">Coverage</dt><dd className={`display num mt-1 text-2xl font-bold ${s.solvent ? "text-proof" : "text-alert"}`}>{Number.isFinite(s.ratio) ? `${s.ratio.toFixed(2)}×` : "—"}</dd></div>
            <div><dt className="text-sm text-ink-soft">Live campaigns</dt><dd className="display num mt-1 text-2xl font-bold">{live}</dd></div>
          </dl>
        )}
      </section>

      <p className="max-w-3xl text-sm text-ink-faint">
        ViewProof is an advertising marketplace, not an investment. Rewards depend entirely on how many funded campaigns are running and on
        your views passing review. Paid plans only add daily view slots and lower withdrawal fees; buy one only if the arithmetic works for you
        today, never expecting a return.
      </p>
    </div>
  );
}
