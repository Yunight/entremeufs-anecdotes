/** Forme des données des coulisses, telles que Supabase les renvoie. */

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
  /** Identifiant anonyme de l'appareil (`src/auteur.ts`), absent pour les anciennes anecdotes. */
  auteur: string | null;
  theme: string;
  texte: string;
  statut: Statut;
  favori: boolean;
  note: string | null;
  cree_le: string;
  modifie_le: string | null;
  modifie_par: string | null;
  /** Le lundi où elle passe (ou est passée) à l'antenne, `AAAA-MM-JJ`. */
  lundi: string | null;
  /** Sa place dans l'épisode de ce lundi. */
  rang: number | null;
  /** Nombre de mots, compté par la base. */
  mots: number;
};

export const COLONNES =
  "id, envoi, auteur, theme, texte, statut, favori, note, cree_le, modifie_le, modifie_par, lundi, rang, mots";

/** Sans 0/O ni 1/I/L : un code qu'on peut se dire à voix haute sans se tromper. */
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

/**
 * Le code court d'une personne anonyme, lisible : « K7Q2M ». Tiré de son identifiant, toujours le
 * même pour le même appareil ; le filtre, lui, utilise l'identifiant entier.
 */
export function codePersonne(auteur: string): string {
  let n = Number.parseInt(auteur.replaceAll("-", "").slice(0, 8), 16);
  let code = "";
  for (let i = 0; i < 5; i++) {
    code += ALPHABET[n % ALPHABET.length];
    n = Math.floor(n / ALPHABET.length);
  }
  return code;
}

/** Lecture à voix haute : environ 150 mots par minute. */
export const MOTS_PAR_MINUTE = 150;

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
