import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { doitAfficherBd, noterBdVue, noterReservation } from "./bd.ts";

const HEURE = 60 * 60 * 1000;
const AVANT = new Date(2026, 11, 11, 12).getTime();

beforeEach(() => {
  const stockage = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (cle: string) => stockage.get(cle) ?? null,
    setItem: (cle: string, valeur: string) => stockage.set(cle, valeur),
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

test("s'affiche à la première visite avant la sortie, jour de sortie compris", () => {
  expect(doitAfficherBd(AVANT, "", true)).toBe(true);
  expect(doitAfficherBd(new Date(2027, 1, 4, 23, 59).getTime(), "", true)).toBe(true);
});

test("ne s'affiche plus après le jour de sortie", () => {
  expect(doitAfficherBd(new Date(2027, 1, 5, 0, 1).getTime(), "", true)).toBe(false);
});

test("une fois par jour au plus : pas deux fois le même jour, de nouveau le lendemain", () => {
  noterBdVue(new Date(2026, 11, 11, 0, 5).getTime());
  expect(doitAfficherBd(new Date(2026, 11, 11, 23, 55).getTime(), "", true)).toBe(false);
  expect(doitAfficherBd(new Date(2026, 11, 12, 0, 1).getTime(), "", true)).toBe(true);
});

test("la règle du jour vaut aussi avec ?bd", () => {
  noterBdVue(AVANT);
  expect(doitAfficherBd(AVANT + HEURE, "?bd", false)).toBe(false);
  expect(doitAfficherBd(AVANT + 24 * HEURE, "?bd", false)).toBe(true);
});

test("« Je réserve » la fait disparaître pour de bon, même avec ?bd", () => {
  noterBdVue(AVANT);
  noterReservation();
  expect(doitAfficherBd(AVANT + 30 * 24 * HEURE, "", true)).toBe(false);
  expect(doitAfficherBd(AVANT + 30 * 24 * HEURE, "?bd", false)).toBe(false);
});

test("reprend l'ancienne forme du stockage", () => {
  localStorage.setItem("entremeufs-bd", JSON.stringify({ choix: "plus-tard", date: AVANT }));
  expect(doitAfficherBd(AVANT + HEURE, "?bd", false)).toBe(false);
  localStorage.setItem("entremeufs-bd", JSON.stringify({ choix: "reserve", date: AVANT }));
  expect(doitAfficherBd(AVANT + 30 * 24 * HEURE, "?bd", false)).toBe(false);
});

test("s'affiche quand même si le stockage est bloqué", () => {
  vi.stubGlobal("localStorage", {
    getItem: () => {
      throw new Error("bloqué");
    },
    setItem: () => {
      throw new Error("bloqué");
    },
  });
  noterBdVue(AVANT);
  noterReservation();
  expect(doitAfficherBd(AVANT, "", true)).toBe(true);
});

test("reste fermée pour tout le monde tant qu'elle n'est pas ouverte à toutes", () => {
  expect(doitAfficherBd(AVANT, "", false)).toBe(false);
  expect(doitAfficherBd(AVANT, "?autre=1", false)).toBe(false);
});

test("`?bd` l'ouvre même après la sortie", () => {
  expect(doitAfficherBd(new Date(2027, 5, 1).getTime(), "?x=1&bd=1", false)).toBe(true);
});
