// FraudBD (fraudbd.com) — a third-party service that checks a Bangladeshi
// phone number's delivery/cancellation history across multiple couriers
// (Pathao, Steadfast, Paperfly, RedX) at once, pooled across every merchant
// that feeds it data. Separate account/API key from Pathao's own courier
// integration (pathao.ts) — this is a different company. Used to flag a
// likely-COD-fraud customer *before* an order ships, which this store's own
// order history can't do for a first-time customer (see docs/PROGRESS.md).
//
// Defaults to FraudBD's published sandbox base URL/key (dummy data, keyed
// off the phone number's own digits per their docs) so this works out of
// the box before a real account exists; set FRAUDBD_API_KEY/FRAUDBD_BASE_URL
// in server/.env to the production values once you have them.

const DEFAULT_BASE_URL = "https://fraudbd.com/api/sandbox";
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
  // FRAUDBD_BASE_URL is the API root (production: "https://fraudbd.com/api";
  // sandbox default below already includes its own "/sandbox" segment in
  // place of that), so every endpoint hangs off it the same way in both.
  const res = await fetch(`${baseUrl}/check-courier-info`, {
    method: "POST",
    headers: { "Content-Type": "application/json", api_key: apiKey },
    body: JSON.stringify({ phone_number: phoneNumber }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`FraudBD responded ${res.status}`);
  const body = (await res.json()) as {
    status?: boolean;
    message?: string;
    data?: { Summaries?: Record<string, FraudBdCourierSummary>; totalSummary?: Record<string, number> };
  };
  if (!body.status) throw new Error(body.message || "FraudBD check failed");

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
