"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { formatDistanceToNowStrict } from "date-fns";
import { Bell } from "lucide-react";
import { useNotificationStore } from "@/controllers/useNotificationStore";
import { useTranslations } from "@/controllers/useTranslations";
import { AppNotification } from "@/models";

// The bell: unread count badge, and a dropdown of the latest notifications.
// Data comes from useNotificationStore (kept fresh by
// useNotificationPolling); this only renders and passes clicks back.
// The panel is portaled to document.body and positioned from the bell
// button's live bounding rect — not a DOM descendant of the sidebar/navbar,
// so it can't inherit their stacking context. A `fixed` panel nested inside
// a `sticky` scrolling ancestor can get composited into that ancestor's own
// layer in Chromium instead of the top-level viewport layer, which showed up
// as the panel rendering see-through over page content; portaling avoids
// that entirely and also keeps it correctly positioned at any viewport size
// instead of the old hardcoded per-placement offsets.
export function NotificationBell() {
  const { t } = useTranslations();
  const items = useNotificationStore((s) => s.items);
  const unreadCount = useNotificationStore((s) => s.unreadCount);
  const loaded = useNotificationStore((s) => s.loaded);
  const markRead = useNotificationStore((s) => s.markRead);
  const markAllRead = useNotificationStore((s) => s.markAllRead);
  const [isOpen, setIsOpen] = useState(false);
  const [panelPos, setPanelPos] = useState<{ top: number; left: number } | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const reposition = () => {
      const rect = buttonRef.current?.getBoundingClientRect();
      if (!rect) return;
      // Matches the panel's own w-[min(22rem,calc(100vw-1rem))] class — right-align
      // under the button by default, but clamp so it never runs off either edge
      // (the old right-anchored math pushed it fully off-screen for a bell near
      // the left edge, e.g. the dashboard sidebar).
      const panelWidth = Math.min(352, window.innerWidth - 16);
      const left = Math.min(Math.max(8, rect.right - panelWidth), window.innerWidth - panelWidth - 8);
      setPanelPos({ top: rect.bottom + 8, left });
    };
    reposition();
    const onClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (buttonRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      setIsOpen(false);
    };
    const onEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsOpen(false);
    };
    window.addEventListener("resize", reposition);
    window.addEventListener("scroll", reposition, true);
    document.addEventListener("mousedown", onClickOutside);
    document.addEventListener("keydown", onEscape);
    return () => {
      window.removeEventListener("resize", reposition);
      window.removeEventListener("scroll", reposition, true);
      document.removeEventListener("mousedown", onClickOutside);
      document.removeEventListener("keydown", onEscape);
    };
  }, [isOpen]);

  const badge = unreadCount > 9 ? "9+" : String(unreadCount);

  return (
    <div className="relative">
      <button
        ref={buttonRef}
        onClick={() => setIsOpen((v) => !v)}
        className="relative flex h-9 w-9 items-center justify-center rounded-full text-foreground hover:bg-background"
        aria-label={
          unreadCount > 0
            ? t("notifications.openWithUnread", "Notifications, {n} unread", { n: unreadCount })
            : t("notifications.open", "Notifications")
        }
        aria-haspopup="menu"
        aria-expanded={isOpen}
      >
        <Bell size={20} aria-hidden="true" />
        {unreadCount > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold leading-none text-white">
            {badge}
          </span>
        )}
      </button>

      {isOpen &&
        panelPos &&
        createPortal(
          <div
            ref={panelRef}
            style={{ top: panelPos.top, left: panelPos.left, backgroundColor: "var(--surface)", isolation: "isolate" }}
            className="fixed z-[100] w-[min(22rem,calc(100vw-1rem))] overflow-hidden rounded-md border border-border shadow-lg"
          >
            <div className="flex items-center justify-between border-b border-border bg-surface px-3 py-2">
              <p className="text-sm font-semibold">{t("notifications.title", "Notifications")}</p>
              {unreadCount > 0 && (
                <button onClick={() => markAllRead()} className="text-xs font-medium text-primary hover:underline">
                  {t("notifications.markAllRead", "Mark all as read")}
                </button>
              )}
            </div>

            <ul className="max-h-[min(26rem,70vh)] overflow-y-auto bg-surface">
              {items.length === 0 && (
                <li className="bg-surface px-3 py-8 text-center text-sm text-muted">
                  {loaded ? t("notifications.empty", "No notifications yet") : t("notifications.loading", "Loading...")}
                </li>
              )}
              {items.map((n) => (
                <NotificationRow
                  key={n._id}
                  notification={n}
                  onOpen={() => {
                    markRead(n._id);
                    setIsOpen(false);
                  }}
                />
              ))}
            </ul>
          </div>,
          document.body
        )}
    </div>
  );
}

function NotificationRow({ notification: n, onOpen }: { notification: AppNotification; onOpen: () => void }) {
  const unread = !n.readAt;
  const content = (
    <div className="flex gap-2.5">
      <span
        className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${unread ? "bg-primary" : "bg-transparent"}`}
        aria-hidden="true"
      />
      <div className="min-w-0 flex-1">
        <p className={`text-sm ${unread ? "font-semibold" : "font-medium text-muted"}`}>{n.title}</p>
        <p className="mt-0.5 text-xs text-muted">{n.body}</p>
        <p className="mt-1 text-[11px] text-muted">
          {formatDistanceToNowStrict(new Date(n.createdAt), { addSuffix: true })}
        </p>
      </div>
    </div>
  );
  const className = `block w-full border-b border-border px-3 py-2.5 text-left last:border-b-0 hover:bg-background ${unread ? "bg-primary/5" : "bg-surface"}`;

  return (
    <li>
      {n.link ? (
        <Link href={n.link} onClick={onOpen} className={className}>
          {content}
        </Link>
      ) : (
        <button onClick={onOpen} className={className}>
          {content}
        </button>
      )}
    </li>
  );
}
