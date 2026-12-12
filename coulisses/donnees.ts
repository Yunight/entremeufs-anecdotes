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
