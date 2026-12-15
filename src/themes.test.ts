import { expect, test } from "vite-plus/test";
import { echapper, stickersHtml, themesHtml } from "./rendu.ts";
import {
  DESSINS,
  depuisLigne,
  lireThemes,
  NOMS_MOUVEMENTS,
  slugDepuisTitre,
  themes,
} from "./themes.ts";

test("l'identifiant d'un nouveau thème vient de son titre, sans accent ni doublon", () => {
  const pris = new Set(["les-pires-dates", "ex"]);
  expect(slugDepuisTitre("Les pires dates !", pris)).toBe("les-pires-dates-2");
  expect(slugDepuisTitre("Œuvres d'été", pris)).toBe("oeuvres-d-ete");
  expect(slugDepuisTitre("2 Ex", pris)).toBe("ex-2");
  expect(slugDepuisTitre("!!!", pris)).toBe("theme");
  expect(slugDepuisTitre("a".repeat(60), pris)).toHaveLength(32);
});

test("une ligne de la base abîmée n'arrive pas dans la page", () => {
  const bonne = {
    slug: "ex",
    titre: "Ex",
    sous_titre: " ",
    invite: "?",
    dessin: "ex",
    mouvement: "soupir",
  };
  expect(depuisLigne(bonne)).toEqual({
    slug: "ex",
    titre: "Ex",
    invite: "?",
    dessin: "ex",
    mouvement: "soupir",
  });
  expect(depuisLigne({ ...bonne, slug: "Ex" })).toBeNull();
  expect(depuisLigne({ ...bonne, titre: "  " })).toBeNull();
  expect(depuisLigne({ ...bonne, dessin: "https://ailleurs.example/x.webp" })).toBeNull();
  expect(depuisLigne({ ...bonne, dessin: "/dessins/../coulisses.webp" })).toBeNull();
  expect(depuisLigne({ ...bonne, mouvement: "toString" })).toBeNull();
  expect(lireThemes({ themes: [bonne, bonne] })).toHaveLength(1);
  expect(lireThemes({ themes: [] })).toBeNull();
  expect(lireThemes(null)).toBeNull();
});

test("les textes des thèmes ne sont jamais pris pour du HTML", () => {
  expect(echapper(`<img src=x onerror="a">'&`)).toBe(
    "&lt;img src=x onerror=&quot;a&quot;&gt;&#39;&amp;",
  );
  const html = themesHtml(
    [
      {
        slug: "x",
        titre: "<script>",
        sousTitre: '"oups"',
        invite: 'a"b',
        dessin: "ex",
        mouvement: "danse",
      },
    ],
    (d) => d,
  );
  expect(html).not.toContain("<script>");
  expect(html).toContain('placeholder="a&quot;b"');
});

test("un sticker disparaît avec son thème", () => {
  const image = (d: string) => d;
  expect(stickersHtml(themes, image).match(/class="sticker"/g)).toHaveLength(4);
  expect(
    stickersHtml(
      themes.filter((t) => t.slug !== "mariages"),
      image,
    ),
  ).not.toContain('"mariages"');
});

test("les dessins et animations des thèmes de départ existent", () => {
  for (const { dessin, mouvement } of themes) {
    expect(DESSINS).toContain(dessin);
    expect(NOMS_MOUVEMENTS).toHaveProperty(mouvement);
  }
});
