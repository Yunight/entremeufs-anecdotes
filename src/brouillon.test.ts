import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { garderBrouillon, lireBrouillon } from "./brouillon.ts";

let stockage: Map<string, string>;

beforeEach(() => {
  vi.useFakeTimers();
  stockage = new Map();
  vi.stubGlobal("localStorage", {
    getItem: (cle: string) => stockage.get(cle) ?? null,
    setItem: (cle: string, valeur: string) => stockage.set(cle, valeur),
    removeItem: (cle: string) => stockage.delete(cle),
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test("retrouve le texte tel quel en revenant sur la page", () => {
  const texte = "Il s'appelait Léo & j'ai dit « non » 💖\nFin.";
  garderBrouillon(new URLSearchParams({ "entry.1": texte }));
  vi.advanceTimersByTime(23 * 60 * 60 * 1000);
  expect(lireBrouillon().get("entry.1")).toBe(texte);
});

test("ne laisse aucune trace une fois l'anecdote envoyée ou effacée", () => {
  garderBrouillon(new URLSearchParams({ "entry.1": "x" }));
  garderBrouillon(null);
  expect(stockage.size).toBe(0);
  expect(lireBrouillon().size).toBe(0);
});

test("oublie un brouillon de plus de 24 h", () => {
  garderBrouillon(new URLSearchParams({ "entry.1": "x" }));
  vi.advanceTimersByTime(25 * 60 * 60 * 1000);
  expect(lireBrouillon().size).toBe(0);
  expect(stockage.size).toBe(0);
});

test("n'empêche pas d'écrire quand le navigateur bloque le stockage", () => {
  vi.stubGlobal("localStorage", undefined);
  expect(() => garderBrouillon(new URLSearchParams({ "entry.1": "x" }))).not.toThrow();
  expect(lireBrouillon().size).toBe(0);
});
