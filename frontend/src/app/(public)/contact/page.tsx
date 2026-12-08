import type { Metadata } from "next";
import { ContactView } from "@/views/ContactView";
import { getSocialLinks, getContactInfo } from "@/services/siteSettingsService";

const title = "Contact Us";
const description = "Get in touch with our team.";

export const metadata: Metadata = {
  title,
  description,
  // No `images` here — app/opengraph-image.tsx generates the default
  // branded image automatically for any page that doesn't set its own.
  alternates: { canonical: "/contact" },
  openGraph: { title, description, url: "/contact" },
  twitter: { title, description },
};

export default async function ContactPage() {
  const [social, contact] = await Promise.all([getSocialLinks(), getContactInfo()]);
  return <ContactView whatsappNumber={social.whatsappNumber} contact={contact} />;
}
