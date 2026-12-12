/** GET /api/reveil : appelé chaque jour pour que Supabase ne se mette pas en pause. */
import { reglagesDepuis } from "../serveur/depot.js";
import { reveiller } from "../serveur/reveil.js";

export function GET(requete: Request): Promise<Response> {
  return reveiller(requete, reglagesDepuis(process.env), process.env.CRON_SECRET);
}
