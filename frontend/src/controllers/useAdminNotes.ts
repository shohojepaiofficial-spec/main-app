"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import * as adminNoteService from "@/services/adminNoteService";
import { AdminNote } from "@/models";

const errorMessage = (err: unknown, fallback: string) =>
  (err as { response?: { data?: { message?: string } } })?.response?.data?.message ?? fallback;

export function useAdminNotes() {
  const [notes, setNotes] = useState<AdminNote[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [pendingId, setPendingId] = useState<string | null>(null);

  useEffect(() => {
    let ignore = false;
    adminNoteService
      .getAdminNotes()
      .then((data) => { if (!ignore) setNotes(data); })
      .catch(() => { if (!ignore) toast.error("Failed to load notes"); })
      .finally(() => { if (!ignore) setIsLoading(false); });
    return () => { ignore = true; };
  }, []);

  const upsert = (note: AdminNote) => {
    setNotes((prev) => {
      const exists = prev.some((n) => n._id === note._id);
      const next = exists ? prev.map((n) => (n._id === note._id ? note : n)) : [note, ...prev];
      return next.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    });
  };

  const remove = async (id: string) => {
    setPendingId(id);
    try {
      await adminNoteService.deleteAdminNote(id);
      setNotes((prev) => prev.filter((n) => n._id !== id));
      toast.success("Note deleted");
    } catch (err) {
      toast.error(errorMessage(err, "Failed to delete note"));
    } finally {
      setPendingId(null);
    }
  };

  return { notes, isLoading, pendingId, upsert, remove };
}
