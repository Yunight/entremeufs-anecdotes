import { identifiantAnonyme } from "./auteur.ts";

/** Adresse de l'API (fonction Vercel `api/anecdotes.ts`), sur le même site que la page. */
export const ADRESSE = "/api/anecdotes";

const DELAI_MAX_MS = 20_000;

/** Ne garde que les champs vraiment remplis. Renvoie `null` s'il n'y a rien à envoyer. */
export function preparerEnvoi(reponses: Iterable<[string, string]>): URLSearchParams | null {
  const corps = new URLSearchParams();
  for (const [theme, texte] of reponses) {
    if (texte.trim()) corps.set(theme, texte.trim());
  }
  return corps.size > 0 ? corps : null;
}

/** Envoi refusé par le serveur, avec le message à montrer tel quel. */
export class EnvoiRefuse extends Error {}

/**
 * Envoie les anecdotes. Échoue en cas de panne réseau (`TypeError`, `TimeoutError`) ou de refus du
 * serveur (`EnvoiRefuse`). Ni cookie ni page d'origine ne sont transmis ; seulement l'identifiant
 * anonyme de l'appareil (`auteur.ts`).
 */
export async function envoyer(corps: URLSearchParams): Promise<void> {
  const reponse = await fetch(new URL(ADRESSE, location.href), {
    method: "POST",
    headers: { "content-type": "application/json" },
    credentials: "omit",
    referrerPolicy: "no-referrer",
    body: JSON.stringify({
      auteur: identifiantAnonyme(),
      anecdotes: [...corps].map(([theme, texte]) => ({ theme, texte })),
    }),
    signal: AbortSignal.timeout(DELAI_MAX_MS),
  });
  if (reponse.ok) return;
  const { erreur } = (await reponse.json().catch(() => ({}))) as { erreur?: string };
  throw new EnvoiRefuse(
    erreur ?? "Ça n'est pas parti. Réessaie un peu plus tard, ton texte est toujours là.",
  );
}
