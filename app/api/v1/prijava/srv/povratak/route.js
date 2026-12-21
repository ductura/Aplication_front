// GET /administracija/api/v1/prijava/srv/povratak: Institution_server sends the
// browser back here (its DUCTURA_APS_OPERATOR_LOGIN_URL) with a one-time code;
// passed on to Aplication_server GET /api/admin/prijava/srv/povratak.
import { nedozvoljeno } from "../../../../../../src/server/bff.js";
import { povratakPrijave } from "../../../../../../src/server/prijava-srv.js";

export const GET = povratakPrijave;
const nije = nedozvoljeno("GET");
export { nije as HEAD, nije as POST, nije as PUT, nije as PATCH, nije as DELETE };
