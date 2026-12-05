// supabase-js reports a non-2xx edge function as a generic message; the useful
// text is in the response body.
export async function functionError(error) {
  try {
    const body = await error?.context?.json?.();
    if (body?.error || body?.message) return new Error(String(body.error || body.message));
  } catch (_notJson) {}
  const status = error?.context?.status;
  return new Error(status ? `${error.message} (HTTP ${status})` : error?.message || "The request failed.");
}
