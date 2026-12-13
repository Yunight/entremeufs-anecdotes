import { afterEach, beforeEach, expect, test, vi } from "vite-plus/test";
import { ADRESSE, EnvoiRefuse, envoyer, preparerEnvoi } from "./envoi.ts";
import { themes } from "./themes.ts";

beforeEach(() => {
  vi.stubGlobal("location", new URL("https://anecdotes.test/"));
  vi.stubGlobal("localStorage", {
    getItem: () => "8a1d2c3b-4e5f-4a6b-9c7d-0e1f2a3b4c5d",
    setItem: () => {},
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

test("ne garde que les champs remplis, sans les espaces autour", () => {
  const corps = preparerEnvoi([
    ["ex", "  mon ex \n"],
    ["dates", "   "],
    ["voisins", ""],
  ]);
  expect([...(corps ?? [])]).toEqual([["ex", "mon ex"]]);
});

test("renvoie null quand tout est vide", () => {
  expect(preparerEnvoi([["ex", " \n "]])).toBeNull();
});

test("conserve accents, emojis et retours à la ligne", () => {
  const texte = "Il s'appelait Léo & j'ai dit « non » 💖\nFin.";
  expect(preparerEnvoi([["ex", texte]])?.get("ex")).toBe(texte);
});

test("poste les anecdotes en JSON à l'API, sans cookie ni page d'origine", async () => {
  const fetch = vi.fn(async () => new Response(null, { status: 201 }));
  vi.stubGlobal("fetch", fetch);
  await envoyer(new URLSearchParams({ ex: "x", dates: "y" }));
  expect(fetch).toHaveBeenCalledWith(
    new URL(ADRESSE, location.href),
    expect.objectContaining({
      method: "POST",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      body: JSON.stringify({
        auteur: "8a1d2c3b-4e5f-4a6b-9c7d-0e1f2a3b4c5d",
        anecdotes: [
          { theme: "ex", texte: "x" },
          { theme: "dates", texte: "y" },
        ],
      }),
    }),
  );
});

test("un refus du serveur remonte avec son message", async () => {
  vi.stubGlobal("fetch", async () =>
    Response.json({ erreur: "Doucement ma puce" }, { status: 429 }),
  );
  const essai = envoyer(new URLSearchParams({ ex: "x" }));
  await expect(essai).rejects.toBeInstanceOf(EnvoiRefuse);
  await expect(essai).rejects.toThrow("Doucement ma puce");
});

test("un refus sans message garde un message lisible", async () => {
  vi.stubGlobal("fetch", async () => new Response("<html>", { status: 504 }));
  await expect(envoyer(new URLSearchParams({ ex: "x" }))).rejects.toThrow("Ça n'est pas parti");
});

test("laisse remonter une panne réseau", async () => {
  vi.stubGlobal("fetch", () => Promise.reject(new TypeError("Failed to fetch")));
  await expect(envoyer(new URLSearchParams({ ex: "x" }))).rejects.toThrow(TypeError);
});

test("chaque thème a son identifiant, celui de son dessin", () => {
  expect(themes).toHaveLength(10);
  expect(new Set(themes.map((t) => t.slug)).size).toBe(10);
  for (const { slug, dessin } of themes) expect(slug).toBe(dessin);
});

test("les thèmes de la page sont ceux de la base, dans le même ordre", async () => {
  const { readFile } = await import("node:fs/promises");
  const sql = await readFile(
    new URL("../supabase/migrations/20261212000000_anecdotes.sql", import.meta.url),
    "utf8",
  );
  const enBase = [...sql.matchAll(/\('(\w+)', '.*', (\d+)\)/g)].map(([, slug]) => slug);
  expect(enBase).toEqual(themes.map((t) => t.slug));
});
