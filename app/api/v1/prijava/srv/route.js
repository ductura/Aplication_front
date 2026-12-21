// GET /administracija/api/v1/prijava/srv -> Aplication_server GET /api/admin/prijava/srv.
import { nedozvoljeno } from "../../../../../src/server/bff.js";
import { pocetakPrijave } from "../../../../../src/server/prijava-srv.js";

export const GET = pocetakPrijave;
const nije = nedozvoljeno("GET");
export { nije as HEAD, nije as POST, nije as PUT, nije as PATCH, nije as DELETE };
