/**
 * Les thèmes à jour, modifiés depuis les coulisses. La page s'affiche aussitôt avec ceux écrits à la
 * construction, puis demande les derniers à notre site (`/api/themes`) : jamais directement à la base.
 */
import { type Images, stickersHtml, themesHtml } from "./rendu.ts";
import { lireThemes, type Theme, themes as themesDeLaPage } from "./themes.ts";

export const ADRESSE_THEMES = "/api/themes";

/** Au-delà, tant pis : la page garde les thèmes écrits à la construction. */
const DELAI_MAX_MS = 2500;

const fichiers = import.meta.glob<string>("./dessins/*.webp", {
  eager: true,
  query: "?url",
  import: "default",
});

/** Un dessin du site (`ex`) devient son fichier ; un dessin téléversé (`/dessins/…`) reste tel quel. */
export const imageDessin: Images = (dessin) => fichiers[`./dessins/${dessin}.webp`] ?? dessin;

export async function chargerThemes(): Promise<Theme[] | null> {
  try {
    const reponse = await fetch(new URL(ADRESSE_THEMES, location.href), {
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(DELAI_MAX_MS),
    });
    return reponse.ok ? lireThemes(await reponse.json()) : null;
  } catch {
    return null;
  }
}

/**
 * Réécrit les thèmes et les stickers de la page s'ils ont changé depuis la construction. À appeler
 * avant de brancher quoi que ce soit dessus. Renvoie `true` si la page a changé.
 */
export function mettreAJour(liste: HTMLElement, panneau: HTMLElement, aJour: Theme[]): boolean {
  const html = themesHtml(aJour, imageDessin);
  if (html === themesHtml(themesDeLaPage, imageDessin)) return false;
  liste.innerHTML = html;
  panneau.innerHTML = stickersHtml(aJour, imageDessin);
  return true;
}
