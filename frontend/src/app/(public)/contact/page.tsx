import type { Metadata } from "next";
import { ContactView } from "@/views/ContactView";
import { getSocialLinks, getContactInfo } from "@/services/siteSettingsService";
import { DEFAULT_OG_IMAGE } from "@/lib/seo";

const title = "Contact Us";
const description = "Get in touch with our team.";

export const metadata: Metadata = {
  title,
  description,
  // Explicit images: Next doesn't merge openGraph.images from the root
  // layout once a page sets its own openGraph object — see DEFAULT_OG_IMAGE.
  alternates: { canonical: "/contact" },
  openGraph: { title, description, url: "/contact", images: [DEFAULT_OG_IMAGE] },
  twitter: { title, description, images: [DEFAULT_OG_IMAGE.url] },
};

export default async function ContactPage() {
  const [social, contact] = await Promise.all([getSocialLinks(), getContactInfo()]);
  return <ContactView whatsappNumber={social.whatsappNumber} contact={contact} />;
}
