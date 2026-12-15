/** GET /api/themes : fonction Vercel, voir `serveur/themes.ts`. */
import { reglagesDepuis } from "../serveur/depot.js";
import { donnerThemes } from "../serveur/themes.js";

export function GET(requete: Request): Promise<Response> {
  return donnerThemes(requete, reglagesDepuis(process.env));
}
