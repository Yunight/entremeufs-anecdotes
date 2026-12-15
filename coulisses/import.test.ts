import { readFileSync } from "node:fs";
import { expect, test } from "vite-plus/test";
import { themes } from "../src/themes.ts";
import { colonneDe, dateExcel, lireClasseur } from "./excel.ts";
import {
  colonnesDe,
  horodateurDe,
  lettreColonne,
  normaliser,
  preparer,
  TEXTE_MAX,
  themeProche,
} from "./import.ts";

const [feuille, autre] = lireClasseur(readFileSync("e2e/fichiers/reponses.xlsx"));

test("lit les feuilles, les textes, les dates et les cases colorées", () => {
  expect(feuille!.nom).toBe("Réponses au formulaire 1");
  expect(autre!.nom).toBe("Feuille 2");
  const ligne2 = feuille!.lignes.find((l) => l.numero === 2)!;
  expect(ligne2.cases.get(0)?.date?.toISOString()).toBe("2025-03-01T09:00:00.000Z");
  expect(ligne2.cases.get(1)?.texte).toBe("Il a vendu mon canapé pendant que j'étais en vacances.");
  // Jaune : pas une case lue.
  expect(ligne2.cases.get(2)?.lue).toBe(false);
  const ligne4 = feuille!.lignes.find((l) => l.numero === 4)!;
  expect(ligne4.cases.get(4)?.lue).toBe(true);
  const ligne5 = feuille!.lignes.find((l) => l.numero === 5)!;
  expect(ligne5.cases.get(1)?.lue).toBe(true);
  expect(ligne5.cases.get(2)?.texte).toBe(
    "Les voisins ont repeint MA porte en orange fluo & <rose>.",
  );
});

test("un fichier qui n'est pas un classeur est refusé clairement", () => {
  expect(() => lireClasseur(new TextEncoder().encode("pas un zip"))).toThrow(/pas un classeur/);
});

test("dates Excel lues à l'heure de Paris, été comme hiver", () => {
  // 45658 = 1er janvier 2025 ; 45853 = 15 juillet 2025.
  expect(dateExcel(45658.5).toISOString()).toBe("2025-01-01T11:00:00.000Z");
  expect(dateExcel(45853.5).toISOString()).toBe("2025-07-15T10:00:00.000Z");
});

test("colonnes : lettres, titres, thème proposé, horodatage", () => {
  expect(colonneDe("A1")).toBe(0);
  expect(colonneDe("AB12")).toBe(27);
  expect([0, 25, 26, 27].map(lettreColonne)).toEqual(["A", "Z", "AA", "AB"]);
  const colonnes = colonnesDe(feuille!);
  expect(colonnes.map((c) => c.titre)).toEqual([
    "Horodateur",
    "Vos pires anecdotes d'EXS",
    "Pires anecdotes de voisins",
    "Une question sans thème",
    "Vos pires anecdotes de colocation",
  ]);
  expect(horodateurDe(colonnes)).toBe(0);
  expect(colonnes.map((c) => themeProche(c.titre, themes) ?? null)).toEqual([
    null,
    "ex",
    "voisins",
    null,
    "colocation",
  ]);
});

test("écarte les cases lues, les doublons, les trop courtes ; garde le reste avec sa date", () => {
  const { aImporter, ecartees } = preparer(feuille!, {
    themes: new Map([
      [1, "ex"],
      [2, "voisins"],
      [4, "colocation"],
    ]),
    horodateur: 0,
    ecarterLues: true,
    ecarterCourtes: true,
  });
  expect(aImporter.map((a) => [a.ligne, a.theme])).toEqual([
    [2, "ex"],
    [2, "voisins"],
    [2, "colocation"],
    [3, "ex"],
    [5, "voisins"],
  ]);
  expect(aImporter[0]!.cree_le).toBe("2025-03-01T09:00:00.000Z");
  expect(ecartees.map((e) => [e.ligne, e.raison])).toEqual([
    [3, "courte"],
    [4, "doublon"],
    [4, "lue"],
    [5, "lue"],
  ]);
  // Options décochées : tout part, sauf le doublon.
  const tout = preparer(feuille!, {
    themes: new Map([
      [1, "ex"],
      [2, "voisins"],
      [4, "colocation"],
    ]),
    horodateur: null,
    ecarterLues: false,
    ecarterCourtes: false,
  });
  expect(tout.aImporter).toHaveLength(8);
  expect(tout.aImporter.every((a) => a.cree_le === null)).toBe(true);
  expect(tout.ecartees.map((e) => e.raison)).toEqual(["doublon"]);
});

test("un texte plus long que la base n'accepte est écarté", () => {
  const longue = {
    nom: "x",
    lignes: [
      { numero: 1, cases: new Map([[0, { texte: "Titre", lue: false }]]) },
      { numero: 2, cases: new Map([[0, { texte: "a".repeat(TEXTE_MAX + 1), lue: false }]]) },
    ],
  };
  const { aImporter, ecartees } = preparer(longue, {
    themes: new Map([[0, "ex"]]),
    horodateur: null,
    ecarterLues: true,
    ecarterCourtes: true,
  });
  expect(aImporter).toHaveLength(0);
  expect(ecartees[0]?.raison).toBe("longue");
});

test("normaliser : accents, majuscules et ponctuation ne comptent pas", () => {
  expect(normaliser("  Il a VENDU mon canapé… !")).toBe(normaliser("il a vendu mon canape"));
});
