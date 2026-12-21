import { expect, test } from "vite-plus/test";
import { type Anecdote, codePersonne } from "./donnees.ts";
import { cellule, enCsv, enJson, nomDeFichier } from "./export.ts";

const ANECDOTE: Anecdote = {
  id: "a1",
  envoi: "e1",
  auteur: "8a1d2c3b-4e5f-4a6b-9c7d-0e1f2a3b4c5d",
  theme: "ex",
  texte: "Il m'a dit \"reviens\"; j'ai dit non\nFin.",
  statut: "retenue",
  favori: true,
  note: null,
  cree_le: "2026-12-12T16:04:00Z",
  modifie_le: null,
  modifie_par: null,
  lundi: null,
  rang: null,
  mots: 8,
};

test("CSV pour Excel : marque UTF-8, point-virgule, heure de Paris, guillemets échappés", () => {
  const csv = enCsv([ANECDOTE]);
  expect(
    csv.startsWith("﻿Date;Thème;Statut;Favori;Anecdote;Note;Personne;Envoi;Identifiant\r\n"),
  ).toBe(true);
  expect(csv).toContain(
    `2026-12-12 17:04;Les exs de la muerte;Retenue;oui;"Il m'a dit ""reviens""; j'ai dit non\nFin.";;${codePersonne(ANECDOTE.auteur ?? "")};e1;a1\r\n`,
  );
});

test("une anecdote piégée ne devient jamais une formule Excel", () => {
  for (const piege of ['=HYPERLINK("x")', "+1", "-2+3", "@SUM(A1)", "\t=1"]) {
    expect(cellule(piege).replace(/^"/, "").startsWith("'")).toBe(true);
  }
  expect(cellule("Normal")).toBe("Normal");
});

test("JSON : lisible, avec le titre du thème", () => {
  expect(JSON.parse(enJson([ANECDOTE]))).toEqual([
    {
      id: "a1",
      envoi: "e1",
      auteur: ANECDOTE.auteur,
      personne: codePersonne(ANECDOTE.auteur ?? ""),
      theme: "ex",
      titre_theme: "Les exs de la muerte",
      texte: ANECDOTE.texte,
      statut: "retenue",
      favori: true,
      note: null,
      cree_le: ANECDOTE.cree_le,
    },
  ]);
});

test("le nom du fichier porte la date du jour", () => {
  expect(nomDeFichier("csv", new Date("2026-12-12T23:30:00Z"))).toBe(
    "anecdotes-entre-meufs-2026-12-13.csv",
  );
  expect(nomDeFichier("json", new Date("2026-12-12T10:00:00Z"), true)).toBe(
    "anecdotes-entre-meufs-2026-12-12-selection.json",
  );
});
