import { env } from "./http.ts";

export const PESAPAL_BASE_URL = () => Deno.env.get("PESAPAL_BASE_URL") || "https://pay.pesapal.com/v3";

export async function pesapal(path: string, init: { token?: string; body?: unknown } = {}) {
  const res = await fetch(`${PESAPAL_BASE_URL()}${path}`, {
    method: init.body ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  if (!res.ok) throw new Error(`PesaPal request failed (${res.status})`);
  return await res.json();
}

const ipnIds = new Map<string, string>();

/**
 * The id of our notification address. PesaPal declines repeat registrations made
 * close together ("Too many requests"), so reuse the id and fall back to its list.
 */
export async function pesapalIpnId(token: string, url: string): Promise<string> {
  const cached = ipnIds.get(url);
  if (cached) return cached;
  let id: string | undefined;
  try {
    id = (await pesapal("/api/URLSetup/RegisterIPN", { token, body: { url, ipn_notification_type: "GET" } })).ipn_id;
  } catch (err) {
    const list = await pesapal("/api/URLSetup/GetIpnList", { token });
    id = Array.isArray(list) ? list.find((item) => item.url === url)?.ipn_id : undefined;
    if (!id) throw err;
  }
  if (!id) throw new Error("PesaPal did not register the notification address");
  ipnIds.set(url, id);
  return id;
}

export async function pesapalToken(): Promise<string> {
  const data = await pesapal("/api/Auth/RequestToken", {
    body: { consumer_key: env("PESAPAL_CONSUMER_KEY"), consumer_secret: env("PESAPAL_CONSUMER_SECRET") },
  });
  if (!data.token) throw new Error("PesaPal authentication failed");
  return data.token;
}
