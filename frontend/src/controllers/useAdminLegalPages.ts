"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import * as legalPageService from "@/services/legalPageService";
import { LegalPageSummary } from "@/models";

// Backs the /admin/legal-pages index list only — deliberately lightweight
// (no block content) so it stays fast. Editing happens one page at a time
// via useAdminLegalPageEditor on /admin/legal-pages/[slug].
export function useAdminLegalPages() {
  const [pages, setPages] = useState<LegalPageSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);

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

  return { pages, isLoading };
}
