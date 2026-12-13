/** /api/equipe : fonction Vercel, voir `serveur/equipe.ts`. */
import { reglagesDepuis } from "../serveur/depot.js";
import { gererEquipe } from "../serveur/equipe.js";

export function POST(requete: Request): Promise<Response> {
  return gererEquipe(requete, reglagesDepuis(process.env));
}

export function DELETE(requete: Request): Promise<Response> {
  return gererEquipe(requete, reglagesDepuis(process.env));
}
