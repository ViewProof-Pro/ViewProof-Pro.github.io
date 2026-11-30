"use client";
import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { SplitReceipt } from "@/components/receipt";
import { FAQ } from "@/lib/content";

export default function HowItWorks() {
  const [open, setOpen] = useState(0);
  return (
    <div className="grid gap-12 lg:grid-cols-[1.4fr_1fr]">
      <div>
        <h1 className="text-4xl font-bold">How we make money</h1>
        <p className="mt-3 max-w-2xl text-lg text-ink-soft">
          ViewProof sells verified attention to advertisers and shares the revenue from each view. Here is exactly how that works.
        </p>
        <div className="mt-8 divide-y divide-line border-y border-line">
          {FAQ.map((f, i) => (
            <div key={f.q}>
              <button className="flex w-full items-center justify-between gap-4 py-4 text-left text-lg font-semibold" aria-expanded={open === i} onClick={() => setOpen(open === i ? -1 : i)}>
                {f.q}
                <ChevronDown size={18} className={`shrink-0 transition-transform ${open === i ? "rotate-180" : ""}`} />
              </button>
              {open === i && <p className="max-w-[68ch] pb-5 text-ink-soft">{f.a}</p>}
            </div>
          ))}
        </div>
      </div>
      <aside className="lg:sticky lg:top-24 lg:self-start">
        <SplitReceipt />
      </aside>
    </div>
  );
}
