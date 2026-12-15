/**
 * Donne à la page publique les thèmes visibles, tels que les coulisses les ont réglés. La page ne
 * parle qu'à notre site : c'est ce code qui lit la base. La réponse est gardée quelques secondes en
 * cache par Vercel : un changement dans les coulisses est en ligne en moins d'une minute.
 */
import { depuisLigne, type Theme } from "../src/themes.js";
import { entetesSupabase, type Reglages } from "./depot.js";

const DELAI_MAX_MS = 5000;
const CACHE = "public, max-age=0, s-maxage=15, stale-while-revalidate=300";

function sansCache(statut: number): Response {
  return Response.json(
    { themes: null },
    { status: statut, headers: { "cache-control": "no-store" } },
  );
}

export async function donnerThemes(
  requete: Request,
  reglages: Reglages | undefined,
  appeler: typeof fetch = fetch,
): Promise<Response> {
  if (requete.method !== "GET" && requete.method !== "HEAD") return sansCache(405);
  if (!reglages) {
    console.error("Réglages Supabase absents : SUPABASE_URL, SUPABASE_SECRET_KEY, EMPREINTE_SEL");
    return sansCache(500);
  }
  let reponse: Response;
  try {
    reponse = await appeler(
      `${reglages.supabase}/rest/v1/themes?select=slug,titre,sous_titre,invite,dessin,mouvement` +
        "&actif=is.true&order=ordre.asc,slug.asc",
      { headers: entetesSupabase(reglages.cle), signal: AbortSignal.timeout(DELAI_MAX_MS) },
    );
  } catch (erreur) {
    console.error("Supabase injoignable", erreur);
    return sansCache(502);
  }
  if (!reponse.ok) {
    console.error(`Supabase a refusé la lecture des thèmes : ${reponse.status}`);
    return sansCache(502);
  }
  const lignes: unknown = await reponse.json().catch(() => null);
  const themes = Array.isArray(lignes)
    ? lignes.map(depuisLigne).filter((theme): theme is Theme => theme !== null)
    : [];
  if (!themes.length) return sansCache(502);
  return Response.json({ themes }, { headers: { "cache-control": CACHE } });
}
