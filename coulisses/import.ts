/**
 * Préparation d'un import Excel, sans rien envoyer : quelles colonnes vont dans quels thèmes,
 * quelles réponses partent, lesquelles sont écartées et pourquoi. La base refait les contrôles
 * (droits, thème, longueur) et écarte aussi ce qu'elle a déjà.
 */
import type { Feuille } from "./excel.ts";

export const TEXTE_MAX = 30_000;
/** En dessous, une réponse est trop courte pour être une anecdote (« Oui », « Test »…). */
export const TEXTE_MIN = 15;

export type Colonne = { index: number; titre: string; remplies: number; dates: number };

export type Reglages = {
  /** Colonne → thème (absent : colonne ignorée). */
  themes: ReadonlyMap<number, string>;
  /** Colonne de l'horodatage (`null` : date de l'import). */
  horodateur: number | null;
  ecarterLues: boolean;
  ecarterCourtes: boolean;
};

export type Raison = "lue" | "doublon" | "courte" | "longue";
export const RAISONS: Record<Raison, [string, string]> = {
  lue: ["déjà lue (case noire ou grise)", "déjà lues (cases noires ou grises)"],
  doublon: ["doublon dans le fichier", "doublons dans le fichier"],
  courte: [
    `trop courte (moins de ${TEXTE_MIN} signes)`,
    `trop courtes (moins de ${TEXTE_MIN} signes)`,
  ],
  longue: [
    `trop longue (plus de ${TEXTE_MAX} signes)`,
    `trop longues (plus de ${TEXTE_MAX} signes)`,
  ],
};

export type Reponse = { ligne: number; colonne: number; theme: string; texte: string };
export type AImporter = Reponse & { envoi: number; cree_le: string | null };
export type Ecartee = Reponse & { raison: Raison };

/** Minuscules, sans accents ni ponctuation, espaces réduits : pour comparer des textes. */
export function normaliser(texte: string): string {
  return texte
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** Les colonnes de la feuille, avec le titre lu sur la première ligne. */
export function colonnesDe(feuille: Feuille): Colonne[] {
  const [entete, ...lignes] = feuille.lignes;
  const indexes = new Set<number>();
  for (const ligne of feuille.lignes) for (const i of ligne.cases.keys()) indexes.add(i);
  return [...indexes]
    .sort((a, b) => a - b)
    .map((index) => {
      let remplies = 0;
      let dates = 0;
      for (const ligne of lignes) {
        const c = ligne.cases.get(index);
        if (c?.texte.trim()) remplies++;
        if (c?.date) dates++;
      }
      return { index, titre: entete?.cases.get(index)?.texte.trim() ?? "", remplies, dates };
    });
}

/** Mots trop courants pour dire de quel thème il s'agit (« Vos pires anecdotes de… »). */
const MOTS_VIDES = new Set(
  "anecdote anecdotes pire pires plus a au aux avec ce ces d de des du en et il j je l la le les ma me mes mon ne nous on ou par pas pour qu que qui sa se ses son sur ta te tes ton tu un une vos votre vous y".split(
    " ",
  ),
);
const mots = (texte: string) =>
  new Set(
    normaliser(texte)
      .split(" ")
      .filter((m) => m.length > 1 && !MOTS_VIDES.has(m)),
  );

/**
 * Le thème dont le titre ressemble le plus à celui de la colonne (mots en commun), s'il y en a un
 * nettement plus proche que les autres. Sinon rien : l'admin choisit.
 */
export function themeProche(
  titre: string,
  themes: readonly { slug: string; titre: string }[],
): string | undefined {
  const colonne = mots(titre);
  if (!colonne.size) return undefined;
  const scores = themes
    .map(({ slug, titre: t }) => {
      const theme = mots(t);
      let communs = 0;
      for (const mot of theme) if (colonne.has(mot)) communs++;
      return { slug, score: communs / Math.max(1, Math.min(theme.size, colonne.size)) };
    })
    .sort((a, b) => b.score - a.score);
  const [premier, second] = scores;
  if (!premier || premier.score < 0.5) return undefined;
  if (second && second.score >= premier.score) return undefined;
  return premier.slug;
}

/** La colonne d'horodatage : son titre le dit, ou presque toutes ses cases sont des dates. */
export function horodateurDe(colonnes: readonly Colonne[]): number | null {
  const parTitre = colonnes.find((c) => /horodat|date|timestamp/i.test(normaliser(c.titre)));
  if (parTitre && parTitre.dates > 0) return parTitre.index;
  const parContenu = colonnes.find((c) => c.remplies > 0 && c.dates >= c.remplies * 0.9);
  return parContenu?.index ?? null;
}

/**
 * Les réponses à importer et celles écartées. Une ligne du tableur = une personne : ses réponses
 * gardent le même numéro d'envoi, comme si elle avait rempli le formulaire du site.
 */
export function preparer(
  feuille: Feuille,
  reglages: Reglages,
): { aImporter: AImporter[]; ecartees: Ecartee[] } {
  const aImporter: AImporter[] = [];
  const ecartees: Ecartee[] = [];
  const vues = new Set<string>();
  const colonnes = [...reglages.themes].sort(([a], [b]) => a - b);
  // La première ligne porte les titres des colonnes.
  for (const ligne of feuille.lignes.slice(1)) {
    const date =
      reglages.horodateur === null ? undefined : ligne.cases.get(reglages.horodateur)?.date;
    for (const [colonne, theme] of colonnes) {
      const c = ligne.cases.get(colonne);
      const texte = c?.texte.trim() ?? "";
      if (!c || !texte) continue;
      const reponse: Reponse = { ligne: ligne.numero, colonne, theme, texte };
      const cle = `${theme}\n${normaliser(texte)}`;
      let raison: Raison | undefined;
      if (reglages.ecarterLues && c.lue) raison = "lue";
      else if (texte.length > TEXTE_MAX) raison = "longue";
      else if (reglages.ecarterCourtes && texte.length < TEXTE_MIN) raison = "courte";
      else if (vues.has(cle)) raison = "doublon";
      if (raison) {
        ecartees.push({ ...reponse, raison });
        continue;
      }
      vues.add(cle);
      aImporter.push({ ...reponse, envoi: ligne.numero, cree_le: date?.toISOString() ?? null });
    }
  }
  return { aImporter, ecartees };
}

/** « A », « B »… « AA » : le nom de la colonne dans le tableur. */
export function lettreColonne(index: number): string {
  let lettres = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    lettres = String.fromCharCode(65 + ((n - 1) % 26)) + lettres;
  }
  return lettres;
}
