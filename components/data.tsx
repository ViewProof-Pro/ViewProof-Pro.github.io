"use client";
import { useMemo, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ChevronsUpDown, Download, Search } from "lucide-react";
import { Empty } from "./ui";

// ───────────────────────── CSV ─────────────────────────

function csvCell(v: unknown): string {
  const s = v === null || v === undefined ? "" : String(v);
  // Neutralise spreadsheet formulas and quote when needed.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function downloadCsv(filename: string, header: string[], rows: unknown[][]) {
  const text = [header, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n");
  const blob = new Blob(["﻿" + text], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename.endsWith(".csv") ? filename : `${filename}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ───────────────────────── DataTable ─────────────────────────

export interface Column<T> {
  key: string;
  label: string;
  /** Cell content. Defaults to the sort/csv value. */
  render?: (row: T) => ReactNode;
  /** Value used for sorting, searching and CSV export. */
  value?: (row: T) => string | number | undefined | null;
  sortable?: boolean;
  className?: string;
  /** Leave out of the CSV (e.g. action buttons). */
  noCsv?: boolean;
}

export interface DataTableProps<T> {
  rows: T[];
  columns: Column<T>[];
  rowKey: (row: T) => string;
  /** File name for "Export CSV"; omit to hide the button. */
  csv?: string;
  /** Status-like filter: label → predicate. */
  filters?: { label: string; test: (row: T) => boolean }[];
  searchPlaceholder?: string;
  empty?: ReactNode;
  pageSize?: number;
  initialSort?: { key: string; dir: "asc" | "desc" };
  /** Enable checkbox selection with bulk actions rendered by this function. */
  bulk?: (selected: T[], clear: () => void) => ReactNode;
  selectable?: (row: T) => boolean;
}

export function DataTable<T>({
  rows, columns, rowKey, csv, filters, searchPlaceholder = "Search…", empty = "Nothing here yet.",
  pageSize = 25, initialSort, bulk, selectable = () => true,
}: DataTableProps<T>) {
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState(0);
  const [sort, setSort] = useState(initialSort ?? null);
  const [page, setPage] = useState(0);
  const [sel, setSel] = useState<Set<string>>(new Set());

  const val = (c: Column<T>, r: T) => (c.value ? c.value(r) : undefined);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    let out = rows;
    if (filters && filters[filter]) out = out.filter(filters[filter].test);
    if (needle) {
      out = out.filter((r) => columns.some((c) => {
        const v = val(c, r);
        return v !== undefined && v !== null && String(v).toLowerCase().includes(needle);
      }));
    }
    if (sort) {
      const col = columns.find((c) => c.key === sort.key);
      if (col) {
        out = [...out].sort((a, b) => {
          const x = val(col, a), y = val(col, b);
          const cmp = typeof x === "number" && typeof y === "number" ? x - y : String(x ?? "").localeCompare(String(y ?? ""), undefined, { numeric: true });
          return sort.dir === "asc" ? cmp : -cmp;
        });
      }
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, q, filter, sort, columns, filters]);

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const cur = Math.min(page, pages - 1);
  const shown = filtered.slice(cur * pageSize, cur * pageSize + pageSize);
  const selectedRows = rows.filter((r) => sel.has(rowKey(r)));
  const pageSelectable = shown.filter(selectable);
  const allOnPage = pageSelectable.length > 0 && pageSelectable.every((r) => sel.has(rowKey(r)));

  const toggleSort = (key: string) =>
    setSort((s) => (s?.key === key ? (s.dir === "asc" ? { key, dir: "desc" } : null) : { key, dir: "asc" }));

  const exportCsv = () => {
    const cols = columns.filter((c) => !c.noCsv && c.value);
    downloadCsv(csv!, cols.map((c) => c.label), filtered.map((r) => cols.map((c) => val(c, r))));
  };

  return (
    <div>
      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center">
        <label className="relative flex-1">
          <span className="sr-only">Search</span>
          <Search size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-faint" />
          <input className="field !pl-8" type="search" placeholder={searchPlaceholder} value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} />
        </label>
        {filters && (
          <label className="sm:w-48">
            <span className="sr-only">Filter</span>
            <select className="field" value={filter} onChange={(e) => { setFilter(Number(e.target.value)); setPage(0); }}>
              {filters.map((f, i) => <option key={f.label} value={i}>{f.label}</option>)}
            </select>
          </label>
        )}
        {csv && <button type="button" className="btn btn-ghost shrink-0" onClick={exportCsv} disabled={!filtered.length}><Download size={15} />Export CSV</button>}
      </div>

      {bulk && selectedRows.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded border border-cobalt/40 bg-cobalt-tint px-3 py-2 text-sm">
          <span className="font-medium">{selectedRows.length} selected</span>
          {bulk(selectedRows, () => setSel(new Set()))}
          <button type="button" className="ml-auto text-cobalt hover:underline" onClick={() => setSel(new Set())}>Clear</button>
        </div>
      )}

      {filtered.length === 0 ? <Empty>{q ? `No results for “${q}”.` : empty}</Empty> : (
        <div className="panel overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-b border-line bg-paper/60 text-ink-soft">
              <tr>
                {bulk && (
                  <th className="w-10 px-4 py-2">
                    <input type="checkbox" aria-label="Select all on this page" checked={allOnPage} disabled={!pageSelectable.length}
                      onChange={(e) => setSel((s) => { const n = new Set(s); pageSelectable.forEach((r) => (e.target.checked ? n.add(rowKey(r)) : n.delete(rowKey(r)))); return n; })} />
                  </th>
                )}
                {columns.map((c) => (
                  <th key={c.key} className={`px-4 py-2 font-medium ${c.className ?? ""}`} aria-sort={sort?.key === c.key ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}>
                    {c.sortable !== false && c.value ? (
                      <button type="button" className="inline-flex items-center gap-1 hover:text-ink" onClick={() => toggleSort(c.key)}>
                        {c.label}
                        {sort?.key === c.key ? (sort.dir === "asc" ? <ArrowUp size={13} /> : <ArrowDown size={13} />) : <ChevronsUpDown size={13} className="opacity-40" />}
                      </button>
                    ) : c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {shown.map((r) => {
                const k = rowKey(r);
                return (
                  <tr key={k} className={sel.has(k) ? "bg-cobalt-tint/40" : undefined}>
                    {bulk && (
                      <td className="px-4 py-2.5 align-top">
                        {selectable(r) && <input type="checkbox" aria-label="Select row" checked={sel.has(k)} onChange={(e) => setSel((s) => { const n = new Set(s); if (e.target.checked) n.add(k); else n.delete(k); return n; })} />}
                      </td>
                    )}
                    {columns.map((c) => <td key={c.key} className={`px-4 py-2.5 align-top ${c.className ?? ""}`}>{c.render ? c.render(r) : String(val(c, r) ?? "—")}</td>)}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {pages > 1 && (
        <div className="mt-3 flex items-center justify-between text-sm text-ink-soft">
          <span className="num">{cur * pageSize + 1}–{Math.min(filtered.length, (cur + 1) * pageSize)} of {filtered.length}</span>
          <div className="flex gap-2">
            <button type="button" className="btn btn-ghost !px-3 !py-1" disabled={cur === 0} onClick={() => setPage(cur - 1)}>Previous</button>
            <button type="button" className="btn btn-ghost !px-3 !py-1" disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)}>Next</button>
          </div>
        </div>
      )}
    </div>
  );
}

// ───────────────────────── Charts ─────────────────────────

export interface Series {
  label: string;
  /** CSS colour, e.g. "var(--color-proof)". */
  color: string;
  values: number[];
}

/**
 * Small accessible bar chart (stacked when several series). Pure SVG, follows
 * the theme, and has a hidden data table for screen readers.
 */
export function BarChart({ days, series, format = (n) => String(n), height = 160, title }: {
  days: number[]; series: Series[]; format?: (n: number) => string; height?: number; title: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const totals = days.map((_, i) => series.reduce((s, x) => s + Math.max(0, x.values[i] ?? 0), 0));
  const max = Math.max(1, ...totals);
  const W = 100 / days.length;
  const label = (d: number) => new Date(d).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  const h = hover ?? days.length - 1;
  return (
    <figure>
      <figcaption className="mb-2 flex flex-wrap items-baseline justify-between gap-2 text-sm">
        <span className="text-ink-soft">{title}</span>
        <span className="num">
          <span className="text-ink-faint">{label(days[h])}: </span>
          {series.map((s) => <span key={s.label} className="ml-2"><span className="mr-1 inline-block h-2 w-2 rounded-sm" style={{ background: s.color }} />{s.label} <strong>{format(s.values[h] ?? 0)}</strong></span>)}
        </span>
      </figcaption>
      <div className="relative" style={{ height }} onMouseLeave={() => setHover(null)} aria-hidden>
        <svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" className="h-full w-full">
          {[0.25, 0.5, 0.75].map((g) => <line key={g} x1="0" x2="100" y1={height * g} y2={height * g} stroke="var(--color-line)" strokeWidth="0.3" vectorEffect="non-scaling-stroke" />)}
          {days.map((_, i) => {
            let y = height;
            return (
              <g key={i} onMouseEnter={() => setHover(i)}>
                <rect x={i * W} y={0} width={W} height={height} fill={hover === i ? "var(--color-line)" : "transparent"} opacity={0.35} />
                {series.map((s) => {
                  const v = Math.max(0, s.values[i] ?? 0);
                  const bh = (v / max) * (height - 4);
                  y -= bh;
                  return <rect key={s.label} x={i * W + W * 0.18} y={y} width={W * 0.64} height={bh} fill={s.color} rx={0.6} />;
                })}
              </g>
            );
          })}
        </svg>
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-ink-faint" aria-hidden>
        <span>{label(days[0])}</span><span>{label(days[days.length - 1])}</span>
      </div>
      <table className="sr-only">
        <caption>{title}</caption>
        <thead><tr><th>Day</th>{series.map((s) => <th key={s.label}>{s.label}</th>)}</tr></thead>
        <tbody>{days.map((d, i) => <tr key={d}><td>{label(d)}</td>{series.map((s) => <td key={s.label}>{format(s.values[i] ?? 0)}</td>)}</tr>)}</tbody>
      </table>
    </figure>
  );
}

// ───────────────────────── KPI tile ─────────────────────────

export function Kpi({ label, value, hint, tone = "" }: { label: string; value: ReactNode; hint?: ReactNode; tone?: string }) {
  return (
    <div className="p-5">
      <dt className="text-sm text-ink-soft">{label}</dt>
      <dd className={`display num mt-1 text-2xl font-bold ${tone}`}>{value}</dd>
      {hint && <dd className="text-xs text-ink-faint">{hint}</dd>}
    </div>
  );
}
