// Facebook Page posts and Instagram posts both go through Meta's Graph API
// using the same Page access token, so they share this one file. Needed
// env vars (see server/.env.example):
//   FACEBOOK_PAGE_ID              — the numeric id of the Facebook Page to post to
//   FACEBOOK_PAGE_ACCESS_TOKEN    — a Page access token with pages_manage_posts
//                                   (+ instagram_content_publish for IG) scope
//   INSTAGRAM_BUSINESS_ACCOUNT_ID — the Instagram Business account connected
//                                   to that same Page
//
// A single self-owned Page/app can use these without Meta's App Review — add
// your own Facebook/Instagram accounts as "testers" on the app in
// developers.facebook.com and generate a long-lived Page token from there.
const GRAPH_VERSION = "v26.0";
const GRAPH_BASE = `https://graph.facebook.com/${GRAPH_VERSION}`;

export function isFacebookConfigured(): boolean {
  return !!(process.env.FACEBOOK_PAGE_ID && process.env.FACEBOOK_PAGE_ACCESS_TOKEN);
}

export function isInstagramConfigured(): boolean {
  return !!(process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID && process.env.FACEBOOK_PAGE_ACCESS_TOKEN);
}

async function graphPost(path: string, params: Record<string, string>): Promise<{ id: string }> {
  const url = `${GRAPH_BASE}/${path}?${new URLSearchParams(params).toString()}`;
  const res = await fetch(url, { method: "POST" });
  const data = (await res.json()) as { id: string; error?: { message?: string; code?: number } };
  if (!res.ok) {
    // Code 190 is Meta's generic "the access token is invalid/expired" —
    // almost always means FACEBOOK_PAGE_ACCESS_TOKEN was a regular
    // ~60-day token instead of a non-expiring System User one (see
    // server/.env.example). Surfacing that up front saves re-discovering it
    // from Meta's much vaguer raw message.
    if (data?.error?.code === 190) {
      throw new Error(
        "Facebook/Instagram token expired — generate a non-expiring System User token (see FACEBOOK_PAGE_ACCESS_TOKEN in server/.env.example) and update it in Railway."
      );
    }
    throw new Error(data?.error?.message || `Meta Graph API error (${res.status})`);
  }
  return data;
}

// Posts photo(s) with the caption if any images are given, otherwise a
// plain text (+ optional link) post to the Page's feed. More than one image
// becomes a single multi-photo post (Facebook's equivalent of a carousel):
// each photo is uploaded unpublished first, then attached to one /feed post
// via `attached_media` — Facebook has no dedicated "carousel" endpoint the
// way Instagram does.
export async function postToFacebook(caption: string, imageUrls: string[] = [], link?: string): Promise<string> {
  const pageId = process.env.FACEBOOK_PAGE_ID as string;
  const accessToken = process.env.FACEBOOK_PAGE_ACCESS_TOKEN as string;

  // The /photos and /feed-with-attached_media endpoints have no separate
  // "link" field the way a plain /feed text post does below — Meta only
  // turns a bare `link` param into a clickable preview card for a
  // link-only post, never one with photos. Appending it to the caption
  // text is the only way it shows up on the post at all.
  const captionWithLink = link ? `${caption}\n\n${link}` : caption;

  if (imageUrls.length === 1) {
    const data = await graphPost(`${pageId}/photos`, {
      url: imageUrls[0],
      caption: captionWithLink,
      access_token: accessToken,
    });
    return data.id;
  }

  if (imageUrls.length > 1) {
    const uploaded = await Promise.all(
      imageUrls.map((url) =>
        graphPost(`${pageId}/photos`, { url, published: "false", access_token: accessToken })
      )
    );
    const data = await graphPost(`${pageId}/feed`, {
      message: captionWithLink,
      attached_media: JSON.stringify(uploaded.map((p) => ({ media_fbid: p.id }))),
      access_token: accessToken,
    });
    return data.id;
  }

  const data = await graphPost(`${pageId}/feed`, {
    message: caption,
    ...(link ? { link } : {}),
    access_token: accessToken,
  });
  return data.id;
}

// Instagram Graph API publishing is always two-step (create a media
// container, then publish it) and always needs at least one image — there's
// no text-only Instagram post. Each `imageUrls` entry must be a publicly
// reachable https URL (Meta's servers fetch it directly) — see
// SERVER_PUBLIC_URL in server/.env.example; a localhost URL won't work here.
// Instagram captions have no clickable-link field at all (unlike Facebook's
// `/feed`), so — same as the photo case above — the only way a link shows up
// is as plain text appended to the caption; it won't be tappable, which is a
// platform limitation, not something this code can work around.
//
// 2+ images (up to Instagram's own cap of 10) become a carousel: each image
// is first created as a child container (`is_carousel_item: true`, no
// caption of its own), then one parent container of `media_type: CAROUSEL`
// lists them as `children` and carries the real caption, then that's
// published — same two-step shape as a single image, just with an extra
// container layer.
export async function postToInstagram(caption: string, imageUrls: string[], link?: string): Promise<string> {
  const igUserId = process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID as string;
  const accessToken = process.env.FACEBOOK_PAGE_ACCESS_TOKEN as string;

  const fullCaption = link ? `${caption}\n\n${link}` : caption;

  let creationId: string;
  if (imageUrls.length > 1) {
    const children = await Promise.all(
      imageUrls.map((url) =>
        graphPost(`${igUserId}/media`, {
          image_url: url,
          is_carousel_item: "true",
          access_token: accessToken,
        })
      )
    );
    const container = await graphPost(`${igUserId}/media`, {
      media_type: "CAROUSEL",
      children: children.map((c) => c.id).join(","),
      caption: fullCaption,
      access_token: accessToken,
    });
    creationId = container.id;
  } else {
    const container = await graphPost(`${igUserId}/media`, {
      image_url: imageUrls[0],
      caption: fullCaption,
      access_token: accessToken,
    });
    creationId = container.id;
  }

  const published = await graphPost(`${igUserId}/media_publish`, {
    creation_id: creationId,
    access_token: accessToken,
  });
  return published.id;
}
