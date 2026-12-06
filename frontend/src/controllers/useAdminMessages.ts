"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import * as contactService from "@/services/contactService";
import { ContactMessage } from "@/models";

const errorMessage = (err: unknown, fallback: string) =>
  (err as { response?: { data?: { message?: string } } })?.response?.data?.message ?? fallback;

export function useAdminMessages() {
  const [messages, setMessages] = useState<ContactMessage[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [replyingId, setReplyingId] = useState<string | null>(null);

  const reload = () => {
    setIsLoading(true);
    return contactService
      .getContactMessages()
      .then((data) => setMessages(data))
      .catch(() => toast.error("Failed to load messages"))
      .finally(() => setIsLoading(false));
  };

  useEffect(() => {
    let ignore = false;
    contactService
      .getContactMessages()
      .then((data) => {
        if (!ignore) setMessages(data);
      })
      .catch(() => {
        if (!ignore) toast.error("Failed to load messages");
      })
      .finally(() => {
        if (!ignore) setIsLoading(false);
      });
    return () => {
      ignore = true;
    };
  }, []);

  const setRead = async (id: string, isRead: boolean) => {
    setMessages((prev) => prev.map((m) => (m._id === id ? { ...m, isRead } : m)));
    try {
      await contactService.markMessageRead(id, isRead);
    } catch {
      toast.error("Failed to update message");
      setMessages((prev) => prev.map((m) => (m._id === id ? { ...m, isRead: !isRead } : m)));
    }
  };

  const remove = async (id: string) => {
    const prev = messages;
    setMessages((current) => current.filter((m) => m._id !== id));
    try {
      await contactService.deleteContactMessage(id);
    } catch {
      toast.error("Failed to delete message");
      setMessages(prev);
    }
  };

  const reply = async (id: string, text: string) => {
    setReplyingId(id);
    try {
      const updated = await contactService.replyToMessage(id, text);
      setMessages((prev) => prev.map((m) => (m._id === id ? updated : m)));
      toast.success("Reply sent");
    } catch (err) {
      toast.error(errorMessage(err, "Failed to send reply"));
    } finally {
      setReplyingId(null);
    }
  };

  return { messages, isLoading, reload, setRead, remove, replyingId, reply };
}
