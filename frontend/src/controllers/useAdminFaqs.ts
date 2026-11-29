"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import * as faqService from "@/services/faqService";
import { Faq } from "@/models";

const errorMessage = (err: unknown, fallback: string) =>
  (err as { response?: { data?: { message?: string } } })?.response?.data?.message ?? fallback;

export function useAdminFaqs() {
  const [faqs, setFaqs] = useState<Faq[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [pendingId, setPendingId] = useState<string | null>(null);

  useEffect(() => {
    let ignore = false;
    faqService
      .getAllFaqs()
      .then((data) => { if (!ignore) setFaqs(data); })
      .catch(() => { if (!ignore) toast.error("Failed to load FAQs"); })
      .finally(() => { if (!ignore) setIsLoading(false); });
    return () => { ignore = true; };
  }, []);

  const upsert = (faq: Faq) => {
    setFaqs((prev) => {
      const exists = prev.some((f) => f.id === faq.id);
      const next = exists ? prev.map((f) => (f.id === faq.id ? faq : f)) : [...prev, faq];
      return next.sort((a, b) => a.order - b.order);
    });
  };

  const remove = async (id: string) => {
    setPendingId(id);
    try {
      await faqService.deleteFaq(id);
      setFaqs((prev) => prev.filter((f) => f.id !== id));
      toast.success("FAQ deleted");
    } catch (err) {
      toast.error(errorMessage(err, "Failed to delete FAQ"));
    } finally {
      setPendingId(null);
    }
  };

  const move = async (id: string, direction: "up" | "down") => {
    setPendingId(id);
    try {
      setFaqs(await faqService.moveFaq(id, direction));
    } catch {
      toast.error("Failed to reorder FAQs");
    } finally {
      setPendingId(null);
    }
  };

  return { faqs, isLoading, pendingId, upsert, remove, move };
}
