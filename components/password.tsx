"use client";
import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";

/** Password input with a show/hide toggle and optional strength hints. */
export function PasswordField({ id, label, value, onChange, autoComplete, issues, required = true }: {
  id: string; label: string; value: string; onChange: (v: string) => void; autoComplete: string; issues?: string[]; required?: boolean;
}) {
  const [show, setShow] = useState(false);
  const score = issues ? 5 - issues.length : 0;
  return (
    <div>
      <label className="label" htmlFor={id}>{label}</label>
      <div className="relative">
        <input id={id} type={show ? "text" : "password"} className="field !pr-10" required={required} autoComplete={autoComplete}
          value={value} onChange={(e) => onChange(e.target.value)} aria-describedby={issues ? `${id}-hint` : undefined} />
        <button type="button" className="absolute right-1 top-1/2 -translate-y-1/2 rounded p-1.5 text-ink-faint hover:text-ink"
          onClick={() => setShow((s) => !s)} aria-label={show ? "Hide password" : "Show password"} aria-pressed={show}>
          {show ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </div>
      {issues && (
        <>
          {value && (
            <div className="mt-1.5 flex gap-1" aria-hidden>
              {[1, 2, 3, 4, 5].map((i) => <span key={i} className={`h-1 flex-1 rounded ${i <= score ? (score >= 5 ? "bg-proof" : score >= 3 ? "bg-pending" : "bg-alert") : "bg-line"}`} />)}
            </div>
          )}
          <p id={`${id}-hint`} className={`mt-1 text-xs ${value && issues.length ? "text-pending" : "text-ink-faint"}`}>
            {value && issues.length ? `Still needs ${issues.join(", ")}.` : "8+ characters with upper and lower case, a number and a symbol."}
          </p>
        </>
      )}
    </div>
  );
}
