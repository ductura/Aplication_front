import { hr } from "../i18n/hr.js";
import { SIGURNOSNI_KLJUC, api } from "../lib/putanje.js";
import PorukaPrijave from "./PorukaPrijave.jsx";
import ui from "./ui.module.css";

const t = hr.prijava.srv;

/**
 * Login issued by Institution_server. A plain link, not <Link>: Next would
 * prefetch the address and start a login nobody asked for.
 * @param {{greska?: string | string[]}} props
 */
export default function PrijavaSrv({ greska }) {
  const poruka = typeof greska === "string" && Object.hasOwn(t.greske, greska) ? t.greske[greska] : "";
  const trebaKljuc = greska === "potvrda";
  return (
    <div className={ui.obrazac}>
      <PorukaPrijave poruka={poruka} />
      <div className={ui.radnje}>
        <a className={ui.primarni} href={api("/prijava/srv")}>
          {t.gumb}
        </a>
        {trebaKljuc && (
          <a className={ui.sekundarni} href={SIGURNOSNI_KLJUC}>
            {t.kljuc}
          </a>
        )}
      </div>
    </div>
  );
}
