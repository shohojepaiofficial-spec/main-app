"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import toast from "react-hot-toast";

// Small inline "copy to clipboard" icon button — meant to sit right beside a
// piece of text (an email, a phone number) the admin frequently needs to
// paste elsewhere (WhatsApp, a reply, a spreadsheet) rather than retype.
export function CopyButton({ value, label = "value" }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  const onCopy = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error(`Couldn't copy — copy the ${label} manually`);
    }
  };

  return (
    <button
      type="button"
      onClick={onCopy}
      title={`Copy ${label}`}
      aria-label={`Copy ${label}`}
      className="inline-flex shrink-0 items-center text-muted hover:text-foreground"
    >
      {copied ? <Check size={12} className="text-green-600" /> : <Copy size={12} />}
    </button>
  );
}
