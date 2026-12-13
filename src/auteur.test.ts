import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function stockage(depart: Record<string, string> = {}) {
  const valeurs = new Map(Object.entries(depart));
  return {
    getItem: (cle: string) => valeurs.get(cle) ?? null,
    setItem: (cle: string, valeur: string) => void valeurs.set(cle, valeur),
    valeurs,
  };
}

beforeEach(() => {
  vi.resetModules();
});
afterEach(() => {
  vi.unstubAllGlobals();
});

test("tire un identifiant au hasard et le garde sur l'appareil", async () => {
  const s = stockage();
  vi.stubGlobal("localStorage", s);
  const { identifiantAnonyme } = await import("./auteur.ts");
  const premier = identifiantAnonyme();
  expect(premier).toMatch(UUID);
  expect(identifiantAnonyme()).toBe(premier);
  expect(s.valeurs.get("entremeufs-auteur")).toBe(premier);
});

test("reprend celui déjà gardé, en remplace un abîmé", async () => {
  const garde = "8a1d2c3b-4e5f-4a6b-9c7d-0e1f2a3b4c5d";
  vi.stubGlobal("localStorage", stockage({ "entremeufs-auteur": garde }));
  const { identifiantAnonyme } = await import("./auteur.ts");
  expect(identifiantAnonyme()).toBe(garde);

  vi.stubGlobal("localStorage", stockage({ "entremeufs-auteur": "<script>" }));
  expect(identifiantAnonyme()).toMatch(UUID);
});

test("stockage bloqué : le même identifiant pendant toute la visite", async () => {
  vi.stubGlobal("localStorage", {
    getItem: () => {
      throw new Error("bloqué");
    },
  });
  const { identifiantAnonyme } = await import("./auteur.ts");
  const premier = identifiantAnonyme();
  expect(premier).toMatch(UUID);
  expect(identifiantAnonyme()).toBe(premier);
});

test("sans crypto.randomUUID (vieux navigateurs), un identifiant de la même forme", async () => {
  vi.stubGlobal("localStorage", stockage());
  const vrai = globalThis.crypto;
  vi.stubGlobal("crypto", {
    getRandomValues: <T extends Uint8Array<ArrayBuffer>>(t: T) => vrai.getRandomValues(t),
  });
  const { identifiantAnonyme } = await import("./auteur.ts");
  expect(identifiantAnonyme()).toMatch(UUID);
});

test("« Tout effacer » oublie l'identifiant : la personne suivante en a un autre", async () => {
  const s = stockage();
  vi.stubGlobal("localStorage", { ...s, removeItem: (cle: string) => void s.valeurs.delete(cle) });
  const { identifiantAnonyme, oublierIdentifiant } = await import("./auteur.ts");
  const avant = identifiantAnonyme();
  oublierIdentifiant();
  expect(s.valeurs.has("entremeufs-auteur")).toBe(false);
  expect(identifiantAnonyme()).not.toBe(avant);
});
