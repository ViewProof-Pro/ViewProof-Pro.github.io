"use client";
import Link from "next/link";
import { PasswordField } from "@/components/password";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAction, usePlatform, useToast } from "@/components/providers";
import { DEMO_ACCOUNTS } from "@/lib/engine";

export default function Login() {
  const { p } = usePlatform();
  const router = useRouter();
  const toast = useToast();
  const { run, busy } = useAction();
  const [id, setId] = useState("");
  const [pw, setPw] = useState("");

  const go = async (identifier: string, password: string) => {
    try {
      const u = await p.login(identifier, password);
      toast("ok", `Welcome back, ${u.name.split(" ")[0]}`);
      router.push(u.role === "ADMIN" ? "/admin/" : u.role === "ADVERTISER" ? "/advertiser/" : "/watch/");
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (msg === "VERIFY_EMAIL") {
        router.push(`/register/?verify=${encodeURIComponent(identifier)}`);
        return;
      }
      toast("err", msg);
    }
  };

  return (
    <div className="mx-auto grid max-w-4xl gap-10 md:grid-cols-2">
      <form className="panel space-y-4 p-6 md:p-8" onSubmit={(e) => { e.preventDefault(); run(() => go(id, pw)); }}>
        <h1 className="text-3xl font-bold">Log in</h1>
        <div>
          <label className="label" htmlFor="id">Email or username</label>
          <input id="id" className="field" autoComplete="username" required value={id} onChange={(e) => setId(e.target.value)} />
        </div>
        <PasswordField id="pw" label="Password" value={pw} onChange={setPw} autoComplete="current-password" />
        <div className="-mt-2 text-right text-sm"><Link href={`/forgot-password/${id.includes("@") ? `?email=${encodeURIComponent(id)}` : ""}`} className="text-cobalt hover:underline">Forgot password?</Link></div>
        <button className="btn btn-ink w-full" disabled={busy}>{busy ? "Checking…" : "Log in"}</button>
        <p className="text-sm text-ink-soft">New here? <Link href="/register/" className="text-cobalt hover:underline">Create an account</Link></p>
      </form>
      <div className="self-center">
        <h2 className="text-xl font-semibold">Try a demo account</h2>
        <p className="mt-1 text-ink-soft">Each role sees a different part of the product. Switch any time by logging out.</p>
        <ul className="mt-5 space-y-3">
          {DEMO_ACCOUNTS.map((a) => (
            <li key={a.email}>
              <button disabled={busy} className="panel flex w-full items-center justify-between px-4 py-3 text-left hover:border-ink-faint" onClick={() => run(() => go(a.email, a.password))}>
                <span>
                  <span className="block font-semibold">{a.label}</span>
                  <span className="text-sm text-ink-soft">{a.email}</span>
                </span>
                <span className="text-sm font-medium text-cobalt">Log in</span>
              </button>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-xs text-ink-faint">Demo password for each is shown in the README. Two more viewers, bob and carol, use Viewer#ViewProof1.</p>
      </div>
    </div>
  );
}
