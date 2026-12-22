import { expect, test } from "vite-plus/test";
import {
  aujourdhui,
  CIBLE_PAR_DEFAUT,
  datesDuLundi,
  dansCombien,
  dureeLisible,
  etatJauge,
  fetesDesMeres,
  lundiConseille,
  lundiDe,
  lundisDeReserve,
  lundisPasses,
  nomDuJour,
  nomCourt,
  prochainsLundis,
} from "./calendrier.ts";

test("aujourd'hui se lit à l'heure de Paris, même tard le soir en hiver comme en été", () => {
  // 23 h 30 à Paris le dimanche 20 décembre : encore dimanche, pas lundi.
  expect(aujourdhui(new Date("2026-12-20T22:30:00Z"))).toBe("2026-12-20");
  // 0 h 30 à Paris le lundi 21 décembre (23 h 30 la veille en UTC) : déjà lundi.
  expect(aujourdhui(new Date("2026-12-20T23:30:00Z"))).toBe("2026-12-21");
  // En été, Paris a deux heures d'avance.
  expect(aujourdhui(new Date("2027-06-27T22:30:00Z"))).toBe("2027-06-28");
});

test("le lundi d'une semaine, quel que soit le jour", () => {
  expect(lundiDe("2026-12-21")).toBe("2026-12-21");
  expect(lundiDe("2026-12-27")).toBe("2026-12-21");
  expect(lundiDe("2027-01-01")).toBe("2026-12-28");
  // Le changement d'heure ne décale rien.
  expect(lundiDe("2027-03-28")).toBe("2027-03-22");
});

test("les prochains lundis : à partir du lundi suivant, même un lundi", () => {
  expect(prochainsLundis("2026-12-21", 3)).toEqual(["2026-12-28", "2027-01-04", "2027-01-11"]);
  expect(prochainsLundis("2026-12-23", 2)).toEqual(["2026-12-28", "2027-01-04"]);
});

test("les lundis passés : celui de la semaine, puis en remontant", () => {
  expect(lundisPasses("2026-12-21", 3)).toEqual(["2026-12-21", "2026-12-14", "2026-12-07"]);
  expect(lundisPasses("2026-12-24", 1)).toEqual(["2026-12-21"]);
});

test("le nom d'un lundi, avec « 1er » et l'année seulement si elle change", () => {
  expect(nomDuJour("2026-12-28", "2026-12-21")).toBe("lundi 28 décembre");
  expect(nomDuJour("2027-02-01", "2026-12-21")).toBe("lundi 1er février 2027");
  expect(nomDuJour("2027-02-01", "2027-01-05")).toBe("lundi 1er février");
  expect(nomCourt("2027-01-04")).toBe("lun. 4 janv.");
});

test("dans combien de temps", () => {
  expect(dansCombien("2026-12-28", "2026-12-21")).toBe("dans 7 jours");
  expect(dansCombien("2026-12-28", "2026-12-27")).toBe("demain");
  expect(dansCombien("2026-12-28", "2026-12-28")).toBe("aujourd'hui");
  expect(dansCombien("2027-01-11", "2026-12-21")).toBe("dans 3 semaines");
});

test("la durée à voix haute d'une liste de mots, lisible", () => {
  expect(dureeLisible(0)).toBe("0 min");
  expect(dureeLisible(60)).toBe("< 1 min");
  expect(dureeLisible(150)).toBe("1 min");
  expect(dureeLisible(4_650)).toBe("31 min");
  expect(dureeLisible(13_500)).toBe("1 h 30");
});

test("la jauge : vide, en cours, pleine à 5 minutes près, trop longue", () => {
  // Cible de 45 minutes, à 150 mots par minute : pleine de 40 à 50 minutes à l'écran.
  expect(etatJauge(0, CIBLE_PAR_DEFAUT)).toBe("vide");
  expect(etatJauge(3_000, 45)).toBe("partiel"); // 20 min
  expect(etatJauge(5_900, 45)).toBe("partiel"); // 39 min
  expect(etatJauge(5_960, 45)).toBe("plein"); // 39,7 min, affichées « 40 min »
  expect(etatJauge(6_750, 45)).toBe("plein"); // 45 min
  expect(etatJauge(7_570, 45)).toBe("plein"); // 50,5 min, affichées « 50 min »
  expect(etatJauge(7_650, 45)).toBe("trop"); // 51 min
});

test("le lundi conseillé : le premier à venir qui n'est ni plein ni en pause", () => {
  const lundis = [
    { lundi: "2026-12-28", mots: 6_750, duree_cible: 45, pause: false },
    { lundi: "2027-01-04", mots: 0, duree_cible: 45, pause: true },
    { lundi: "2027-01-11", mots: 3_000, duree_cible: 45, pause: false },
  ];
  expect(lundiConseille(lundis)).toBe("2027-01-11");
  expect(lundiConseille(lundis.slice(0, 2))).toBeUndefined();
});

test("la réserve : de quoi remplir combien de lundis, chacun au moins jusqu'à pleine jauge", () => {
  expect(lundisDeReserve(0, 45)).toBe(0);
  expect(lundisDeReserve(5_900, 45)).toBe(0); // 39 min
  expect(lundisDeReserve(6_000, 45)).toBe(1); // 40 min : un lundi plein
  expect(lundisDeReserve(18_000, 45)).toBe(3); // 2 h
});

test("la fête des mères : dernier dimanche de mai, sauf s'il tombe à la Pentecôte", () => {
  expect(fetesDesMeres(2027)).toBe("2027-05-30");
  // 2023 : Pentecôte le 28 mai, la fête passe au 4 juin.
  expect(fetesDesMeres(2023)).toBe("2023-06-04");
  expect(fetesDesMeres(2026)).toBe("2026-05-31");
});

test("les dates qui comptent tombent sur le lundi de leur semaine", () => {
  // Saint-Valentin 2027 : un dimanche, donc la semaine du lundi 8 février.
  expect(datesDuLundi("2027-02-08").map((d) => d.nom)).toEqual(["Saint-Valentin"]);
  expect(datesDuLundi("2027-02-01").map((d) => d.nom)).toEqual(["Sortie de la BD"]);
  // Le Nouvel An 2027 (un vendredi) : semaine du lundi 28 décembre 2026.
  expect(datesDuLundi("2026-12-28").map((d) => d.nom)).toEqual(["Nouvel An"]);
  expect(datesDuLundi("2026-12-21").map((d) => d.nom)).toEqual(["Noël"]);
  expect(datesDuLundi("2027-01-11")).toEqual([]);
  // Chacune propose des thèmes qui vont avec.
  expect(datesDuLundi("2027-02-08")[0].themes).toContain("dates");
});
