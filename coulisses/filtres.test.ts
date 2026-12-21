import { expect, test } from "vite-plus/test";
import {
  appliquerFiltres,
  AUCUN_FILTRE,
  ecrireFiltres,
  type Filtres,
  filtresActifs,
  lireFiltres,
  type Requete,
} from "./filtres.ts";

const COMPLET: Filtres = {
  texte: "mon ex",
  themes: ["ex", "dates"],
  statut: "retenue",
  favori: true,
  libres: true,
  du: "2026-12-01",
  au: "2026-12-31",
  envoi: "0592d8d5-e20d-454f-8911-0d08de874d99",
  personne: "8a1d2c3b-4e5f-4a6b-9c7d-0e1f2a3b4c5d",
  tri: "ancien",
};

test("les filtres font l'aller-retour par l'adresse", () => {
  expect(lireFiltres(ecrireFiltres(COMPLET))).toEqual(COMPLET);
  expect(ecrireFiltres(AUCUN_FILTRE)).toBe("");
  expect(lireFiltres("")).toEqual(AUCUN_FILTRE);
});

test("une adresse bricolée est ignorée plutôt que d'envoyer n'importe quoi à la base", () => {
  expect(
    lireFiltres(
      "?themes=ex,DROP;,dates&statut=supprimee&du=hier&au=2026-13&envoi=1;drop&personne=moi&tri=x",
    ),
  ).toEqual({ ...AUCUN_FILTRE, themes: ["ex", "dates"] });
});

test("filtresActifs ignore le tri seul", () => {
  expect(filtresActifs({ ...AUCUN_FILTRE, tri: "ancien" })).toBe(false);
  expect(filtresActifs({ ...AUCUN_FILTRE, favori: true })).toBe(true);
});

class Espion implements Requete<Espion> {
  appels: unknown[][] = [];
  private noter(...appel: unknown[]): Espion {
    this.appels.push(appel);
    return this;
  }
  in = (c: string, v: string[]) => this.noter("in", c, v);
  eq = (c: string, v: string | boolean) => this.noter("eq", c, v);
  is = (c: string, v: null) => this.noter("is", c, v);
  gte = (c: string, v: string) => this.noter("gte", c, v);
  lt = (c: string, v: string) => this.noter("lt", c, v);
  textSearch = (c: string, r: string, o: object) => this.noter("textSearch", c, r, o);
  order = (c: string, o: object) => this.noter("order", c, o);
}

test("sans filtre : tout, du plus récent au plus ancien", () => {
  expect(appliquerFiltres(new Espion(), AUCUN_FILTRE).appels).toEqual([
    ["order", "cree_le", { ascending: false }],
    ["order", "id", { ascending: false }],
  ]);
});

test("chaque filtre devient une condition, le jour de fin est compris", () => {
  process.env.TZ = "Europe/Paris";
  const { appels } = appliquerFiltres(new Espion(), COMPLET);
  expect(appels).toEqual([
    ["in", "theme", ["ex", "dates"]],
    ["eq", "statut", "retenue"],
    ["eq", "favori", true],
    ["is", "lundi", null],
    ["eq", "envoi", COMPLET.envoi],
    ["eq", "auteur", COMPLET.personne],
    ["gte", "cree_le", new Date(2026, 11, 1).toISOString()],
    ["lt", "cree_le", new Date(2027, 0, 1).toISOString()],
    ["textSearch", "recherche", "mon ex", { config: "francais", type: "websearch" }],
    ["order", "cree_le", { ascending: true }],
    ["order", "id", { ascending: true }],
  ]);
});

test("« pas encore prévues » : sans lundi, et seulement nouvelles ou retenues sans autre statut", () => {
  const { appels } = appliquerFiltres(new Espion(), { ...AUCUN_FILTRE, libres: true });
  expect(appels.slice(0, 2)).toEqual([
    ["is", "lundi", null],
    ["in", "statut", ["nouvelle", "retenue"]],
  ]);
  expect(ecrireFiltres({ ...AUCUN_FILTRE, libres: true })).toBe("?libres=1");
});
