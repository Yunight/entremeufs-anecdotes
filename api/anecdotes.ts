/** POST /api/anecdotes : fonction Vercel, voir `serveur/depot.ts`. */
import { deposer, reglagesDepuis } from "../serveur/depot.js";

export function POST(requete: Request): Promise<Response> {
  return deposer(requete, reglagesDepuis(process.env));
}
