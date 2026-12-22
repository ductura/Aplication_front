// The login issued by Institution_server (ARH-S7c), whole flow in a browser:
// login page -> this app -> fake Aplication_server -> fake Institution_server
// (host name localhost, another site) -> return address of this app -> app.
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { hr } from "../../src/i18n/hr.js";

const LAZNI = "http://127.0.0.1:3199";
const APP = "http://127.0.0.1:3125/administracija";
const t = hr.prijava.srv;
const gumb = (page) => page.getByRole("link", { name: t.gumb });

async function bezOzbiljnihNalaza(page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.filter((v) => ["serious", "critical"].includes(v.impact)).map((v) => v.id)).toEqual([]);
}

test.beforeEach(async ({ request }) => {
  await request.post(`${LAZNI}/__reset`);
  await request.post(`${LAZNI}/__srv`, { data: { ukljuceno: true, povratak: `${APP}/api/v1/prijava/srv/povratak` } });
});
test.afterEach(async ({ request }) => {
  await request.post(`${LAZNI}/__reset`);
});

test("an operator signs in through Institution_server and lands in the app", async ({ page, context }) => {
  const greske = [];
  page.on("console", (m) => m.type() === "error" && greske.push(m.text()));
  page.on("pageerror", (e) => greske.push(String(e)));
  const posjeti = [];
  page.on("request", (r) => r.isNavigationRequest() && posjeti.push(new URL(r.url())));

  await page.goto(APP);
  await expect(page).toHaveURL(`${APP}/prijava`);
  await expect(page.getByText(t.uvod)).toBeVisible();
  await expect(page.getByLabel(hr.prijava.lozinka)).toHaveCount(0);
  await bezOzbiljnihNalaza(page);

  await gumb(page).click();
  await expect(page).toHaveURL(APP);
  await expect(page.getByRole("heading", { name: hr.home.heading })).toBeVisible();
  expect(posjeti.map((u) => u.host + u.pathname).slice(-4)).toEqual([
    "127.0.0.1:3125/administracija/api/v1/prijava/srv",
    "localhost:3199/api/v1/ops/aps-prijava",
    "127.0.0.1:3125/administracija/api/v1/prijava/srv/povratak",
    "127.0.0.1:3125/administracija",
  ]);
  const kolacici = await context.cookies();
  expect(kolacici.map((c) => [c.name, c.httpOnly, c.sameSite, c.path])).toEqual([["ductura_admin", true, "Strict", "/"]]);
  expect(greske).toEqual([]);
});

test("the return address alone signs nobody in and spends the code", async ({ page, browser }) => {
  // The first browser starts the login and stops just before the return.
  const korak = async (adresa) => (await page.request.get(adresa, { maxRedirects: 0 })).headers().location;
  const adresa = await korak(await korak(`${APP}/api/v1/prijava/srv`));
  expect(adresa).toContain("/povratak?code=");

  const drugi = await browser.newContext();
  const stranica = await drugi.newPage();
  await stranica.goto(adresa);
  await expect(stranica).toHaveURL(`${APP}/prijava?greska=neispravno`);
  await expect(stranica.getByText(t.greske.neispravno)).toBeVisible();
  expect(await drugi.cookies()).toEqual([]);
  await drugi.close();

  await page.goto(adresa);
  await expect(page.getByText(t.greske.istekla)).toBeVisible();
  expect(await page.context().cookies()).toEqual([]);
});

test("an account that is not an operator gets the reason, an unknown reason shows nothing", async ({ page, request }) => {
  await request.post(`${LAZNI}/__srv`, { data: { ishod: "nije_operater" } });
  await page.goto(`${APP}/prijava`);
  await gumb(page).click();
  await expect(page.getByText(t.greske.nije_operater)).toBeVisible();
  await page.goto(`${APP}/prijava?greska=constructor`);
  await expect(page.getByRole("alert").filter({ hasText: /\S/ })).toHaveCount(0);
  await expect(gumb(page)).toBeVisible();
});

test("without a session or a fresh key the operator is told what to do next", async ({ page, context, request }) => {
  await request.post(`${LAZNI}/__srv`, { data: { ishod: "second_factor_required" } });
  await page.goto(`${APP}/prijava`);
  await gumb(page).click();
  await expect(page.getByText(t.greske.potvrda)).toBeVisible();
  await expect(page.getByText(t.greske.potvrda)).toBeFocused();
  await bezOzbiljnihNalaza(page);
  await expect(page.getByRole("link", { name: t.kljuc })).toHaveAttribute("href", "/aplikacija/operater/sigurnosni-kljuc");
  expect(await context.cookies()).toEqual([]);

  await request.post(`${LAZNI}/__srv`, { data: { ishod: "access_denied" } });
  await gumb(page).click();
  await expect(page.getByText(t.greske.bez_pristupa)).toBeVisible();
  await expect(page.getByRole("link", { name: t.kljuc })).toHaveCount(0);

  // The sign-in over AAI@EduHr lives behind the edge on the same origin; only the address is checked here.
  await request.post(`${LAZNI}/__srv`, { data: { ishod: "login_required" } });
  const korak = async (adresa) => (await page.request.get(adresa, { maxRedirects: 0 })).headers().location;
  expect(await korak(await korak(await korak(`${APP}/api/v1/prijava/srv`)))).toBe("/api/v1/auth/login?returnTo=%2Fadministracija%2Fprijava");
  expect(await context.cookies()).toEqual([]);
});

test("a start from another site goes to the login page first", async ({ page, context }) => {
  await context.route("http://localhost:3199/tuda", (r) =>
    r.fulfill({ contentType: "text/html", body: `<a href="${APP}/api/v1/prijava/srv">x</a>` }),
  );
  await page.goto("http://localhost:3199/tuda");
  await page.getByRole("link").click();
  await expect(page).toHaveURL(`${APP}/prijava`);
  expect(await context.cookies()).toEqual([]);
});

test("a login that is unavailable says so next to the password form too", async ({ page, request }) => {
  await request.post(`${LAZNI}/__reset`);
  await page.goto(`${APP}/prijava?greska=nedostupno`);
  await expect(page.getByLabel(hr.prijava.lozinka)).toBeVisible();
  await expect(page.getByText(t.greske.nedostupno)).toBeFocused();
  await bezOzbiljnihNalaza(page);
  // Once the form is sent, only its own answer is shown.
  await page.getByLabel(hr.prijava.korisnickoIme).fill("admin-test");
  await page.getByLabel(hr.prijava.lozinka).fill("kriva");
  await page.getByRole("button", { name: hr.prijava.posalji }).click();
  await expect(page.getByText(hr.prijava.pogresno)).toBeVisible();
  await expect(page.getByText(t.greske.nedostupno)).toHaveCount(0);
  await bezOzbiljnihNalaza(page);
});
