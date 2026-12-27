// The custom scheme is constant. The app must still prove possession of the
// original PKCE verifier (held only in its own Store cookie jar).
export function mobileCallback(next: string | null, code: string | null) {
  const match = next?.match(/^\/mobile\/google\/([a-f0-9]{64})$/);
  if (!match?.[1] || match[0] !== next) return null;
  const url = new URL("ilmaistore://auth/finish");
  url.searchParams.set("state", match[1]);
  if (validMobileCode(code)) url.searchParams.set("code", code);
  else url.searchParams.set("error", "cancelled");
  return url.toString();
}

export function validMobileCode(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{16,512}$/.test(value);
}

export function sameStorePost(request: Request, storeUrl: string): boolean {
  return request.headers.get("origin") === new URL(storeUrl).origin &&
    request.headers.get("x-ilmai-mobile") === "1" &&
    request.headers.get("content-type")?.split(";")[0] === "application/json";
}
