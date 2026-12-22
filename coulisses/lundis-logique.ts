/**
 * Ce que la page Lundis calcule sans toucher à l'écran ni à la base : l'ordre d'un épisode,
 * l'adresse du mode focus, la taille du texte, les repères pendant la lecture, la réserve.
 */
import { dureeLisible, estLundi, lundisDeReserve } from "./calendrier.ts";
import type { Anecdote } from "./donnees.ts";

/** Dans l'ordre de l'épisode ; à place égale (deux ajouts en même temps), la plus ancienne. */
export function dansLOrdre(anecdotes: Anecdote[]): Anecdote[] {
  return [...anecdotes].sort(
    (a, b) => (a.rang ?? 1000) - (b.rang ?? 1000) || a.cree_le.localeCompare(b.cree_le),
  );
}

// ---------- Le mode focus ----------

/** `lundis/2026-12-28/2` : le lundi, et la place de l'anecdote à l'écran (à partir de 1). */
export function adresseFocus(lundi: string, place: number): string {
  return `lundis/${lundi}/${place}`;
}

/** L'inverse, prudent : une adresse qui n'est pas celle d'un vrai lundi ne mène nulle part. */
export function lireAdresseFocus(ancre: string): { lundi: string; place: number } | null {
  const [page, lundi, place] = ancre.split("/");
  if (page !== "lundis" || !lundi || !estLundi(lundi)) return null;
  const nombre = Number(place);
  return { lundi, place: Number.isInteger(nombre) && nombre >= 1 ? nombre : 1 };
}

export function bornerPlace(place: number, total: number): number {
  return Math.min(Math.max(place, 1), Math.max(total, 1));
}

/** En pixels : assez gros pour deux personnes à 60-80 cm de l'écran. */
export const TAILLE_FOCUS = { depart: 30, min: 20, max: 48, pas: 2 } as const;

/** La taille gardée dans le navigateur ; tout ce qui n'en est pas une redonne celle de départ. */
export function lireTaille(stockee: string | null): number {
  const taille = Number(stockee);
  const valide =
    stockee !== null &&
    Number.isInteger(taille) &&
    taille >= TAILLE_FOCUS.min &&
    taille <= TAILLE_FOCUS.max &&
    (taille - TAILLE_FOCUS.min) % TAILLE_FOCUS.pas === 0;
  return valide ? taille : TAILLE_FOCUS.depart;
}

export function tailleSuivante(taille: number, sens: 1 | -1): number {
  const suivante = taille + sens * TAILLE_FOCUS.pas;
  return Math.min(Math.max(suivante, TAILLE_FOCUS.min), TAILLE_FOCUS.max);
}

/** « 2/5 · reste ~31 min » : `motsRestants` compte l'anecdote à l'écran et les suivantes. */
export function texteRepere(place: number, total: number, motsRestants: number): string {
  const duree = dureeLisible(motsRestants);
  return `${place}/${total} · reste ${duree.startsWith("<") ? duree : `~${duree}`}`;
}

/**
 * Où en est la lecture quand le lundi change sous nos yeux (une autre personne range ou retire) :
 * l'anecdote à l'écran garde sa place ; retirée, on passe à celle qui la suivait (ou à la
 * nouvelle dernière). Renvoie une place à partir de 1, ou -1 s'il ne reste rien.
 */
export function placeApresChangement(avant: string[], courant: string, apres: string[]): number {
  if (apres.length === 0) return -1;
  const encore = apres.indexOf(courant);
  if (encore >= 0) return encore + 1;
  for (const suivante of avant.slice(avant.indexOf(courant) + 1)) {
    const place = apres.indexOf(suivante);
    if (place >= 0) return place + 1;
  }
  return apres.length;
}

// ---------- La réserve ----------

/** Les favorites d'abord, puis les plus anciennes : celles qui attendent depuis longtemps. */
export function ordreReserve(anecdotes: Anecdote[]): Anecdote[] {
  return [...anecdotes].sort(
    (a, b) => Number(b.favori) - Number(a.favori) || a.cree_le.localeCompare(b.cree_le),
  );
}

/** « 2 retenues pas encore prévues · 19 min · pas de quoi remplir un lundi ». */
export function texteReserve(nombre: number, mots: number, cible: number): string {
  if (nombre === 0) return "Aucune retenue en attente d'un lundi.";
  const pluriel = nombre > 1 ? "s" : "";
  const lundis = lundisDeReserve(mots, cible);
  const remplir =
    lundis === 0
      ? "pas de quoi remplir un lundi"
      : `de quoi remplir ${lundis} lundi${lundis > 1 ? "s" : ""}`;
  return `${nombre} retenue${pluriel} pas encore prévue${pluriel} · ${dureeLisible(mots)} · ${remplir}`;
}
