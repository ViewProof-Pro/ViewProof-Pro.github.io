"use client";
import { useState } from "react";
import { Guard, PageHead, Section, Status, when } from "@/components/ui";
import { useAction, usePlatform } from "@/components/providers";
import type { KycSubmission } from "@/lib/engine";

export default function AccountPage() {
  return <Guard roles={["USER", "ADVERTISER"]}><Account /></Guard>;
}

function Account() {
  const { p, user } = usePlatform();
  const { run, busy } = useAction();
  const kyc = p.kycFor(user!.id);
  const [prof, setProf] = useState({ name: user!.name, phone: user!.phone });
  const [pw, setPw] = useState({ current: "", next: "" });
  const [k, setK] = useState({ legalName: user!.name, country: "Sri Lanka", documentType: "NATIONAL_ID" as KycSubmission["documentType"], documentNumber: "" });

  return (
    <>
      <PageHead title="Account" lead={`Signed in as @${user!.username}, ${user!.email}`} />
      <div className="grid gap-8 lg:grid-cols-2">
        <Section title="Identity verification" aside={<Status s={user!.kycStatus} />}>
          <div id="verify" />
          {user!.kycStatus === "APPROVED" && <p className="text-ink-soft">You&apos;re verified{kyc?.reviewedAt ? ` since ${when(kyc.reviewedAt)}` : ""}. Withdrawals are unlocked.</p>}
          {user!.kycStatus === "PENDING" && <p className="text-ink-soft">We&apos;re reviewing your details. You&apos;ll get a notification when it&apos;s done.</p>}
          {(user!.kycStatus === "NONE" || user!.kycStatus === "REJECTED") && (
            <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); run(() => p.submitKyc(user!.id, k), "Submitted for review"); }}>
              {user!.kycStatus === "REJECTED" && kyc?.reviewNote && <p className="rounded bg-alert-tint px-3 py-2 text-sm text-alert">Last review: {kyc.reviewNote}</p>}
              <p className="text-sm text-ink-soft">We store only the last four characters of your document number and a one-way fingerprint used to detect duplicates.</p>
              <div><label className="label" htmlFor="ln">Legal name</label><input id="ln" className="field" required value={k.legalName} onChange={(e) => setK({ ...k, legalName: e.target.value })} /></div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div><label className="label" htmlFor="ct">Country</label><input id="ct" className="field" required value={k.country} onChange={(e) => setK({ ...k, country: e.target.value })} /></div>
                <div><label className="label" htmlFor="dt">Document</label>
                  <select id="dt" className="field" value={k.documentType} onChange={(e) => setK({ ...k, documentType: e.target.value as KycSubmission["documentType"] })}>
                    <option value="NATIONAL_ID">National ID</option><option value="PASSPORT">Passport</option><option value="DRIVING_LICENCE">Driving licence</option>
                  </select></div>
              </div>
              <div><label className="label" htmlFor="dn">Document number</label><input id="dn" className="field font-mono" required value={k.documentNumber} onChange={(e) => setK({ ...k, documentNumber: e.target.value })} autoComplete="off" /></div>
              <button className="btn btn-ink" disabled={busy}>Submit for review</button>
            </form>
          )}
        </Section>

        <div className="space-y-8">
          <Section title="Profile">
            <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); run(() => p.updateProfile(user!.id, prof), "Profile saved"); }}>
              <div><label className="label" htmlFor="nm">Name</label><input id="nm" className="field" value={prof.name} onChange={(e) => setProf({ ...prof, name: e.target.value })} /></div>
              <div><label className="label" htmlFor="ph">Phone</label><input id="ph" className="field" value={prof.phone} onChange={(e) => setProf({ ...prof, phone: e.target.value })} /></div>
              <button className="btn btn-ghost" disabled={busy}>Save profile</button>
            </form>
          </Section>
          <Section title="Password">
            <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); run(async () => { await p.changePassword(user!.id, pw.current, pw.next); setPw({ current: "", next: "" }); }, "Password changed"); }}>
              <div><label className="label" htmlFor="cp">Current password</label><input id="cp" type="password" className="field" required autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} /></div>
              <div><label className="label" htmlFor="np">New password</label><input id="np" type="password" className="field" required autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} /></div>
              <button className="btn btn-ghost" disabled={busy}>Change password</button>
            </form>
          </Section>
        </div>
      </div>
    </>
  );
}
