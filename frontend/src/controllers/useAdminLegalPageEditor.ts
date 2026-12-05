"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import * as legalPageService from "@/services/legalPageService";
import { LegalBlock, LegalPage, LegalPageSlug } from "@/models";

// Backs a single page's editor at /admin/legal-pages/[slug] — only this
// page's content is ever fetched, not the other three.
export function useAdminLegalPageEditor(slug: LegalPageSlug) {
  const [page, setPage] = useState<LegalPage | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);

  useEffect(() => {
    let ignore = false;
    legalPageService
      .getLegalPageForEdit(slug)
      .then((data) => {
        if (!ignore) setPage(data);
      })
      .catch(() => {
        if (!ignore) toast.error("Failed to load page");
      })
      .finally(() => {
        if (!ignore) setIsLoading(false);
      });
    return () => {
      ignore = true;
    };
  }, [slug]);

  const save = async (input: { title: string; blocks: LegalBlock[] }) => {
    setIsSaving(true);
    try {
      const updated = await legalPageService.updateLegalPage(slug, input);
      setPage({ ...updated, isCustomized: true });
      toast.success("Saved");
      return true;
    } catch {
      toast.error("Failed to save");
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  const reset = async () => {
    setIsSaving(true);
    try {
      await legalPageService.resetLegalPage(slug);
      const fresh = await legalPageService.getLegalPageForEdit(slug);
      setPage(fresh);
      toast.success("Reset to default");
    } catch {
      toast.error("Failed to reset");
    } finally {
      setIsSaving(false);
    }
  };

  const uploadImage = async (file: File): Promise<string | null> => {
    setIsUploadingImage(true);
    try {
      return await legalPageService.uploadLegalPageImage(slug, file);
    } catch {
      toast.error("Failed to upload image");
      return null;
    } finally {
      setIsUploadingImage(false);
    }
  };

  return { page, isLoading, isSaving, isUploadingImage, save, reset, uploadImage };
}
