"use client";

import { useState } from "react";
import { format } from "date-fns";
import { Mail, MailOpen, Trash2, Send } from "lucide-react";
import { useRequirePermission } from "@/controllers/useRequirePermission";
import { useAdminMessages } from "@/controllers/useAdminMessages";
import { confirmDialog } from "@/lib/confirm";
import { CopyButton } from "@/components/ui/CopyButton";
import { ContactMessage } from "@/models";

function MessageRow({
  message,
  isReplying,
  onToggleRead,
  onDelete,
  onReply,
}: {
  message: ContactMessage;
  isReplying: boolean;
  onToggleRead: () => void;
  onDelete: () => void;
  onReply: (text: string) => void;
}) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [replyText, setReplyText] = useState("");

  const onOpen = () => {
    setIsExpanded((prev) => !prev);
    if (!message.isRead) onToggleRead();
  };

  const submitReply = () => {
    const text = replyText.trim();
    if (!text) return;
    onReply(text);
    setReplyText("");
  };

  return (
    <div className={`rounded-md border p-4 ${message.isRead ? "border-border bg-surface" : "border-primary/40 bg-primary/5"}`}>
      <div
        role="button"
        tabIndex={0}
        onClick={onOpen}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onOpen()}
        className="flex w-full cursor-pointer items-start justify-between gap-3 text-left"
      >
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 text-sm font-medium">
            {!message.isRead && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />}
            {message.subject}
          </p>
          <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-muted">
            {message.name} &middot; {message.email}
            <CopyButton value={message.email} label="email" />
          </p>
          {!isExpanded && <p className="mt-1 line-clamp-1 text-xs text-muted">{message.message}</p>}
        </div>
        <span className="shrink-0 text-[11px] text-muted">{format(new Date(message.createdAt), "PPP p")}</span>
      </div>

      {isExpanded && (
        <div className="mt-3 border-t border-border pt-3">
          <p className="whitespace-pre-wrap break-words text-sm">{message.message}</p>

          <div className="mt-3 flex flex-wrap items-center gap-3">
            <a
              href={`mailto:${message.email}`}
              className="text-xs font-medium text-primary hover:underline"
            >
              Reply by email
            </a>
            <button
              onClick={onToggleRead}
              className="flex items-center gap-1 text-xs font-medium text-muted hover:text-foreground"
            >
              {message.isRead ? <Mail size={12} /> : <MailOpen size={12} />}
              Mark as {message.isRead ? "unread" : "read"}
            </button>
            <button
              onClick={onDelete}
              className="ml-auto flex items-center gap-1 text-xs font-medium text-red-600 hover:text-red-700"
            >
              <Trash2 size={12} /> Delete
            </button>
          </div>

          <div className="mt-4 border-t border-border pt-3">
            <p className="mb-2 text-xs font-medium text-muted">Replies sent from the dashboard</p>

            {message.replies.length > 0 && (
              <ul className="mb-3 flex max-h-56 flex-col gap-2 overflow-y-auto rounded-md border border-border bg-background p-2">
                {message.replies.map((reply, index) => (
                  <li key={index} className="rounded-md bg-surface p-2 text-sm">
                    <p className="whitespace-pre-wrap break-words">{reply.text}</p>
                    <p className="mt-1 text-[11px] text-muted">
                      {reply.byName} &middot; {format(new Date(reply.at), "d MMM yyyy, h:mm a")}
                    </p>
                  </li>
                ))}
              </ul>
            )}

            <div className="flex flex-col gap-2 sm:flex-row">
              <textarea
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                rows={3}
                placeholder={`Reply to ${message.name}...`}
                className="w-full min-w-0 flex-1 rounded-md border border-border bg-background px-2 py-1.5 text-sm"
              />
              <button
                onClick={submitReply}
                disabled={isReplying || !replyText.trim()}
                className="flex shrink-0 items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground disabled:opacity-50 sm:self-start"
              >
                <Send size={12} /> {isReplying ? "Sending..." : "Send reply"}
              </button>
            </div>
            <p className="mt-1.5 text-[11px] text-muted">
              Sent as an email to {message.email}. If they reply back, it lands in the usual mailbox, not here.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

export function AdminMessagesView() {
  const { isChecking, isAllowed } = useRequirePermission("messages:manage");
  const { messages, isLoading, setRead, remove, replyingId, reply } = useAdminMessages();

  if (isChecking || !isAllowed) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center text-sm text-muted">
        Checking your session...
      </div>
    );
  }

  const onDelete = async (message: ContactMessage) => {
    const confirmed = await confirmDialog(`Delete the message from ${message.name}?`, {
      title: "Delete message",
      confirmLabel: "Delete",
      danger: true,
    });
    if (confirmed) remove(message._id);
  };

  const unreadCount = messages.filter((m) => !m.isRead).length;

  return (
    <main className="p-4 sm:p-6">
      <div className="mb-6">
        <h1 className="mb-1 text-xl font-semibold">Messages</h1>
        <p className="text-sm text-muted">
          Everything submitted through the Contact page{" "}
          {unreadCount > 0 ? `— ${unreadCount} unread` : "— all caught up"}.
        </p>
      </div>

      {isLoading ? (
        <p className="text-sm text-muted">Loading messages...</p>
      ) : messages.length === 0 ? (
        <p className="text-sm text-muted">No messages yet.</p>
      ) : (
        <div className="flex flex-col gap-3">
          {messages.map((message) => (
            <MessageRow
              key={message._id}
              message={message}
              isReplying={replyingId === message._id}
              onToggleRead={() => setRead(message._id, !message.isRead)}
              onDelete={() => onDelete(message)}
              onReply={(text) => reply(message._id, text)}
            />
          ))}
        </div>
      )}
    </main>
  );
}
