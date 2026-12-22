import { expect, test } from "vite-plus/test";
import type { Anecdote } from "./donnees.ts";
import {
  adresseFocus,
  bornerPlace,
  dansLOrdre,
  lireAdresseFocus,
  lireTaille,
  ordreReserve,
  placeApresChangement,
  tailleSuivante,
  texteRepere,
  texteReserve,
} from "./lundis-logique.ts";

function anecdote(id: string, autres: Partial<Anecdote> = {}): Anecdote {
  return {
    id,
    envoi: id,
    auteur: null,
    theme: "drole",
    texte: "Une histoire.",
    statut: "retenue",
    favori: false,
    note: null,
    cree_le: "2026-12-01T10:00:00Z",
    modifie_le: null,
    modifie_par: null,
    lundi: null,
    rang: null,
    mots: 2,
    ...autres,
  };
}

test("dans l'ordre de l'épisode ; à place égale, la plus ancienne", () => {
  const ordre = dansLOrdre([
    anecdote("sans-place", { cree_le: "2026-11-01T00:00:00Z" }),
    anecdote("deux-recente", { rang: 2, cree_le: "2026-12-02T00:00:00Z" }),
    anecdote("un", { rang: 1 }),
    anecdote("deux-ancienne", { rang: 2, cree_le: "2026-11-30T00:00:00Z" }),
  ]);
  expect(ordre.map((a) => a.id)).toEqual(["un", "deux-ancienne", "deux-recente", "sans-place"]);
});

test("l'adresse du mode focus : lundi et place, lue avec prudence", () => {
  expect(adresseFocus("2026-12-28", 2)).toBe("lundis/2026-12-28/2");
  expect(lireAdresseFocus("lundis/2026-12-28/2")).toEqual({ lundi: "2026-12-28", place: 2 });
  expect(lireAdresseFocus("lundis/2026-12-28")).toEqual({ lundi: "2026-12-28", place: 1 });
  expect(lireAdresseFocus("lundis/2026-12-28/0")).toEqual({ lundi: "2026-12-28", place: 1 });
  expect(lireAdresseFocus("lundis/2026-12-28/abc")).toEqual({ lundi: "2026-12-28", place: 1 });
  expect(lireAdresseFocus("lundis/2026-12-29/1")).toBeNull(); // un mardi
  expect(lireAdresseFocus("lundis/2026-13-45/1")).toBeNull();
  expect(lireAdresseFocus("lundis")).toBeNull();
  expect(lireAdresseFocus("anecdotes")).toBeNull();
});

test("la place se borne au nombre d'anecdotes", () => {
  expect(bornerPlace(9, 5)).toBe(5);
  expect(bornerPlace(0, 5)).toBe(1);
  expect(bornerPlace(3, 5)).toBe(3);
});

test("la taille du texte : 30 au départ, de 20 à 48 par pas de 2", () => {
  expect(lireTaille(null)).toBe(30);
  expect(lireTaille("abc")).toBe(30);
  expect(lireTaille("100")).toBe(30);
  expect(lireTaille("31")).toBe(30); // pas un pas de 2
  expect(lireTaille("36")).toBe(36);
  expect(tailleSuivante(30, 1)).toBe(32);
  expect(tailleSuivante(48, 1)).toBe(48);
  expect(tailleSuivante(20, -1)).toBe(20);
});

test("le repère : la place et le temps qui reste", () => {
  expect(texteRepere(2, 5, 4_650)).toBe("2/5 · reste ~31 min");
  expect(texteRepere(5, 5, 100)).toBe("5/5 · reste < 1 min");
});

test("après un changement, l'anecdote à l'écran reste, sinon celle qui la suivait", () => {
  expect(placeApresChangement(["a", "b", "c"], "b", ["c", "b", "a"])).toBe(2);
  expect(placeApresChangement(["a", "b", "c"], "b", ["a", "c"])).toBe(2);
  expect(placeApresChangement(["a", "b", "c"], "c", ["a", "b"])).toBe(2); // la nouvelle dernière
  expect(placeApresChangement(["a"], "a", [])).toBe(-1);
});

test("la réserve : favorites d'abord, puis les plus anciennes", () => {
  const recente = anecdote("recente", { cree_le: "2026-12-10T00:00:00Z" });
  const ancienneFavorite = anecdote("ancienne-favorite", {
    favori: true,
    cree_le: "2026-12-05T00:00:00Z",
  });
  const ancienne = anecdote("ancienne", { cree_le: "2026-12-01T00:00:00Z" });
  const recenteFavorite = anecdote("recente-favorite", {
    favori: true,
    cree_le: "2026-12-12T00:00:00Z",
  });
  expect(
    ordreReserve([recente, recenteFavorite, ancienneFavorite, ancienne]).map((a) => a.id),
  ).toEqual(["ancienne-favorite", "recente-favorite", "ancienne", "recente"]);
});

test("la réserve tient en une ligne", () => {
  expect(texteReserve(0, 0, 45)).toBe("Aucune retenue en attente d'un lundi.");
  expect(texteReserve(1, 900, 45)).toBe(
    "1 retenue pas encore prévue · 6 min · pas de quoi remplir un lundi",
  );
  expect(texteReserve(2, 2_850, 45)).toBe(
    "2 retenues pas encore prévues · 19 min · pas de quoi remplir un lundi",
  );
  expect(texteReserve(3, 12_000, 45)).toBe(
    "3 retenues pas encore prévues · 1 h 20 · de quoi remplir 2 lundis",
  );
  expect(texteReserve(1, 6_000, 45)).toBe(
    "1 retenue pas encore prévue · 40 min · de quoi remplir 1 lundi",
  );
});
