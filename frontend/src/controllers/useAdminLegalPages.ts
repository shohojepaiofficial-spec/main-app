"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import * as legalPageService from "@/services/legalPageService";
import { LegalPage, LegalPageSlug } from "@/models";

export function useAdminLegalPages() {
  const [pages, setPages] = useState<LegalPage[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [savingSlug, setSavingSlug] = useState<LegalPageSlug | null>(null);

  useEffect(() => {
    let ignore = false;
    legalPageService
      .getAllLegalPages()
      .then((data) => {
        if (!ignore) setPages(data);
      })
      .catch(() => {
        if (!ignore) toast.error("Failed to load pages");
      })
      .finally(() => {
        if (!ignore) setIsLoading(false);
      });
    return () => {
      ignore = true;
    };
  }, []);

  const save = async (slug: LegalPageSlug, input: legalPageService.LegalPageInput) => {
    setSavingSlug(slug);
    try {
      const updated = await legalPageService.updateLegalPage(slug, input);
      setPages((prev) => prev.map((page) => (page.slug === slug ? { ...updated, isCustomized: true } : page)));
      toast.success("Saved");
    } catch {
      toast.error("Failed to save");
    } finally {
      setSavingSlug(null);
    }
  };

  const reset = async (slug: LegalPageSlug) => {
    setSavingSlug(slug);
    try {
      await legalPageService.resetLegalPage(slug);
      setPages((prev) => prev.map((page) => (page.slug === slug ? { ...page, content: "", isCustomized: false } : page)));
      toast.success("Reset to default");
    } catch {
      toast.error("Failed to reset");
    } finally {
      setSavingSlug(null);
    }
  };

  return { pages, isLoading, savingSlug, save, reset };
}
