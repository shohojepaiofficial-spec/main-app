// FraudBD (fraudbd.com) — a third-party service that checks a Bangladeshi
// phone number's delivery/cancellation history across multiple couriers
// (Pathao, Steadfast, Paperfly, RedX) at once, pooled across every merchant
// that feeds it data. Separate account/API key from Pathao's own courier
// integration (pathao.ts) — this is a different company. Used to flag a
// likely-COD-fraud customer *before* an order ships, which this store's own
// order history can't do for a first-time customer (see docs/PROGRESS.md).
//
// DEFAULT_API_KEY below is FraudBD's own published "sandbox" key (still
// listed on their docs as of this writing) — it used to work out of the box
// with dummy data, but as of 2026-12-07 FraudBD's live API rejects it with
// "Invalid API key" (403), confirmed by calling their endpoint directly —
// this is a change on FraudBD's end, nothing in this file broke it. There is
// currently no way to get a working check without a real FraudBD account:
// set FRAUDBD_API_KEY (and FRAUDBD_BASE_URL, if they ever give you a
// different one) in server/.env / Railway once you have real credentials.
// isFraudBdConfigured() can't detect "the key is wrong" (it only checks a
// key string exists), so the card still shows the check-this-customer
// button; the error surfaced below is what tells you it's actually broken.
const DEFAULT_BASE_URL = "https://fraudbd.com/api";
const DEFAULT_API_KEY = "1302e523911213bc507c3c6dd35ebdb908044b42982345012452ac8f86406cc9";

function config() {
  return {
    baseUrl: process.env.FRAUDBD_BASE_URL || DEFAULT_BASE_URL,
    apiKey: process.env.FRAUDBD_API_KEY || DEFAULT_API_KEY,
  };
}

export function isFraudBdConfigured(): boolean {
  return !!config().apiKey;
}

// True once real production credentials are set — the sandbox default
// above always answers with dummy data, so a caller that wants to warn
// "this isn't a real check yet" checks this instead of isFraudBdConfigured.
export function isFraudBdLive(): boolean {
  const { baseUrl, apiKey } = config();
  return baseUrl !== DEFAULT_BASE_URL && apiKey !== DEFAULT_API_KEY;
}

export interface FraudBdCourierSummary {
  data_type?: "rating" | "delivery";
  customer_rating?: string;
  risk_level?: string;
  message?: string;
  total?: number;
  success?: number;
  cancel?: number;
}

export interface FraudBdResult {
  summaries: Record<string, FraudBdCourierSummary>;
  total: number;
  success: number;
  cancel: number;
  successRate: number;
  cancelRate: number;
}

// Checks one phone number against every courier FraudBD tracks. Throws on
// any failure (bad key, their API down, rate limited) — callers decide how
// to surface that rather than silently returning empty/misleading data.
export async function checkCourierInfo(phoneNumber: string): Promise<FraudBdResult> {
  const { baseUrl, apiKey } = config();
  const res = await fetch(`${baseUrl}/check-courier-info`, {
    method: "POST",
    headers: { "Content-Type": "application/json", api_key: apiKey },
    body: JSON.stringify({ phone_number: phoneNumber }),
    signal: AbortSignal.timeout(8000),
  });
  const body = (await res.json().catch(() => null)) as {
    status?: boolean;
    message?: string;
    data?: { Summaries?: Record<string, FraudBdCourierSummary>; totalSummary?: Record<string, number> };
  } | null;
  if (!res.ok || !body?.status) {
    // A 403 "Invalid API key" with the still-default key means FraudBD's
    // own published sandbox key has stopped working (see the note on
    // DEFAULT_API_KEY above) — point at that directly instead of a bare
    // status code, since it's otherwise indistinguishable from a real
    // outage or a genuinely wrong key the admin typed in.
    if (apiKey === DEFAULT_API_KEY) {
      throw new Error(
        "FraudBD's published sandbox key no longer works — sign up at fraudbd.com and set FRAUDBD_API_KEY to a real key."
      );
    }
    throw new Error(body?.message || `FraudBD responded ${res.status}`);
  }

  const totalSummary = body.data?.totalSummary ?? {};
  return {
    summaries: body.data?.Summaries ?? {},
    total: totalSummary.total ?? 0,
    success: totalSummary.success ?? 0,
    cancel: totalSummary.cancel ?? 0,
    successRate: totalSummary.successRate ?? 0,
    cancelRate: totalSummary.cancelRate ?? 0,
  };
}
