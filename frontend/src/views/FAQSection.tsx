"use client";

import { Plus } from "lucide-react";
import { useTranslations } from "@/controllers/useTranslations";
import { toJsonLdScript } from "@/lib/jsonLd";
import { Faq } from "@/models";

// Only renders once real FAQs have been added in /admin/faqs — no
// placeholder content is shown for a store that hasn't configured any yet.
export function FAQSection({ faqs: configuredFaqs }: { faqs: Faq[] }) {
  const { t, locale } = useTranslations();
  if (configuredFaqs.length === 0) return null;
  const faqs = configuredFaqs.map((faq) => ({
    question: (locale === "bn" && faq.questionBn) || faq.question,
    answer: (locale === "bn" && faq.answerBn) || faq.answer,
  }));
  const faqJsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((faq) => ({
      "@type": "Question",
      name: faq.question,
      acceptedAnswer: { "@type": "Answer", text: faq.answer },
    })),
  };

  return (
    <section className="mx-auto max-w-3xl px-6 py-12">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: toJsonLdScript(faqJsonLd) }} />

      <h2 className="mb-6 text-center text-2xl font-semibold">
        {t("faq.heading", "Frequently Asked Questions")}
      </h2>
      <div className="flex flex-col gap-3">
        {faqs.map((faq) => (
          <details key={faq.question} className="group rounded-md border border-border bg-surface p-4">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-medium marker:content-none">
              {faq.question}
              <Plus size={16} className="shrink-0 text-muted transition-transform group-open:rotate-45" />
            </summary>
            <p className="mt-3 text-sm text-muted">{faq.answer}</p>
          </details>
        ))}
      </div>
    </section>
  );
}
