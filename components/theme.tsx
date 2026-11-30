"use client";
import { useEffect, useState } from "react";
import { Monitor, Moon, Sun } from "lucide-react";

type Mode = "light" | "dark" | "system";
const KEY = "viewproof:theme";

/** Runs before paint (inlined in <head>) so the page never flashes the wrong theme. */
export const themeScript = `(function(){try{var m=localStorage.getItem("${KEY}")||"system";var d=m==="dark"||(m==="system"&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.dataset.theme=d?"dark":"light";}catch(e){}})();`;

function apply(mode: Mode) {
  const dark = mode === "dark" || (mode === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#0e1420" : "#16233a");
}

export function useTheme() {
  const [mode, setMode] = useState<Mode>("system");
  useEffect(() => {
    let m: Mode = "system";
    try { m = (localStorage.getItem(KEY) as Mode) || "system"; } catch { /* storage blocked */ }
    setMode(m);
    apply(m);
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const on = () => { let cur: Mode = "system"; try { cur = (localStorage.getItem(KEY) as Mode) || "system"; } catch { /* */ } if (cur === "system") apply("system"); };
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  const set = (m: Mode) => {
    setMode(m);
    try { localStorage.setItem(KEY, m); } catch { /* storage blocked */ }
    apply(m);
  };
  return { mode, set };
}

export function ThemeToggle() {
  const { mode, set } = useTheme();
  const next: Record<Mode, Mode> = { light: "dark", dark: "system", system: "light" };
  const Icon = mode === "dark" ? Moon : mode === "light" ? Sun : Monitor;
  return (
    <button type="button" className="rounded p-2 text-ink-soft hover:text-ink" onClick={() => set(next[mode])}
      aria-label={`Theme: ${mode}. Switch to ${next[mode]}`} title={`Theme: ${mode}`}>
      <Icon size={18} />
    </button>
  );
}

export function ThemePicker() {
  const { mode, set } = useTheme();
  return (
    <div role="radiogroup" aria-label="Theme" className="inline-flex rounded border border-line p-0.5">
      {([["light", Sun, "Light"], ["dark", Moon, "Dark"], ["system", Monitor, "System"]] as const).map(([m, I, l]) => (
        <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => set(m)}
          className={`inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-sm font-medium ${mode === m ? "bg-ink text-paper" : "text-ink-soft hover:text-ink"}`}>
          <I size={15} />{l}
        </button>
      ))}
    </div>
  );
}
