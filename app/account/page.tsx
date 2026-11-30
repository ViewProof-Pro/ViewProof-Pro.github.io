"use client";
import { useRef, useState } from "react";
import { Download, ImagePlus, LogOut, ShieldCheck, Trash2 } from "lucide-react";
import { Avatar, Guard, PageHead, Section, Status, when } from "@/components/ui";
import { useAction, usePlatform, useToast } from "@/components/providers";
import { PasswordField } from "@/components/password";
import { ThemePicker } from "@/components/theme";
import { passwordProblems, type KycSubmission } from "@/lib/engine";

export default function AccountPage() {
  return <Guard><Account /></Guard>;
}

/** Shrink an image file to a square JPEG data URL small enough to store. */
async function toAvatar(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("Choose an image file");
  if (file.size > 8 * 1024 * 1024) throw new Error("Image must be under 8 MB");
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("Couldn't read that image")); i.src = url; });
    const size = 128;
    const c = document.createElement("canvas");
    c.width = c.height = size;
    const ctx = c.getContext("2d")!;
    const s = Math.min(img.width, img.height);
    ctx.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
    for (const q of [0.85, 0.7, 0.55, 0.4]) {
      const out = c.toDataURL("image/jpeg", q);
      if (out.length < 38_000) return out;
    }
    throw new Error("Image is too detailed; try another");
  } finally {
    URL.revokeObjectURL(url);
  }
}

