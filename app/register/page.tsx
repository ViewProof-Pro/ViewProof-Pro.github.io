"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAction, usePlatform } from "@/components/providers";
import { passwordProblems } from "@/lib/engine";
import { deviceFingerprint } from "@/lib/device";
import { PasswordField } from "@/components/password";

export default function Register() {
  const { p } = usePlatform();
  const router = useRouter();
  const { run, busy } = useAction();
  const [step, setStep] = useState<"form" | "otp">("form");
  const [demoOtp, setDemoOtp] = useState("");
  const [otp, setOtp] = useState("");
  const [agree, setAgree] = useState(false);
  const [f, setF] = useState({ name: "", email: "", phone: "", username: "", password: "", referralCode: "", role: "USER" as "USER" | "ADVERTISER" });

  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const ref = q.get("ref");
    const as = q.get("as");
    const verify = q.get("verify");
    setF((x) => ({ ...x, referralCode: ref ?? x.referralCode, role: as === "advertiser" ? "ADVERTISER" : x.role }));
    if (verify) {
      const u = p.raw().users.find((x) => x.email === verify.toLowerCase() || x.username === verify.toLowerCase());
      if (u && !u.emailVerified) {
        setF((x) => ({ ...x, email: u.email }));
        setStep("otp");
      }
    }
  }, [p]);

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const pwIssues = f.password ? passwordProblems(f.password) : [];

  const submit = () => run(async () => {
    const r = await p.register({ ...f, deviceFingerprint: await deviceFingerprint() });
    setDemoOtp(r.demoOtp);
    setStep("otp");
  });

  const verify = () => run(async () => {
    await p.verifyOtp(f.email, otp);
    router.push("/login/");
  }, "Email verified. Log in to start.");

  if (step === "otp") {
    return (
      <form className="panel mx-auto max-w-md space-y-4 p-6 md:p-8" onSubmit={(e) => { e.preventDefault(); verify(); }}>
        <h1 className="text-3xl font-bold">Check your email</h1>
        <p className="text-ink-soft">Enter the 6-digit code we sent to {f.email}.</p>
        {demoOtp && (
          <div className="rounded border border-cobalt/30 bg-cobalt-tint px-4 py-3 text-sm">
            This demo can&apos;t send email, so here is your code: <strong className="num tracking-widest">{demoOtp}</strong>
          </div>
        )}
        <input className="field num text-center text-2xl tracking-[0.5em]" inputMode="numeric" maxLength={6} required value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))} aria-label="Verification code" autoComplete="one-time-code" />
        <button className="btn btn-ink w-full" disabled={busy || otp.length !== 6}>Verify email</button>
        <button type="button" className="text-sm text-cobalt hover:underline" onClick={() => run(async () => setDemoOtp((await p.resendOtp(f.email)).demoOtp), "New code sent")}>
          Send a new code
        </button>
      </form>
    );
  }

  return (
    <form className="panel mx-auto max-w-xl space-y-5 p-6 md:p-8" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <h1 className="text-3xl font-bold">Create your account</h1>
      <fieldset>
        <legend className="label">I want to</legend>
        <div className="grid grid-cols-2 gap-2">
          {([["USER", "Watch ads and earn"], ["ADVERTISER", "Run ad campaigns"]] as const).map(([v, l]) => (
            <label key={v} className={`cursor-pointer rounded border px-3 py-2.5 text-sm font-medium ${f.role === v ? "border-ink bg-ink text-paper" : "border-line bg-sheet"}`}>
              <input type="radio" name="role" className="sr-only" checked={f.role === v} onChange={() => setF({ ...f, role: v })} />
              {l}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-4 md:grid-cols-2">
        <div><label className="label" htmlFor="name">{f.role === "ADVERTISER" ? "Business or contact name" : "Full name"}</label><input id="name" className="field" required value={f.name} onChange={set("name")} autoComplete="name" /></div>
        <div><label className="label" htmlFor="username">Username</label><input id="username" className="field" required value={f.username} onChange={set("username")} autoComplete="username" /></div>
        <div><label className="label" htmlFor="email">Email</label><input id="email" type="email" className="field" required value={f.email} onChange={set("email")} autoComplete="email" /></div>
        <div><label className="label" htmlFor="phone">Phone</label><input id="phone" type="tel" className="field" required value={f.phone} onChange={set("phone")} placeholder="+94 77 123 4567" autoComplete="tel" /></div>
      </div>
      <PasswordField id="password" label="Password" value={f.password} onChange={(v) => setF({ ...f, password: v })} autoComplete="new-password" issues={pwIssues} />
      <label className="flex items-start gap-2 text-sm text-ink-soft">
        <input type="checkbox" required className="mt-1" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
        <span>I agree to the <Link href="/terms/" className="text-cobalt hover:underline">terms</Link> and have read the <Link href="/privacy/" className="text-cobalt hover:underline">privacy notice</Link>.</span>
      </label>
      {f.role === "USER" && (
        <div>
          <label className="label" htmlFor="ref">Invite code (optional)</label>
          <input id="ref" className="field uppercase" value={f.referralCode} onChange={set("referralCode")} placeholder="VPXXXXXX" />
        </div>
      )}
      <button className="btn btn-ink w-full" disabled={busy || pwIssues.length > 0 || !agree}>{busy ? "Creating…" : "Create account"}</button>
      <p className="text-sm text-ink-soft">Already registered? <Link href="/login/" className="text-cobalt hover:underline">Log in</Link></p>
    </form>
  );
}
