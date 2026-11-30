"use client";
import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { Guard, Money, PageHead, Section, Table, Td, Empty, Status } from "@/components/ui";
import { usePlatform } from "@/components/providers";

export default function ReferralsPage() {
  return <Guard roles={["USER"]}><Referrals /></Guard>;
}

function Referrals() {
  const { p, user } = usePlatform();
  const o = p.referralOverview(user!.id);
  const [copied, setCopied] = useState(false);
  const link = typeof window !== "undefined" ? `${location.origin}${process.env.NEXT_PUBLIC_BASE_PATH || ""}/register/?ref=${o.code}` : "";
  const copy = async () => {
    await navigator.clipboard.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  const team = [...o.level1.map((m) => ({ ...m, level: 1 })), ...o.level2.map((m) => ({ ...m, level: 2 }))];

  return (
    <>
      <PageHead title="Invite people" lead={`You earn ${o.rates.l1}% of the advertiser's payment each time someone you invited completes a verified view, and ${o.rates.l2}% for people they invite. Nothing for sign-ups alone.`} />
      <Section title="Your invite link">
        <div className="flex flex-col gap-2 sm:flex-row">
          <input readOnly value={link} className="field font-mono text-sm" aria-label="Invite link" onFocus={(e) => e.target.select()} />
          <button onClick={copy} className="btn btn-ink shrink-0">{copied ? <Check size={16} /> : <Copy size={16} />}{copied ? "Copied" : "Copy link"}</button>
        </div>
        <p className="mt-2 text-sm text-ink-soft">Or share the code <strong className="num">{o.code}</strong>.</p>
      </Section>

      <dl className="mt-8 grid gap-6 md:grid-cols-3">
        <div className="border-t-2 border-ink pt-3"><dt className="text-sm text-ink-soft">People you invited</dt><dd className="display num text-3xl font-bold">{o.level1.length}</dd><dd className="text-sm text-ink-soft"><Money m={o.earnings.l1Released + o.earnings.l1Pending} /> earned, <Money m={o.earnings.l1Pending} /> pending</dd></div>
        <div className="border-t-2 border-ink pt-3"><dt className="text-sm text-ink-soft">People they invited</dt><dd className="display num text-3xl font-bold">{o.level2.length}</dd><dd className="text-sm text-ink-soft"><Money m={o.earnings.l2Released + o.earnings.l2Pending} /> earned, <Money m={o.earnings.l2Pending} /> pending</dd></div>
        <div className="border-t-2 border-proof pt-3"><dt className="text-sm text-ink-soft">Total from invites</dt><dd className="display text-3xl font-bold text-proof"><Money m={o.earnings.l1Released + o.earnings.l1Pending + o.earnings.l2Released + o.earnings.l2Pending} /></dd></div>
      </dl>

      <Section title="Your team" className="mt-8">
        {team.length === 0 ? <Empty>Nobody has joined with your link yet.</Empty> : (
          <Table head={["Member", "Level", "Joined", "Verified views", "Status"]}>
            {team.map((m) => (
              <tr key={m.username}><Td>@{m.username}</Td><Td>{m.level === 1 ? "Invited by you" : "Invited by your invitee"}</Td><Td className="text-ink-soft">{new Date(m.joinedAt).toLocaleDateString()}</Td><Td className="num">{m.views}</Td><Td><Status s={m.status} /></Td></tr>
            ))}
          </Table>
        )}
      </Section>
    </>
  );
}
