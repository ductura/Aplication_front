// The client address that Aplication_server limits login attempts by.
/**
 * The client's address, only from a header that the platform in front of this
 * app writes itself; the same rule as Institution_front_web_chrome
 * (src/client/edge-ip.ts). On Vercel (VERCEL=1, set by the platform) that is
 * x-vercel-forwarded-for. Behind Cloudflare it is CF-Connecting-IP, and only
 * when DUCTURA_ORIGIN_ONLY_CLOUDFLARE is exactly "1": the operator's statement
 * that this app answers Cloudflare alone. Anywhere else there is no address.
 */
function adresaKlijenta(request) {
  const izvor =
    process.env.VERCEL === "1" ? "x-vercel-forwarded-for"
    : process.env.DUCTURA_ORIGIN_ONLY_CLOUDFLARE === "1" ? "cf-connecting-ip"
    : null;
  const adresa = izvor === null ? "" : (request.headers.get(izvor)?.trim() ?? "");
  return /^[0-9a-f:.]{2,45}$/i.test(adresa) ? adresa : null;
}

/** Headers that vouch for the client address, or null without the shared secret. */
export function zaglavljaKlijenta(request) {
  const token = process.env.DUCTURA_ADMIN_FRONT_TOKEN;
  if (!token || token.length < 32) return null;
  const adresa = adresaKlijenta(request);
  return { "x-ductura-front-token": token, ...(adresa ? { "x-ductura-klijent": adresa } : {}) };
}
