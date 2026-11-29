import { api } from "@/lib/api";
import { Faq } from "@/models";

// Public storefront list — active FAQs only. Fails soft (empty list, which
// FAQSection falls back to its static copy for) so a backend hiccup never
// breaks the homepage.
export const getFaqs = async (): Promise<Faq[]> => {
  try {
    const { data } = await api.get<Faq[]>("/faqs");
    return data;
  } catch {
    return [];
  }
};

// Staff-side list — every FAQ, including hidden ones.
export const getAllFaqs = async (): Promise<Faq[]> => {
  const { data } = await api.get<Faq[]>("/faqs/all");
  return data;
};

export interface FaqInput {
  question: string;
  questionBn: string;
  answer: string;
  answerBn: string;
  isActive?: boolean;
}

export const createFaq = async (input: FaqInput): Promise<Faq> => {
  const { data } = await api.post<Faq>("/faqs", input);
  return data;
};

export const updateFaq = async (id: string, input: FaqInput): Promise<Faq> => {
  const { data } = await api.put<Faq>(`/faqs/${id}`, input);
  return data;
};

export const moveFaq = async (id: string, direction: "up" | "down"): Promise<Faq[]> => {
  const { data } = await api.patch<Faq[]>(`/faqs/${id}/move`, { direction });
  return data;
};

export const deleteFaq = async (id: string): Promise<void> => {
  await api.delete(`/faqs/${id}`);
};
