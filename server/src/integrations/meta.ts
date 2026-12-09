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

async function graphGet(path: string, params: Record<string, string>): Promise<Record<string, unknown>> {
  const url = `${GRAPH_BASE}/${path}?${new URLSearchParams(params).toString()}`;
  const res = await fetch(url);
  const data = (await res.json()) as Record<string, unknown> & { error?: { message?: string } };
  if (!res.ok) throw new Error(data?.error?.message || `Meta Graph API error (${res.status})`);
  return data;
}

// A media container's image is fetched and processed by Instagram
// asynchronously after /media returns its id — publishing (or, for a
// carousel, attaching a child to its parent) before that finishes is what
// Meta's vague "Media ID is not available" error actually means in
// practice. Polls status_code instead of guessing a fixed delay; most
// containers finish in a second or two, but a slow fetch of our own image
// URL can take longer, especially for several images in one carousel.
async function waitUntilContainerReady(containerId: string, accessToken: string): Promise<void> {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    const { status_code } = (await graphGet(containerId, { fields: "status_code", access_token: accessToken })) as { status_code?: string };
    if (status_code === "FINISHED") return;
    if (status_code === "ERROR" || status_code === "EXPIRED") {
      throw new Error(`Instagram couldn't process one of this post's images (container ${containerId}: ${status_code})`);
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  throw new Error("Instagram is still processing this post's images after a minute — please try publishing again shortly.");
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
// Instagram feed posts have no clickable-link field at all (unlike
// Facebook's `/feed`) — a link pasted into the caption just renders as dead
// text, so callers shouldn't pass one here; direct traffic via the account's
// bio link or a Story link sticker instead (see the note in AdminAdFormModal).
//
// 2+ images (up to Instagram's own cap of 10) become a carousel: each image
// is first created as a child container (`is_carousel_item: true`, no
// caption of its own), then one parent container of `media_type: CAROUSEL`
// lists them as `children` and carries the real caption, then that's
// published — same two-step shape as a single image, just with an extra
// container layer.
export async function postToInstagram(caption: string, imageUrls: string[]): Promise<string> {
  const igUserId = process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID as string;
  const accessToken = process.env.FACEBOOK_PAGE_ACCESS_TOKEN as string;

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
    // Each child must finish processing before the parent carousel
    // container can reference it (see waitUntilContainerReady above).
    await Promise.all(children.map((c) => waitUntilContainerReady(c.id, accessToken)));
    const container = await graphPost(`${igUserId}/media`, {
      media_type: "CAROUSEL",
      children: children.map((c) => c.id).join(","),
      caption,
      access_token: accessToken,
    });
    creationId = container.id;
  } else {
    const container = await graphPost(`${igUserId}/media`, {
      image_url: imageUrls[0],
      caption,
      access_token: accessToken,
    });
    creationId = container.id;
  }

  await waitUntilContainerReady(creationId, accessToken);
  const published = await graphPost(`${igUserId}/media_publish`, {
    creation_id: creationId,
    access_token: accessToken,
  });
  return published.id;
}
