/**
 * Garde le projet Supabase éveillé. L'offre gratuite met un projet en pause après une semaine sans
 * activité : une vraie requête à la base chaque jour l'en empêche. Appelé par Vercel Cron (voir
 * `vercel.json`) et, en secours, par GitHub Actions (`.github/workflows/reveil.yml`).
 */
import type { Reglages } from "./depot.js";

export async function reveiller(
  requete: Request,
  reglages: Reglages | undefined,
  secret: string | undefined,
  appeler: typeof fetch = fetch,
): Promise<Response> {
  // Vercel Cron envoie `Authorization: Bearer <CRON_SECRET>`. Sans secret réglé, personne n'entre.
  if (!secret || requete.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response(null, { status: 401 });
  }
  if (!reglages) return new Response("Réglages Supabase absents", { status: 500 });

  const entetes: Record<string, string> = { apikey: reglages.cle };
  if (!reglages.cle.startsWith("sb_")) entetes.authorization = `Bearer ${reglages.cle}`;
  try {
    // Une ligne de la table des thèmes : de quoi compter comme activité, sans rien lire d'intime.
    const reponse = await appeler(`${reglages.supabase}/rest/v1/themes?select=slug&limit=1`, {
      headers: entetes,
      signal: AbortSignal.timeout(20_000),
    });
    if (!reponse.ok) return new Response(`Supabase : ${reponse.status}`, { status: 502 });
  } catch {
    return new Response("Supabase injoignable", { status: 502 });
  }
  return new Response("Supabase est réveillé", {
    status: 200,
    headers: { "cache-control": "no-store" },
  });
}
