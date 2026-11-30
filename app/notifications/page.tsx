"use client";
import { useState } from "react";
import { Bell, CheckCheck, Trash2 } from "lucide-react";
import { Empty, Guard, PageHead, ago, when } from "@/components/ui";
import { useAction, usePlatform } from "@/components/providers";
import type { Notification } from "@/lib/engine";

export default function NotificationsPage() {
  return <Guard><Notifications /></Guard>;
}

const KINDS: { id: "all" | "unread" | Notification["kind"]; label: string }[] = [
  { id: "all", label: "All" }, { id: "unread", label: "Unread" }, { id: "TRANSACTION", label: "Money" },
  { id: "SUCCESS", label: "Good news" }, { id: "ALERT", label: "Alerts" }, { id: "INBOX", label: "Codes" },
];
const DOT: Record<Notification["kind"], string> = {
  INFO: "bg-cobalt", SUCCESS: "bg-proof", WARNING: "bg-pending", ALERT: "bg-alert", TRANSACTION: "bg-proof", INBOX: "bg-ink-faint",
};

function Notifications() {
  const { p, user } = usePlatform();
  const { run, busy } = useAction();
  const [kind, setKind] = useState<(typeof KINDS)[number]["id"]>("all");
  const all = p.notificationsFor(user!.id);
  const rows = all.filter((n) => kind === "all" || (kind === "unread" ? !n.read : n.kind === kind));
  const unread = all.filter((n) => !n.read).length;
  return (
    <>
      <PageHead title="Notifications" lead={unread ? `${unread} unread` : "You're all caught up."}>
        <div className="flex gap-2">
          <button className="btn btn-ghost" disabled={busy || !unread} onClick={() => run(() => p.markRead(user!.id), "All marked read")}><CheckCheck size={16} />Mark all read</button>
          <button className="btn btn-danger" disabled={busy || !all.length} onClick={() => confirm("Delete all notifications?") && run(() => p.clearNotifications(user!.id), "Notifications cleared")}><Trash2 size={16} />Clear all</button>
        </div>
      </PageHead>
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Filter notifications">
        {KINDS.map((k) => (
          <button key={k.id} className={`rounded-full border px-3 py-1 text-sm ${kind === k.id ? "border-ink bg-ink text-paper" : "border-line text-ink-soft hover:text-ink"}`} aria-pressed={kind === k.id} onClick={() => setKind(k.id)}>{k.label}</button>
        ))}
      </div>
      {rows.length === 0 ? <Empty><Bell className="mx-auto mb-2 text-ink-faint" size={22} />Nothing here.</Empty> : (
        <ul className="panel divide-y divide-line">
          {rows.map((n) => (
            <li key={n.id} className={`flex gap-3 px-5 py-4 ${n.read ? "" : "bg-cobalt-tint/30"}`}>
              <span className={`mt-2 h-2 w-2 shrink-0 rounded-full ${DOT[n.kind]}`} aria-hidden />
              <div className="flex-1">
                <div className="font-medium">{n.title}{!n.read && <span className="sr-only"> (unread)</span>}</div>
                <div className="text-ink-soft">{n.body}</div>
                <div className="mt-1 text-xs text-ink-faint" title={when(n.createdAt)}>{ago(n.createdAt, p.now())}</div>
              </div>
              <div className="flex shrink-0 items-start gap-1">
                {!n.read && <button className="rounded px-2 py-1 text-xs text-cobalt hover:underline" onClick={() => p.markRead(user!.id, n.id)}>Mark read</button>}
                <button className="rounded p-1.5 text-ink-faint hover:text-alert" aria-label="Delete notification" onClick={() => run(() => p.deleteNotification(user!.id, n.id))}><Trash2 size={15} /></button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
