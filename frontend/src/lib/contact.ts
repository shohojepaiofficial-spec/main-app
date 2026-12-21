// Real contact details — every place that shows contact info (Navbar,
// Footer, ChatButtons, the Contact page) reads from here, so updating
// them is a one-file change.
export const CONTACT_PHONE_DISPLAY = "+880 1700-502013";
export const CONTACT_PHONE_TEL = "+8801700502013";
export const CONTACT_EMAIL = "hello@shohojepai.com";
// English copy — the storefront shows the Bangla version via the
// "contact.address" translation key (server/src/data/translationSeed.ts).
export const CONTACT_ADDRESS =
  "Rongdhonu Manipuri Saree Ghor, Lamabazar, opposite Madan Mohan College gate, Sylhet";
export const CONTACT_ADDRESS_KEY = "contact.address";
// Namecheap Private Email's webmail sign-in, and the store's mailboxes on
// it — the dashboard sidebar shows staff one link per address. Every
// address signs in on the same page; add a mailbox here once it exists.
export const WEBMAIL_LOGIN_URL = "https://privateemail.com/";
export const STAFF_MAILBOXES = [CONTACT_EMAIL];
// Digits only, with country code, no "+" — what wa.me links expect.
export const WHATSAPP_NUMBER = "8801700502013";

// Default social links and WhatsApp number — the real, current source of
// truth is the admin's Site Settings page (server/src/models/SiteSettings.ts,
// GET /api/settings), which services/siteSettingsService.ts#getSocialLinks
// falls back to these for until an admin sets them there, and on any
// request failure. Nothing in Navbar/Footer/ChatButtons/the homepage's
// Organization JSON-LD reads these constants directly anymore.
export const FACEBOOK_URL = "https://www.facebook.com/profile.php?id=61594292297060";
export const INSTAGRAM_URL = "https://www.instagram.com/shohoje.pai/";

// Starts a Messenger chat with the Page (the id is the one in FACEBOOK_URL)
// — what a customer gets from the chat button's Messenger option, as a
// fallback when the admin hasn't set a Facebook URL in Site Settings.
export const MESSENGER_CHAT_URL = "https://m.me/61594292297060";

// Derives the m.me chat link straight from the admin-configured Facebook
// page URL, so repointing the Facebook URL in Site Settings also repoints
// the chat bubble's Messenger option — no code change needed. Handles both
// "facebook.com/profile.php?id=123" and "facebook.com/pagename" forms. Falls
// back to MESSENGER_CHAT_URL if the URL doesn't parse or isn't set.
export function messengerChatUrlFromFacebookUrl(facebookUrl: string | undefined | null): string {
  if (!facebookUrl) return MESSENGER_CHAT_URL;
  try {
    const url = new URL(facebookUrl);
    const id = url.searchParams.get("id");
    if (id) return `https://m.me/${id}`;
    const slug = url.pathname.replace(/^\/+|\/+$/g, "");
    if (slug) return `https://m.me/${slug}`;
  } catch {
    // Not a valid URL — fall through to the default below.
  }
  return MESSENGER_CHAT_URL;
}

// The Page's Meta Business Suite inbox (Messenger + Instagram chats) —
// admin/coadmin get this from the Messenger option instead, so they can
// reply.
export const MESSENGER_INBOX_URL = "https://business.facebook.com/latest/inbox/all";
