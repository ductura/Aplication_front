import { redirect } from "next/navigation";
import ObrazacPrijave from "../../src/components/ObrazacPrijave.jsx";
import PorukaPrijave from "../../src/components/PorukaPrijave.jsx";
import PrijavaSrv from "../../src/components/PrijavaSrv.jsx";
import Traka from "../../src/components/Traka.jsx";
import ui from "../../src/components/ui.module.css";
import { hr } from "../../src/i18n/hr.js";
import { dohvatiNacinPrijave, dohvatiSesiju } from "../../src/server/podaci.js";
import styles from "../page.module.css";

export const dynamic = "force-dynamic";
const RAZDJELNIK = " · ";
export const metadata = { title: [hr.prijava.naslov, hr.app.name].join(RAZDJELNIK) };

/** @param {{searchParams?: Promise<Record<string, string | string[] | undefined>>}} props */
export default async function Prijava({ searchParams } = {}) {
  if ((await dohvatiSesiju()).stanje === "prijavljen") redirect("/");
  const srv = (await dohvatiNacinPrijave()) === "srv";
  const greska = (await searchParams)?.greska;
  // Aplication_server was out of reach, so it did not say which login it takes.
  const nedostupno = !srv && greska === "nedostupno";
  return (
    <>
      <Traka admin={null} />
      <main>
        <section className={`sheet ${styles.sheet} ${ui.list} ${ui.uzak}`} data-sheet-theme="light">
          <h1>{hr.prijava.naslov}</h1>
          <p>{srv ? hr.prijava.srv.uvod : hr.prijava.uvod}</p>
          <div className={ui.obrazac}>
            {nedostupno && <PorukaPrijave poruka={hr.prijava.srv.greske.nedostupno} />}
            {srv ? <PrijavaSrv greska={greska} /> : <ObrazacPrijave />}
          </div>
        </section>
      </main>
    </>
  );
}
