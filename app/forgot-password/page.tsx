"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAction, usePlatform } from "@/components/providers";
import { PasswordField } from "@/components/password";
import { passwordProblems } from "@/lib/engine";

export default function ForgotPassword() {
  const { p } = usePlatform();
  const router = useRouter();
  const { run, busy } = useAction();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [demo, setDemo] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [pw, setPw] = useState("");
  const issues = pw ? passwordProblems(pw) : [];

  useEffect(() => {
    const e = new URLSearchParams(location.search).get("email");
    if (e) setEmail(e);
  }, []);

  if (step === "email") {
    return (
      <form className="panel mx-auto max-w-md space-y-4 p-6 md:p-8" onSubmit={(e) => { e.preventDefault(); run(async () => { const r = await p.requestPasswordReset(email); setDemo(r.demoCode); setStep("code"); }); }}>
        <h1 className="text-3xl font-bold">Reset your password</h1>
        <p className="text-ink-soft">Enter the email on your account and we&apos;ll send you a 6-digit code.</p>
        <div><label className="label" htmlFor="em">Email</label><input id="em" type="email" className="field" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
        <button className="btn btn-ink w-full" disabled={busy}>Send reset code</button>
        <p className="text-sm text-ink-soft">Remembered it? <Link href="/login/" className="text-cobalt hover:underline">Log in</Link></p>
      </form>
    );
  }
  return (
    <form className="panel mx-auto max-w-md space-y-4 p-6 md:p-8" onSubmit={(e) => { e.preventDefault(); run(async () => { await p.resetPassword(email, code, pw); router.push("/login/"); }, "Password reset. Log in with your new password."); }}>
      <h1 className="text-3xl font-bold">Choose a new password</h1>
      <p className="text-ink-soft">If an account exists for {email}, we sent it a code.</p>
      {demo ? (
        <div className="rounded border border-cobalt/30 bg-cobalt-tint px-4 py-3 text-sm">This demo can&apos;t send email, so here is the code: <strong className="num tracking-widest">{demo}</strong></div>
      ) : (
        <div className="rounded border border-line px-4 py-3 text-sm text-ink-soft">No code was issued. Check the email address and try again.</div>
      )}
      <div><label className="label" htmlFor="code">Reset code</label><input id="code" className="field num text-center text-xl tracking-[0.4em]" inputMode="numeric" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} autoComplete="one-time-code" /></div>
      <PasswordField id="npw" label="New password" value={pw} onChange={setPw} autoComplete="new-password" issues={issues} />
      <button className="btn btn-ink w-full" disabled={busy || code.length !== 6 || issues.length > 0 || !pw}>Reset password</button>
      <button type="button" className="text-sm text-cobalt hover:underline" onClick={() => { setStep("email"); setCode(""); }}>Use a different email</button>
    </form>
  );
}
