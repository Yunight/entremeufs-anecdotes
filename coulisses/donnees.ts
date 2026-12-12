/** Forme des données des coulisses, telles que Supabase les renvoie. */
import { themes } from "../src/themes.ts";

export const STATUTS = ["nouvelle", "retenue", "lue", "ecartee"] as const;
export type Statut = (typeof STATUTS)[number];

export const NOMS_STATUTS: Record<Statut, string> = {
  nouvelle: "Nouvelle",
  retenue: "Retenue",
  lue: "Lue à l'antenne",
  ecartee: "Écartée",
};

export type Anecdote = {
  id: string;
  envoi: string;
  theme: string;
  texte: string;
  statut: Statut;
  favori: boolean;
  note: string | null;
  cree_le: string;
  modifie_le: string | null;
  modifie_par: string | null;
};

export const COLONNES =
  "id, envoi, theme, texte, statut, favori, note, cree_le, modifie_le, modifie_par";

const TITRES = new Map(themes.map(({ slug, titre }) => [slug, titre]));

export function titreTheme(slug: string): string {
  return TITRES.get(slug) ?? slug;
}

/** Lecture à voix haute : environ 150 mots par minute. */
const MOTS_PAR_MINUTE = 150;

/**
 * Longueur d'une anecdote, pour choisir à l'antenne : « 420 mots, ≈ 3 min à voix haute ».
 * Rien pour les textes courts, qui se lisent d'un coup d'œil.
 */
export function longueur(texte: string): string {
  const mots = texte.split(/\s+/).filter(Boolean).length;
  if (mots < 100) return "";
  const minutes = Math.max(1, Math.round(mots / MOTS_PAR_MINUTE));
  return `${mots.toLocaleString("fr-FR")} mots, ≈ ${minutes} min à voix haute`;
}
