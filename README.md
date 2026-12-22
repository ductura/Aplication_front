# Aplication_front

Administratorska aplikacija platforme Ductura (front). Gradi se u Next.js na Node.js, u JavaScriptu.

## Lokalno

- `pnpm dev` pokreće aplikaciju na http://127.0.0.1:3120/administracija (`basePath: "/administracija"`, `src/lib/putanje.js`). Preglednik je inače otvara kroz edge proxy na http://localhost:8000/administracija (karta adresa D-318, DAN-1574; ugovor toka Ductus#2028 c.6993786629 §1). Stare adrese `/admin/…` trajno (301) preusmjerava edge, ne ova aplikacija; izravno na :3120 one vraćaju 404.
- Aplikacija nikad ne zove Aplication_server iz preglednika. Preglednik zove samo BFF na `/administracija/api/v1/*` (`src/lib/putanje.js`, rute u `app/api/v1/`; starije putanje `/administracija/api/*` vode na iste rukovatelje). BFF zove Aplication_server na poslužitelju, na adresi iz `APLICATION_SERVER_URL` (zadano http://127.0.0.1:3110). Prenose samo kolačić `ductura_admin`, a prijava preko Institution_servera i svoj kratki kolačić statea.
- Bez pravog Aplication_servera: `LAZNI_PORT=3110 pnpm fake-server` pokreće lažni poslužitelj s izmišljenim podacima (`tests/e2e/lazni-server.mjs`; korisničko ime `admin-test`, lozinka `lozinka-samo-za-test`).

| Stranica | Što radi |
| --- | --- |
| `/administracija/prijava` | prijava administratora platforme korisničkim imenom i lozinkom ili, kad to Aplication_server traži, preko Institution_servera; ovamo vodi i odjava |
| `/administracija` | institucije s brojem računa po ulozi i obrazac za novu instituciju |
| `/administracija/institucije/[id]` | stanje instance (zatražena, u izradi, aktivna, odbijena), povijest pokušaja podizanja instance (od najnovijeg) i podaci institucije; dok je instanca zatražena ili u izradi, stranica se sama osvježava i nudi gumb „Pokušaj ponovno” |

Rute BFF-a (preglednik, `/administracija/api/v1`): `POST /prijava`, `POST /odjava`, `POST /institucije`, `POST /institucije/{id}/ponovi`. Mutacije primaju samo JSON s istog izvora; tijelo je ograničeno na 16 KB i ne učitava se cijelo prije provjere (preveliki `Content-Length` odbija se odmah, a tok bez njega prekida se čim prijeđe granicu; `413`).

Rute Aplication_servera koje front koristi: `POST /api/admin/prijava`, `POST /api/admin/odjava`, `GET /api/admin/ja`, `GET /api/admin/fakulteti`, `GET/POST /api/admin/institutions`, `GET /api/admin/institutions/{id}` (institucija s poviješću pokušaja) i `POST /api/admin/institutions/{id}/ponovi` (novi pokušaj podizanja instance).

### Prijava preko Institution_servera (ARH-S7c)

Kad je na Aplication_serveru uključena zastavica `DUCTURA_ADMIN_PRIJAVA_SRV` (zadano isključena), `GET /api/admin/ja` bez sesije javlja `"prijava":"srv"`, a stranica prijave umjesto obrasca prikazuje poveznicu. Front nema svoju zastavicu. Tok:

1. `GET /administracija/api/v1/prijava/srv` zove `GET /api/admin/prijava/srv` na Aplication_serveru i preusmjerava preglednik na Institution_server, uz kolačić statea.
2. Institution_server vraća preglednik na `GET /administracija/api/v1/prijava/srv/povratak?code=…&state=…`. Tu punu adresu treba upisati u `DUCTURA_APS_OPERATOR_LOGIN_URL` na Institution_serveru.
3. Povratna ruta prosljeđuje upit i kolačić statea Aplication_serveru, vraća kolačić sesije i preusmjerava na `/administracija`. Svako odbijanje vodi na `/administracija/prijava?greska=…`.

Kad operater nema živu sesiju, Institution_server vraća preglednik na povratnu adresu uz `error=login_required` i bez koda, a front ga vodi na prijavu AAI@EduHr i zatim natrag na `/administracija/prijava`. Uz `error=second_factor_required` stranica prijave traži novu potvrdu ključem i vodi na `/aplikacija/operater/sigurnosni-kljuc`. Uz `error=access_denied` stranica prijave javlja da račun nema pristup. Te su adrese na istom podrijetlu kao front (karta adresa D-318), pa ovaj dio traži edge.

`DUCTURA_ADMIN_FRONT_TOKEN` mora biti isti na frontu i na Aplication_serveru (najmanje 32 znaka). Njime front jamči za adresu klijenta po kojoj Aplication_server broji pokušaje, i pri prijavi lozinkom. Bez njega prijava preko Institution_servera nije dostupna, a prijava lozinkom radi uz zajedničko ograničenje.

Adresa klijenta čita se samo iz pouzdanog izvora, po istom pravilu kao u Institution_front_web_chrome (`src/client/edge-ip.ts`):

- na Vercelu (`VERCEL=1`, postavlja platforma) iz `x-vercel-forwarded-for`;
- iza Cloudflarea iz `CF-Connecting-IP`, samo uz `DUCTURA_ORIGIN_ONLY_CLOUDFLARE=1`. Postavi ga tek kad je servis dostupan isključivo preko Cloudflarea;
- inače adresa nije poznata i svi klijenti fronta broje se zajedno. `X-Forwarded-For` se ne čita.

Izvor vrijedi i za prijavu lozinkom i za prijavu preko Institution_servera. Prije uključivanja zastavice na Aplication_serveru jedan od ta dva izvora mora biti podešen.

## Provjere i testovi

- `pnpm typecheck`: TypeScript provjera JavaScripta (`checkJs`) za `app/` i `src/` (`scripts/checks/jsconfig.json`).
- `pnpm lint`: ESLint (`eslint.config.mjs`); tekst sučelja smije doći samo iz kataloga `src/i18n/hr.js`, a komentari koji isključuju pravila ne vrijede.
- `pnpm test`: vitest (BFF i ograničenje tijela, pravila obrasca, stranice, tokeni, CSS, workflowi, lint pravila i skener zabranjenih izraza). Skener (`scripts/checks/forbidden-terms.mjs`, Ductus `docs/PRODUCT.md` §5) prolazi cijeli katalog poruka.
- `pnpm e2e`: Playwright nad produkcijskim buildom i lažnim Aplication_serverom, s axe provjerom (bez ozbiljnih nalaza) i bez grešaka u konzoli.
- CI (`.github/workflows/ci.yml`) na `main` i `migracija/**` pokreće sve gore navedeno i `pnpm build`; zbirni job `ci-ok` je zelen samo kad su svi ostali jobovi uspjeli.
