import { api } from "@/lib/api";
import { SiteContactInfo, SiteEmailRouting, SiteFirstOrderDiscount, SiteSettings, SiteSocialLinks } from "@/models";

// Used by the public layout/pages and the WhatsApp chat button. Nothing is
// shown unless an admin actually set it in Site Settings — no hardcoded
// fallback. An unset field (or a failed request) comes back empty, and
// every consumer (Navbar/Footer/ContactView/ChatButtons) hides that element
// rather than displaying a placeholder.
export const getSocialLinks = async (): Promise<SiteSocialLinks> => {
  try {
    const { data } = await api.get<{ social: Partial<SiteSocialLinks> }>("/settings");
    return {
      facebookUrl: data.social.facebookUrl ?? "",
      instagramUrl: data.social.instagramUrl ?? "",
      whatsappNumber: data.social.whatsappNumber ?? "",
    };
  } catch {
    return { facebookUrl: "", instagramUrl: "", whatsappNumber: "" };
  }
};

export const getContactInfo = async (): Promise<SiteContactInfo> => {
  try {
    const { data } = await api.get<{ contact: Partial<SiteContactInfo> }>("/settings");
    return {
      phone: data.contact.phone ?? "",
      email: data.contact.email ?? "",
      address: data.contact.address ?? "",
    };
  } catch {
    return { phone: "", email: "", address: "" };
  }
};

// Full admin only, from here down.
export const getAdminSiteSettings = async (): Promise<SiteSettings> => {
  const { data } = await api.get<SiteSettings>("/settings/admin");
  return data;
};

export interface SiteSettingsInput {
  social: SiteSocialLinks;
  emailRouting: SiteEmailRouting;
  contact: SiteContactInfo;
  firstOrderDiscount: SiteFirstOrderDiscount;
}

export const updateSiteSettings = async (input: SiteSettingsInput): Promise<SiteSettings> => {
  const { data } = await api.put<SiteSettings>("/settings", input);
  return data;
};
