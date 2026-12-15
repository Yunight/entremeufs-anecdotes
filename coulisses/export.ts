/** Export des anecdotes filtrées, en CSV (pour Excel ou Numbers) et en JSON. */
import { titreTheme } from "./catalogue.ts";
import { type Anecdote, codePersonne, NOMS_STATUTS } from "./donnees.ts";

const ENTETES = [
  "Date",
  "Thème",
  "Statut",
  "Favori",
  "Anecdote",
  "Note",
  "Personne",
  "Envoi",
  "Identifiant",
];

/** Date lisible, heure de Paris : « 2026-12-12 17:04 ». */
export function dateLisible(iso: string, fuseau = "Europe/Paris"): string {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: fuseau,
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(iso));
}

/**
 * Une cellule CSV. Une cellule qui commence par = + - @ serait exécutée comme une formule par
 * Excel : une anecdote piégée pourrait alors lancer une commande. On la neutralise avec une apostrophe.
 */
export function cellule(valeur: string): string {
  const sure = /^[=+\-@\t\r]/.test(valeur) ? `'${valeur}` : valeur;
  return /[";\n\r]/.test(sure) ? `"${sure.replaceAll('"', '""')}"` : sure;
}

/** CSV à la française : point-virgule et marque UTF-8, pour qu'Excel ouvre les accents sans souci. */
export function enCsv(anecdotes: Anecdote[], fuseau?: string): string {
  const lignes = anecdotes.map((a) =>
    [
      dateLisible(a.cree_le, fuseau),
      titreTheme(a.theme),
      NOMS_STATUTS[a.statut],
      a.favori ? "oui" : "non",
      a.texte,
      a.note ?? "",
      a.auteur ? codePersonne(a.auteur) : "",
      a.envoi,
      a.id,
    ]
      .map(cellule)
      .join(";"),
  );
  return `﻿${[ENTETES.join(";"), ...lignes].join("\r\n")}\r\n`;
}

export function enJson(anecdotes: Anecdote[]): string {
  return JSON.stringify(
    anecdotes.map(({ id, envoi, auteur, theme, texte, statut, favori, note, cree_le }) => ({
      id,
      envoi,
      auteur,
      personne: auteur ? codePersonne(auteur) : null,
      theme,
      titre_theme: titreTheme(theme),
      texte,
      statut,
      favori,
      note,
      cree_le,
    })),
    null,
    2,
  );
}

export function nomDeFichier(
  extension: "csv" | "json",
  maintenant = new Date(),
  selection = false,
): string {
  const jour = dateLisible(maintenant.toISOString()).slice(0, 10);
  return `anecdotes-entre-meufs-${jour}${selection ? "-selection" : ""}.${extension}`;
}
