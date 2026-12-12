import { expect, test } from "vite-plus/test";
import { longueur } from "./donnees.ts";

test("la longueur ne s'affiche que pour les longues histoires", () => {
  expect(longueur("Il est parti avec mon chat.")).toBe("");
  expect(longueur("mot ".repeat(99))).toBe("");
  expect(longueur("mot ".repeat(100))).toBe("100 mots, ≈ 1 min à voix haute");
  expect(longueur(`${"mot\n".repeat(1200)}  `)).toBe("1\u202f200 mots, ≈ 8 min à voix haute");
});
