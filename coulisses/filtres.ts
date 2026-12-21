/**
 * Filtres du tableau de bord. Ils vivent dans l'adresse de la page : un lien partagé ou une page
 * rechargée montre la même sélection.
 */
import { STATUTS, type Statut } from "./donnees.ts";
import { SLUG } from "../src/themes.ts";

export type Tri = "recent" | "ancien";

export type Filtres = {
  /** Recherche plein texte, en français, sans tenir compte des accents. */
  texte: string;
  themes: string[];
  statut: Statut | "";
  favori: boolean;
  /** Seulement celles qu'on peut encore prévoir pour un lundi (nouvelles ou retenues, sans lundi). */
  libres: boolean;
  /** Dates `AAAA-MM-JJ`, jour de fin compris. */
  du: string;
  au: string;
  /** Les anecdotes d'un même envoi. */
  envoi: string;
  /** Les anecdotes d'une même personne anonyme (même appareil). */
  personne: string;
  tri: Tri;
};

export const AUCUN_FILTRE: Filtres = {
  texte: "",
  themes: [],
  statut: "",
  favori: false,
  libres: false,
  du: "",
  au: "",
  envoi: "",
  personne: "",
  tri: "recent",
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Lit les filtres dans l'adresse, en ignorant tout ce qui n'a pas de sens. */
export function lireFiltres(adresse: string): Filtres {
  const p = new URLSearchParams(adresse);
  const statut = p.get("statut") ?? "";
  const du = p.get("du") ?? "";
  const au = p.get("au") ?? "";
  const envoi = p.get("envoi") ?? "";
  const personne = p.get("personne") ?? "";
  return {
    texte: (p.get("q") ?? "").trim(),
    themes: (p.get("themes") ?? "").split(",").filter((slug) => SLUG.test(slug)),
    statut: (STATUTS as readonly string[]).includes(statut) ? (statut as Statut) : "",
    favori: p.get("favori") === "1",
    libres: p.get("libres") === "1",
    du: DATE.test(du) ? du : "",
    au: DATE.test(au) ? au : "",
    envoi: UUID.test(envoi) ? envoi : "",
    personne: UUID.test(personne) ? personne : "",
    tri: p.get("tri") === "ancien" ? "ancien" : "recent",
  };
}

/** L'inverse de `lireFiltres` : seulement ce qui diffère des valeurs par défaut. */
export function ecrireFiltres(filtres: Filtres): string {
  const p = new URLSearchParams();
  if (filtres.texte) p.set("q", filtres.texte);
  if (filtres.themes.length) p.set("themes", filtres.themes.join(","));
  if (filtres.statut) p.set("statut", filtres.statut);
  if (filtres.favori) p.set("favori", "1");
  if (filtres.libres) p.set("libres", "1");
  if (filtres.du) p.set("du", filtres.du);
  if (filtres.au) p.set("au", filtres.au);
  if (filtres.envoi) p.set("envoi", filtres.envoi);
  if (filtres.personne) p.set("personne", filtres.personne);
  if (filtres.tri !== "recent") p.set("tri", filtres.tri);
  const texte = p.toString();
  return texte ? `?${texte}` : "";
}

export function filtresActifs(filtres: Filtres): boolean {
  return ecrireFiltres({ ...filtres, tri: "recent" }) !== "";
}

/** Début d'un jour à l'heure de Paris (celle du navigateur), en ISO. */
export function debutDuJour(jour: string, decalage = 0): string {
  const [annee, mois, date] = jour.split("-").map(Number);
  return new Date(annee, mois - 1, date + decalage).toISOString();
}

/** Ce que la requête Supabase doit savoir faire : juste assez pour être imitée dans les tests. */
export interface Requete<T> {
  in(colonne: string, valeurs: string[]): T;
  eq(colonne: string, valeur: string | boolean): T;
  is(colonne: string, valeur: null): T;
  gte(colonne: string, valeur: string): T;
  lt(colonne: string, valeur: string): T;
  textSearch(colonne: string, recherche: string, options: { config: string; type: "websearch" }): T;
  order(colonne: string, options: { ascending: boolean }): T;
}

/** Applique les filtres à une requête Supabase sur `anecdotes`. */
export function appliquerFiltres<T extends Requete<T>>(requete: T, filtres: Filtres): T {
  let r = requete;
  if (filtres.themes.length) r = r.in("theme", filtres.themes);
  if (filtres.statut) r = r.eq("statut", filtres.statut);
  if (filtres.favori) r = r.eq("favori", true);
  if (filtres.libres) {
    r = r.is("lundi", null);
    if (!filtres.statut) r = r.in("statut", ["nouvelle", "retenue"]);
  }
  if (filtres.envoi) r = r.eq("envoi", filtres.envoi);
  if (filtres.personne) r = r.eq("auteur", filtres.personne);
  if (filtres.du) r = r.gte("cree_le", debutDuJour(filtres.du));
  if (filtres.au) r = r.lt("cree_le", debutDuJour(filtres.au, 1));
  if (filtres.texte) {
    r = r.textSearch("recherche", filtres.texte, { config: "francais", type: "websearch" });
  }
  const ascending = filtres.tri === "ancien";
  return r.order("cree_le", { ascending }).order("id", { ascending });
}