function Account() {
  const { p, user } = usePlatform();
  const { run, busy } = useAction();
  const toast = useToast();
  const kyc = p.kycFor(user!.id);
  const fileRef = useRef<HTMLInputElement>(null);
  const [prof, setProf] = useState({ name: user!.name, phone: user!.phone });
  const [pw, setPw] = useState({ current: "", next: "" });
  const [k, setK] = useState({ legalName: user!.name, country: "Sri Lanka", documentType: "NATIONAL_ID" as KycSubmission["documentType"], documentNumber: "" });
  const nextIssues = pw.next ? passwordProblems(pw.next) : [];
  const needsKyc = user!.role === "USER";

  const pick = async (f: File | undefined) => {
    if (!f) return;
    try {
      const data = await toAvatar(f);
      await run(() => p.setAvatar(user!.id, data), "Profile picture updated");
    } catch (e) {
      toast("err", e instanceof Error ? e.message : String(e));
    }
    if (fileRef.current) fileRef.current.value = "";
  };

  const exportMine = () => {
    const raw = p.raw();
    const mine = {
      exportedAt: new Date().toISOString(),
      profile: user,
      rewards: raw.rewards.filter((r) => r.userId === user!.id),
      withdrawals: raw.withdrawals.filter((w) => w.userId === user!.id),
      deposits: raw.deposits.filter((d) => d.advertiserId === user!.id),
      campaigns: raw.campaigns.filter((c) => c.advertiserId === user!.id),
      kyc: raw.kyc.filter((x) => x.userId === user!.id).map(({ documentHash, ...rest }) => rest),
      notifications: raw.notifications.filter((n) => n.userId === user!.id),
      ledger: p.ledgerFor(user!.id),
    };
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(mine, null, 2)], { type: "application/json" }));
    a.download = `viewproof-${user!.username}.json`;
    a.click();
  };

  return (
    <>
      <PageHead title="Account" lead={`Signed in as @${user!.username}, ${user!.email}`} />
      <div className="grid gap-8 lg:grid-cols-2">
        <div className="space-y-8">
          <Section title="Profile">
            <div className="mb-5 flex items-center gap-4">
              <Avatar user={user!} size={64} />
              <div className="flex flex-wrap gap-2">
                <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" id="av" onChange={(e) => pick(e.target.files?.[0])} />
                <label htmlFor="av" className="btn btn-ghost cursor-pointer"><ImagePlus size={16} />{user!.avatar ? "Change picture" : "Add picture"}</label>
                {user!.avatar && <button className="btn btn-ghost" disabled={busy} onClick={() => run(() => p.setAvatar(user!.id, null), "Picture removed")}><Trash2 size={16} />Remove</button>}
              </div>
            </div>
            <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); run(() => p.updateProfile(user!.id, prof), "Profile saved"); }}>
              <div><label className="label" htmlFor="nm">Name</label><input id="nm" className="field" autoComplete="name" value={prof.name} onChange={(e) => setProf({ ...prof, name: e.target.value })} /></div>
              <div><label className="label" htmlFor="ph">Phone</label><input id="ph" type="tel" className="field" autoComplete="tel" value={prof.phone} onChange={(e) => setProf({ ...prof, phone: e.target.value })} /></div>
              <div className="grid gap-3 text-sm sm:grid-cols-2">
                <div><span className="label">Username</span><span className="font-medium">@{user!.username}</span></div>
                <div><span className="label">Member since</span><span>{new Date(user!.createdAt).toLocaleDateString()}</span></div>
              </div>
              <button className="btn btn-ghost" disabled={busy}>Save profile</button>
            </form>
          </Section>

          <Section title="Appearance">
            <p className="mb-3 text-sm text-ink-soft">Choose light, dark, or follow your device setting.</p>
            <ThemePicker />
          </Section>

          <Section title="Your data">
            <p className="mb-3 text-sm text-ink-soft">Download everything linked to your account as a JSON file.</p>
            <button className="btn btn-ghost" onClick={exportMine}><Download size={16} />Download my data</button>
          </Section>
        </div>

        <div className="space-y-8">
          {needsKyc && (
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
                    <div><label className="label" htmlFor="ct">Country</label><input id="ct" className="field" required autoComplete="country-name" value={k.country} onChange={(e) => setK({ ...k, country: e.target.value })} /></div>
                    <div><label className="label" htmlFor="dt">Document</label>
                      <select id="dt" className="field" value={k.documentType} onChange={(e) => setK({ ...k, documentType: e.target.value as KycSubmission["documentType"] })}>
                        <option value="NATIONAL_ID">National ID</option><option value="PASSPORT">Passport</option><option value="DRIVING_LICENCE">Driving licence</option>
                      </select></div>
                  </div>
                  <div><label className="label" htmlFor="dn">Document number</label><input id="dn" className="field font-mono uppercase" required value={k.documentNumber} onChange={(e) => setK({ ...k, documentNumber: e.target.value })} autoComplete="off" /></div>
                  <button className="btn btn-ink" disabled={busy}>Submit for review</button>
                </form>
              )}
            </Section>
          )}

          <Section title="Password">
            <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); run(async () => { await p.changePassword(user!.id, pw.current, pw.next); setPw({ current: "", next: "" }); }, "Password changed. Other devices were signed out."); }}>
              <PasswordField id="cp" label="Current password" value={pw.current} onChange={(v) => setPw({ ...pw, current: v })} autoComplete="current-password" />
              <PasswordField id="np" label="New password" value={pw.next} onChange={(v) => setPw({ ...pw, next: v })} autoComplete="new-password" issues={nextIssues} />
              <button className="btn btn-ghost" disabled={busy || nextIssues.length > 0 || !pw.next}>Change password</button>
            </form>
          </Section>

          <Section title="Sessions" aside={<ShieldCheck size={18} className="text-proof" />}>
            <dl className="mb-4 grid gap-3 text-sm sm:grid-cols-2">
              <div><dt className="text-ink-soft">Last login</dt><dd>{user!.lastLoginAt ? when(user!.lastLoginAt) : "—"}</dd></div>
              <div><dt className="text-ink-soft">This device</dt><dd>Signed in</dd></div>
            </dl>
            <p className="mb-3 text-sm text-ink-soft">Lost a phone or used a shared computer? Sign out everywhere else. This device stays signed in.</p>
            <button className="btn btn-danger" disabled={busy} onClick={() => confirm("Sign out of every other device?") && run(() => p.logoutEverywhere(user!.id), "Signed out on all other devices")}><LogOut size={16} />Sign out other devices</button>
          </Section>
        </div>
      </div>
    </>
  );
}
