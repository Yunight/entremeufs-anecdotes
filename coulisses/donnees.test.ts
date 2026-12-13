import { expect, test } from "vite-plus/test";
import { codePersonne, longueur } from "./donnees.ts";

test("le code d'une personne : court, lisible, toujours le même pour le même appareil", () => {
  const id = "8a1d2c3b-4e5f-4a6b-9c7d-0e1f2a3b4c5d";
  expect(codePersonne(id)).toMatch(/^[2-9A-HJKMNP-Z]{5}$/);
  expect(codePersonne(id)).toBe(codePersonne(id));
  expect(codePersonne("00000000-0000-4000-8000-000000000000")).toBe("22222");
  expect(codePersonne("ffffffff-0000-4000-8000-000000000000")).not.toBe(codePersonne(id));
});

test("la longueur ne s'affiche que pour les longues histoires", () => {
  expect(longueur("Il est parti avec mon chat.")).toBe("");
  expect(longueur("mot ".repeat(99))).toBe("");
  expect(longueur("mot ".repeat(100))).toBe("100 mots, ≈ 1 min à voix haute");
  expect(longueur(`${"mot\n".repeat(1200)}  `)).toBe("1\u202f200 mots, ≈ 8 min à voix haute");
});
