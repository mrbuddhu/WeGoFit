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

export async function pesapalToken(): Promise<string> {
  const data = await pesapal("/api/Auth/RequestToken", {
    body: { consumer_key: env("PESAPAL_CONSUMER_KEY"), consumer_secret: env("PESAPAL_CONSUMER_SECRET") },
  });
  if (!data.token) throw new Error("PesaPal authentication failed");
  return data.token;
}
