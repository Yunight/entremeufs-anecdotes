import type { Page } from "@playwright/test";
import { EQUIPE, fauxSupabase, ligne, membre, retourDuLien } from "./faux-supabase.ts";
import { expect, test } from "./outils.ts";

const FICHIER = "e2e/fichiers/reponses.xlsx";

async function entrer(page: Page, email = EQUIPE) {
  await page.goto("/coulisses/");
  await page.getByLabel("Ton adresse e-mail").fill(email);
  await page.getByRole("button", { name: "Recevoir mon lien de connexion" }).click();
  await expect(page.locator("#lien-envoye-texte")).toBeVisible();
  await page.goto("about:blank");
  await page.goto(`/coulisses/${retourDuLien(email)}`);
  await expect(page.locator("#compte-nom")).not.toBeEmpty();
  await page.goto("/coulisses/#formulaire");
}

const choixColonne = (page: Page, lettre: string) =>
  page
    .locator(".colonne-import", { has: page.locator("b", { hasText: new RegExp(`^${lettre}$`) }) })
    .getByRole("combobox");

test("une admin importe un Excel : colonnes proposées, écartées montrées, rien en double", async ({
  page,
  context,
}) => {
  // Déjà dans la base : la réponse de colocation, écrite autrement.
  const supabase = await fauxSupabase(context, [
    ligne(1, { theme: "colocation", texte: "ma coloc mangeait TOUS mes yaourts en cachette" }),
  ]);
  await entrer(page);
  await page.locator("#fichier-import").setInputFiles(FICHIER);
  await expect(page.locator("#import-fichier")).toHaveText("reponses.xlsx");
  // Deux feuilles : on peut choisir, la première est prise.
  await expect(page.getByLabel("Feuille")).toBeVisible();

  // Le thème de chaque colonne est proposé d'après son titre ; l'horodatage est reconnu.
  await expect(choixColonne(page, "A")).toHaveValue("@horodatage");
  await expect(choixColonne(page, "B")).toHaveValue("ex");
  await expect(choixColonne(page, "C")).toHaveValue("voisins");
  await expect(choixColonne(page, "D")).toHaveValue("");
  await expect(choixColonne(page, "E")).toHaveValue("colocation");

  const bilan = page.locator("#bilan-import");
  await expect(bilan).toContainText("5 anecdotes à importer.");
  await expect(bilan).toContainText("2 déjà lues (cases noires ou grises)");
  await expect(bilan).toContainText("1 doublon dans le fichier");
  await expect(bilan).toContainText("1 trop courte (moins de 15 signes)");
  await page.getByText("Voir les réponses écartées").click();
  await expect(page.locator("#liste-ecartees")).toContainText("Ligne 3, C · trop courte");
  await expect(page.locator("#liste-ecartees")).toContainText("Oui");

  // Les options changent le compte tout de suite.
  await page.getByLabel("Écarter les réponses de moins de 15 signes").uncheck();
  await expect(bilan).toContainText("6 anecdotes à importer.");
  await page.getByLabel("Écarter les réponses de moins de 15 signes").check();
  await choixColonne(page, "C").selectOption("");
  await expect(bilan).toContainText("3 anecdotes à importer.");
  await choixColonne(page, "C").selectOption("voisins");

  // Rien ne déborde, même au téléphone.
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    await page.evaluate(() => document.documentElement.clientWidth),
  );

  await page.getByRole("button", { name: "Importer 5 anecdotes" }).click();
  await expect(page.locator("#etat-import")).toHaveText(
    "C'est fait : 4 anecdotes importées, 1 déjà dans la base, ignorée.",
  );
  const importees = supabase.lignes.slice(1);
  expect(importees.map((l) => l.theme)).toEqual(["ex", "voisins", "ex", "voisins"]);
  // La date du tableur, et un même envoi pour les réponses d'une même ligne.
  expect(importees[0]!.cree_le).toBe("2025-03-01T09:00:00.000Z");
  expect(importees[0]!.envoi).toBe(importees[1]!.envoi);
  expect(importees[2]!.envoi).not.toBe(importees[0]!.envoi);
  expect(importees[3]!.texte).toBe("Les voisins ont repeint MA porte en orange fluo & <rose>.");

  // Le même fichier une deuxième fois : les choix de colonnes sont repris, rien n'est ajouté.
  await choixColonne(page, "D").selectOption("ex");
  await page.reload();
  await page.locator("#fichier-import").setInputFiles(FICHIER);
  await expect(choixColonne(page, "E")).toHaveValue("colocation");
  await page.getByRole("button", { name: /^Importer \d+ anecdotes$/ }).click();
  await expect(page.locator("#etat-import")).toContainText(
    "0 anecdote importée, 5 déjà dans la base",
  );
  expect(supabase.lignes).toHaveLength(5);

  // Elles sont dans la liste des anecdotes.
  await page.getByRole("link", { name: "Anecdotes" }).click();
  await expect(page.locator(".carte", { hasText: "orange fluo & <rose>" })).toBeVisible();
});

test("un fichier qui n'est pas un Excel est refusé, sans rien envoyer", async ({
  page,
  context,
}) => {
  const supabase = await fauxSupabase(context);
  await entrer(page);
  await page.locator("#fichier-import").setInputFiles({
    name: "reponses.xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: Buffer.from("ceci n'est pas un classeur"),
  });
  await expect(page.locator("#erreur-import")).toHaveText(
    "Ce fichier n'est pas un classeur Excel (.xlsx).",
  );
  await expect(page.locator("#form-import")).toBeHidden();
  expect(supabase.lotsImportes).toEqual([]);
});

test("une éditrice n'a pas l'import", async ({ page, context }) => {
  const editrice = "editrice@exemple.fr";
  await fauxSupabase(context, [], [EQUIPE, membre(editrice, { role: "editeur" })]);
  await entrer(page, editrice);
  await expect(page.locator("#fichier-import")).toBeHidden();
});
