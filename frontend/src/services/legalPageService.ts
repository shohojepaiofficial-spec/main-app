import { api } from "@/lib/api";
import { LegalPage, LegalPageSlug } from "@/models";

// Public — the live page at /shipping, /returns, /privacy, /terms. Fails
// soft (null, same as it being uncustomized) so a backend hiccup never
// breaks one of these pages; the page component falls back to its own
// built-in default copy either way.
export const getLegalPage = async (slug: LegalPageSlug): Promise<LegalPage | null> => {
  try {
    const { data } = await api.get<LegalPage | null>(`/legal-pages/${slug}`);
    return data;
  } catch {
    return null;
  }
};

// Staff-side — always all four, including ones nobody has customized yet.
export const getAllLegalPages = async (): Promise<LegalPage[]> => {
  const { data } = await api.get<LegalPage[]>("/legal-pages");
  return data;
};

export interface LegalPageInput {
  title: string;
  content: string;
}

export const updateLegalPage = async (slug: LegalPageSlug, input: LegalPageInput): Promise<LegalPage> => {
  const { data } = await api.put<LegalPage>(`/legal-pages/${slug}`, input);
  return data;
};

// Removes the customization so the page shows its built-in default copy again.
export const resetLegalPage = async (slug: LegalPageSlug): Promise<void> => {
  await api.delete(`/legal-pages/${slug}`);
};
