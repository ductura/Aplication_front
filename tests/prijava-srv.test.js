// Login issued by Institution_server (ARH-S7c): the two routes this app passes
// on to Aplication_server, over a fake fetch. Every value is invented.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as povratak from "../app/api/v1/prijava/srv/povratak/route.js";
import * as pocetak from "../app/api/v1/prijava/srv/route.js";

const TOKEN = "f".repeat(40);
const TAJNA = "s".repeat(43);
const STATE = `ductura_admin_srv_state=${TAJNA}`;
const BRISANJE = "ductura_admin_srv_state=; Max-Age=0; HttpOnly; SameSite=Lax; Path=/";
const SESIJA = "ductura_admin=v2.a.b; Max-Age=900; HttpOnly; SameSite=Strict; Path=/";
const SRV = `https://srv.example.hr/api/v1/ops/aps-prijava?state=${"h".repeat(43)}`;
const UPIT = `?code=${"k".repeat(43)}&state=${"h".repeat(43)}`;

let pozivi;
let odgovor;
beforeEach(() => {
  pozivi = [];
  vi.stubEnv("APLICATION_SERVER_URL", "http://server.test:3110");
  vi.stubEnv("DUCTURA_ADMIN_FRONT_TOKEN", TOKEN);
  vi.stubEnv("DUCTURA_ORIGIN_ONLY_CLOUDFLARE", "1");
  vi.stubEnv("VERCEL", "");
  vi.stubGlobal("fetch", async (url, init) => {
    pozivi.push({ url, ...init });
    if (odgovor instanceof Error) throw odgovor;
    return odgovor;
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const aps = (status, { location, kolacici = [] } = {}) => {
  const headers = new Headers(location ? { location } : {});
  for (const c of kolacici) headers.append("set-cookie", c);
  return new Response(null, { status, headers });
};
const zahtjev = (putanja, zaglavlja = {}) =>
  new Request(`http://127.0.0.1:3120/administracija/api/v1/prijava/srv${putanja}`, {
    headers: { "sec-fetch-mode": "navigate", "sec-fetch-dest": "document", "cf-connecting-ip": "203.0.113.7", ...zaglavlja },
  });
const sazetak = (res) => [res.status, res.headers.get("location"), res.headers.getSetCookie()];

describe("GET /administracija/api/v1/prijava/srv", () => {
  it("sends the browser to Institution_server with the state cookie and nothing else", async () => {
    odgovor = aps(303, { location: SRV, kolacici: [`${STATE}; Max-Age=300; HttpOnly; SameSite=Lax; Path=/`, "drugi=x"] });
    const res = await pocetak.GET(zahtjev("", { cookie: "ductura_admin=stara; drugi=x" }));
    expect(sazetak(res)).toEqual([303, SRV, [`${STATE}; Max-Age=300; HttpOnly; SameSite=Lax; Path=/`]]);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("referrer-policy")).toBe("no-referrer");
    expect(pozivi).toHaveLength(1);
    expect(pozivi[0].url).toBe("http://server.test:3110/api/admin/prijava/srv");
    expect(pozivi[0].redirect).toBe("manual");
    expect(pozivi[0].headers.cookie).toBeUndefined();
  });

  it("vouches for an address only from the platform's own header", async () => {
    odgovor = aps(303, { location: SRV, kolacici: [STATE] });
    const sve = {
      "cf-connecting-ip": "203.0.113.7",
      "x-vercel-forwarded-for": "2001:db8::1",
      "x-forwarded-for": "192.0.2.9",
      "x-real-ip": "192.0.2.9",
      "x-ductura-klijent": "192.0.2.9",
      "x-ductura-front-token": "drugi",
    };
    for (const [cloudflare, vercel, zaglavlja, adresa] of [
      ["1", "", sve, "203.0.113.7"],
      ["1", "1", sve, "2001:db8::1"],
      ["", "1", sve, "2001:db8::1"],
      ["", "", sve, undefined],
      ["true", "0", sve, undefined],
      ["1", "", { ...sve, "cf-connecting-ip": "203.0.113.7, 192.0.2.9" }, undefined],
      ["1", "", { ...sve, "cf-connecting-ip": "nije-adresa" }, undefined],
      ["1", "", { ...sve, "cf-connecting-ip": "" }, undefined],
    ]) {
      vi.stubEnv("DUCTURA_ORIGIN_ONLY_CLOUDFLARE", cloudflare);
      vi.stubEnv("VERCEL", vercel);
      await pocetak.GET(zahtjev("", zaglavlja));
      const { headers } = pozivi.at(-1);
      expect(headers["x-ductura-klijent"], JSON.stringify([cloudflare, vercel, zaglavlja["cf-connecting-ip"]])).toBe(adresa);
      expect(headers["x-ductura-front-token"]).toBe(TOKEN);
      expect(Object.keys(headers).sort()).toEqual(["accept", "x-ductura-front-token", ...(adresa ? ["x-ductura-klijent"] : [])]);
    }
  });

  it("without the shared secret nothing is asked", async () => {
    for (const v of [undefined, "", "f".repeat(31)]) {
      vi.stubEnv("DUCTURA_ADMIN_FRONT_TOKEN", v);
      expect(sazetak(await pocetak.GET(zahtjev("")))).toEqual([303, "/administracija/prijava?greska=nedostupno", []]);
    }
    expect(pozivi).toEqual([]);
  });

  it("starts only as a navigation, and from another site only by way of the login page", async () => {
    expect((await pocetak.GET(zahtjev("", { "sec-fetch-mode": "cors" }))).status).toBe(403);
    expect((await pocetak.GET(zahtjev("", { "sec-fetch-mode": "no-cors" }))).status).toBe(403);
    for (const d of ["iframe", "empty", "image"]) expect((await pocetak.GET(zahtjev("", { "sec-fetch-dest": d }))).status, d).toBe(403);
    expect(sazetak(await pocetak.GET(zahtjev("", { "sec-fetch-site": "cross-site" })))).toEqual([303, "/administracija/prijava", []]);
    expect(pozivi).toEqual([]);
  });

  it("every other answer leads back to the login page with a closed reason", async () => {
    for (const [o, greska] of [
      [aps(404), "nedostupno"],
      [aps(503), "nedostupno"],
      [aps(429), "previse"],
      [new TypeError("fetch failed"), "nedostupno"],
      [aps(303, { location: SRV }), "nedostupno"],
      [aps(303, { location: "javascript:alert(1)//api/v1/ops/aps-prijava", kolacici: [STATE] }), "nedostupno"],
      [aps(303, { location: "https://drugdje.example/", kolacici: [STATE] }), "nedostupno"],
      [aps(303, { location: "/api/v1/ops/aps-prijava", kolacici: [STATE] }), "nedostupno"],
    ]) {
      odgovor = o;
      expect(sazetak(await pocetak.GET(zahtjev("")))).toEqual([303, `/administracija/prijava?greska=${greska}`, []]);
    }
  });
});

describe("GET /administracija/api/v1/prijava/srv/povratak", () => {
  it("passes on the query and the state cookie, returns the session and opens the app", async () => {
    odgovor = aps(303, { location: "/", kolacici: [SESIJA, BRISANJE, "drugi=x"] });
    const res = await povratak.GET(zahtjev(`/povratak${UPIT}`, { cookie: `ductura_admin=stara; ${STATE}; drugi=x`, "sec-fetch-site": "cross-site" }));
    expect(sazetak(res)).toEqual([303, "/administracija", [SESIJA, BRISANJE]]);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(pozivi[0].url).toBe(`http://server.test:3110/api/admin/prijava/srv/povratak${UPIT}`);
    expect(pozivi[0].headers.cookie).toBe(STATE);
    expect(pozivi[0].headers["x-ductura-klijent"]).toBe("203.0.113.7");
  });

  it("passes the production cookie on under its own name, and a repeated one twice", async () => {
    odgovor = aps(400, { kolacici: [`__Host-${BRISANJE}; Secure`] });
    const res = await povratak.GET(zahtjev(`/povratak${UPIT}`, { cookie: `__Host-${STATE}; __Host-${STATE}; __Host-ductura_admin_srv_state=a b` }));
    expect(pozivi[0].headers.cookie).toBe(`__Host-${STATE}; __Host-${STATE}`);
    expect(sazetak(res)).toEqual([303, "/administracija/prijava?greska=neispravno", [`__Host-${BRISANJE}; Secure`]]);
  });

  it("a refusal never returns a session cookie and always clears the state", async () => {
    for (const [status, greska] of [
      [400, "neispravno"],
      [401, "istekla"],
      [403, "nije_operater"],
      [409, "potvrda"],
      [429, "previse"],
      [500, "nedostupno"],
      [502, "nedostupno"],
      [503, "nedostupno"],
      [200, "nedostupno"],
    ]) {
      odgovor = aps(status, { kolacici: [SESIJA, BRISANJE] });
      const res = await povratak.GET(zahtjev(`/povratak${UPIT}`, { cookie: STATE }));
      expect(sazetak(res), String(status)).toEqual([303, `/administracija/prijava?greska=${greska}`, [BRISANJE]]);
    }
    odgovor = aps(303, { location: "/", kolacici: [BRISANJE] });
    expect((await povratak.GET(zahtjev(`/povratak${UPIT}`, { cookie: STATE }))).headers.get("location")).toMatch(/nedostupno$/);
  });

  it("a return with a reason instead of a code asks nobody and says what to do next", async () => {
    const PRIJAVA = "/api/v1/auth/login?returnTo=%2Fadministracija%2Fprijava";
    for (const [upit, kamo] of [
      ["error=login_required", PRIJAVA],
      ["error=second_factor_required", "/administracija/prijava?greska=potvrda"],
      ["error=access_denied", "/administracija/prijava?greska=bez_pristupa"],
      ["error=toString", "/administracija/prijava?greska=neispravno"],
      ["error=https://drugdje.example/", "/administracija/prijava?greska=neispravno"],
      ["error=", "/administracija/prijava?greska=neispravno"],
      ["error=login_required&error=login_required", "/administracija/prijava?greska=neispravno"],
      [`error=login_required&${UPIT.slice(1)}&returnTo=//drugdje.example`, PRIJAVA],
    ]) {
      expect(sazetak(await povratak.GET(zahtjev(`/povratak?${upit}`, { cookie: STATE }))), upit).toEqual([303, kamo, [BRISANJE]]);
    }
    expect(pozivi).toEqual([]);
  });

  it("clears the state itself when Aplication_server cannot be reached", async () => {
    odgovor = new TypeError("fetch failed");
    expect(sazetak(await povratak.GET(zahtjev(`/povratak${UPIT}`, { cookie: STATE })))[2]).toEqual([BRISANJE]);
    expect(sazetak(await povratak.GET(zahtjev(`/povratak${UPIT}`, { cookie: `__Host-${STATE}` })))[2]).toEqual([`__Host-${BRISANJE}; Secure`]);
    vi.stubEnv("DUCTURA_ADMIN_FRONT_TOKEN", "");
    expect(sazetak(await povratak.GET(zahtjev(`/povratak${UPIT}`, { cookie: STATE })))[2]).toEqual([BRISANJE]);
  });

  it("refuses what is not a navigation, an oversized query and other methods", async () => {
    expect((await povratak.GET(zahtjev(`/povratak${UPIT}`, { "sec-fetch-mode": "cors" }))).status).toBe(403);
    expect((await povratak.GET(zahtjev(`/povratak${UPIT}`, { "sec-fetch-dest": "iframe" }))).status).toBe(403);
    expect((await povratak.GET(zahtjev(`/povratak?code=${"k".repeat(600)}`))).headers.get("location")).toMatch(/neispravno$/);
    for (const ruta of [pocetak, povratak]) for (const m of ["HEAD", "POST", "PUT", "PATCH", "DELETE"]) expect(ruta[m]().status).toBe(405);
    expect(pozivi).toEqual([]);
  });
});
