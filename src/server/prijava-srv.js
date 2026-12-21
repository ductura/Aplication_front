// The browser's side of the login issued by Institution_server (ARH-S7c).
//
// The browser never reaches Aplication_server, so its two routes are passed on
// here: the start (GET /api/admin/prijava/srv) and the return with the one-time
// code (GET /api/admin/prijava/srv/povratak). Only the state cookie, the code
// and the state go up; only the state cookie and, after a success, the session
// cookie come back. Aplication_server decides everything; while its flag
// DUCTURA_ADMIN_PRIJAVA_SRV is off it answers 404 and nobody signs in here.
import { BASE_PATH } from "../lib/putanje.js";
import { kolaciciZaPreglednik, pozoviServer } from "./aplication-server.js";

const STATE_KOLACICI = ["__Host-ductura_admin_srv_state", "ductura_admin_srv_state"];
const POCETAK = "/api/admin/prijava/srv";
const POVRATAK = `${POCETAK}/povratak`;
const SRV_PUTANJA = "/api/v1/ops/aps-prijava";
const MAX_UPIT = 512;
// Pages of the institution app on the same origin (address map D-318): the
// sign-in over AAI@EduHr, which comes back to this app's login page.
const PRIJAVA_AAI = `/api/v1/auth/login?returnTo=${encodeURIComponent(`${BASE_PATH}/prijava`)}`;
// Aplication_server waits up to 10 s for Institution_server to redeem the code.
const ROK_POVRATKA_MS = 15_000;

const preusmjeri = (kamo, kolacici = []) => {
  const headers = new Headers({ "cache-control": "no-store", "referrer-policy": "no-referrer", location: kamo });
  for (const c of kolacici) headers.append("set-cookie", c);
  return new Response(null, { status: 303, headers });
};
const naPrijavu = (greska, kolacici) => preusmjeri(`${BASE_PATH}/prijava${greska ? `?greska=${greska}` : ""}`, kolacici);

/** State cookies of the request, as they came; a repeated one is for Aplication_server to refuse. */
function kolaciciStatea(request) {
  return (request.headers.get("cookie") ?? "")
    .split(";")
    .map((dio) => dio.trim())
    .filter((dio) => STATE_KOLACICI.some((ime) => dio.startsWith(`${ime}=`) && /^[A-Za-z0-9_-]{1,128}$/.test(dio.slice(ime.length + 1))));
}

/** Set-Cookie lines of the state cookie. */
const kolaciciStateaIz = (res) =>
  res.headers.getSetCookie().filter((c) => STATE_KOLACICI.some((ime) => c.trimStart().startsWith(`${ime}=`)));

/** The same deletion Aplication_server sends, for when it cannot be reached. */
const obrisiState = (request) =>
  [...new Set(kolaciciStatea(request).map((dio) => dio.slice(0, dio.indexOf("="))))].map(
    (ime) => `${ime}=; Max-Age=0; HttpOnly; SameSite=Lax; Path=/${ime.startsWith("__Host-") ? "; Secure" : ""}`,
  );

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
function zaglavljaKlijenta(request) {
  const token = process.env.DUCTURA_ADMIN_FRONT_TOKEN;
  if (!token || token.length < 32) return null;
  const adresa = adresaKlijenta(request);
  return { "x-ductura-front-token": token, ...(adresa ? { "x-ductura-klijent": adresa } : {}) };
}

/** Both routes are pages the browser opens, never something a page loads. */
const nijeNavigacija = (request) => {
  const nacin = request.headers.get("sec-fetch-mode");
  const odrediste = request.headers.get("sec-fetch-dest");
  return (nacin !== null && nacin !== "navigate") || (odrediste !== null && odrediste !== "document");
};
const odbijeno = () => new Response(null, { status: 403, headers: { "cache-control": "no-store" } });

function jeAdresaSrv(adresa) {
  const u = adresa && URL.canParse(adresa) ? new URL(adresa) : null;
  return u !== null && /^https?:$/.test(u.protocol) && u.pathname.endsWith(SRV_PUTANJA);
}

const GRESKE = new Map([
  [400, "neispravno"],
  [401, "istekla"],
  [403, "nije_operater"],
  [409, "potvrda"],
  [429, "previse"],
]);
/** Reasons Institution_server returns instead of a code, shown on the login page. */
const RAZLOZI_SRV = new Map([
  ["second_factor_required", "potvrda"],
  ["access_denied", "bez_pristupa"],
]);
const greskaIz = (res) => GRESKE.get(res?.status) ?? "nedostupno";

/** @param {Request} request */
export async function pocetakPrijave(request) {
  if (nijeNavigacija(request)) return odbijeno();
  // Started from another site, the redirects back would end without the
  // SameSite=Strict session cookie; the login page starts it properly.
  if (request.headers.get("sec-fetch-site") === "cross-site") return naPrijavu();
  const zaglavlja = zaglavljaKlijenta(request);
  if (!zaglavlja) return naPrijavu("nedostupno");
  const res = await pozoviServer(POCETAK, { zaglavlja });
  const adresa = res?.status === 303 ? res.headers.get("location") : null;
  const kolacici = res ? kolaciciStateaIz(res) : [];
  if (!adresa || !jeAdresaSrv(adresa) || kolacici.length !== 1) return naPrijavu(greskaIz(res));
  return preusmjeri(adresa, kolacici);
}

/** @param {Request} request */
export async function povratakPrijave(request) {
  if (nijeNavigacija(request)) return odbijeno();
  const { search, searchParams } = new URL(request.url);
  const zaglavlja = zaglavljaKlijenta(request);
  if (search.length > MAX_UPIT) return naPrijavu("neispravno", obrisiState(request));
  // Institution_server sent the browser back without a code: the person has to
  // sign in there, or use the security key again, and then start once more.
  const razlog = searchParams.getAll("error");
  if (razlog.length > 0) {
    const brisanje = obrisiState(request);
    if (razlog.length === 1 && razlog[0] === "login_required") return preusmjeri(PRIJAVA_AAI, brisanje);
    return naPrijavu((razlog.length === 1 && RAZLOZI_SRV.get(razlog[0])) || "neispravno", brisanje);
  }
  if (!zaglavlja) return naPrijavu("nedostupno", obrisiState(request));
  const state = kolaciciStatea(request);
  const res = await pozoviServer(`${POVRATAK}${search}`, {
    zaglavlja: { ...zaglavlja, ...(state.length ? { cookie: state.join("; ") } : {}) },
    rokMs: ROK_POVRATKA_MS,
  });
  if (!res) return naPrijavu("nedostupno", obrisiState(request));
  const brisanje = kolaciciStateaIz(res);
  const sesija = kolaciciZaPreglednik(res);
  if (res.status !== 303 || sesija.length !== 1) return naPrijavu(greskaIz(res), brisanje);
  return preusmjeri(BASE_PATH, [...sesija, ...brisanje]);
}
