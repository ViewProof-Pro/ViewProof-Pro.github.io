"use client";
import Link from "next/link";
import { useEffect } from "react";

/** Catches rendering errors on any page so one bad record can't blank the whole app. */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <div className="mx-auto max-w-md py-24 text-center" role="alert">
      <h1 className="text-3xl font-bold">Something went wrong</h1>
      <p className="mt-2 text-ink-soft">This page hit an unexpected error. Your data is safe. Try again, or go back to the home page.</p>
      <p className="mt-3 break-words font-mono text-xs text-ink-faint">{error.message}</p>
      <div className="mt-6 flex justify-center gap-2">
        <button className="btn btn-ink" onClick={reset}>Try again</button>
        <Link href="/" className="btn btn-ghost">Go home</Link>
      </div>
    </div>
  );
}
