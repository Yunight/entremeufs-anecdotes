import { expect, test, vi } from "vite-plus/test";
import type { Reglages } from "./depot.ts";
import { donnerThemes } from "./themes.ts";

const REGLAGES: Reglages = { supabase: "https://projet.supabase.co", cle: "sb_secret_x", sel: "s" };
const requete = (methode = "GET") =>
  new Request("https://anecdotes.test/api/themes", { method: methode });

const LIGNES = [
  {
    slug: "ex",
    titre: " Les exs ",
    sous_titre: null,
    invite: "Alors ?",
    dessin: "ex",
    mouvement: "soupir",
  },
  {
    slug: "nouveau-theme",
    titre: "<b>Nouveau</b>",
    sous_titre: "Dis tout",
    invite: "",
    dessin: "/dessins/nouveau-ab12.webp",
    mouvement: "danse",
  },
  {
    slug: "abime",
    titre: "Abîmé",
    sous_titre: null,
    invite: "",
    dessin: "x/../y",
    mouvement: "danse",
  },
];

test("lit les thèmes visibles, dans l'ordre, avec la clé secrète, et les garde un peu en cache", async () => {
  const appeler = vi.fn<typeof fetch>(async () => Response.json(LIGNES));
  const reponse = await donnerThemes(requete(), REGLAGES, appeler);
  expect(reponse.status).toBe(200);
  expect(reponse.headers.get("cache-control")).toContain("s-maxage=15");
  expect(await reponse.json()).toEqual({
    themes: [
      { slug: "ex", titre: "Les exs", invite: "Alors ?", dessin: "ex", mouvement: "soupir" },
      {
        slug: "nouveau-theme",
        titre: "<b>Nouveau</b>",
        sousTitre: "Dis tout",
        invite: "",
        dessin: "/dessins/nouveau-ab12.webp",
        mouvement: "danse",
      },
    ],
  });
  const [adresse, options] = appeler.mock.calls[0];
  expect(adresse).toBe(
    "https://projet.supabase.co/rest/v1/themes?select=slug,titre,sous_titre,invite,dessin,mouvement&actif=is.true&order=ordre.asc,slug.asc",
  );
  expect(options?.headers).toMatchObject({ apikey: "sb_secret_x" });
});

test("rien en cache quand la base ne répond pas : la page garde ses thèmes", async () => {
  for (const appeler of [
    vi.fn<typeof fetch>(async () => new Response("{}", { status: 500 })),
    vi.fn<typeof fetch>(async () => Promise.reject(new TypeError("réseau"))),
    vi.fn<typeof fetch>(async () => Response.json([])),
  ]) {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const reponse = await donnerThemes(requete(), REGLAGES, appeler);
    expect(reponse.status).toBe(502);
    expect(reponse.headers.get("cache-control")).toBe("no-store");
  }
});

test("refuse les autres méthodes et l'absence de réglages", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  expect((await donnerThemes(requete("POST"), REGLAGES)).status).toBe(405);
  expect((await donnerThemes(requete(), undefined)).status).toBe(500);
});
