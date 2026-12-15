import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { themes } from "../src/themes.ts";
import { EQUIPE, fauxSupabase, ligne, membre, retourDuLien } from "./faux-supabase.ts";
import { expect, ouvrir, test } from "./outils.ts";

async function entrer(page: Page, email = EQUIPE, ancre = "") {
  await page.goto("/coulisses/");
  await page.getByLabel("Ton adresse e-mail").fill(email);
  await page.getByRole("button", { name: "Recevoir mon lien de connexion" }).click();
  await expect(page.locator("#lien-envoye-texte")).toBeVisible();
  await page.goto("about:blank");
  await page.goto(`/coulisses/${retourDuLien(email)}`);
  await expect(page.locator("#compte-nom")).not.toBeEmpty();
  if (ancre) await page.goto(`/coulisses/${ancre}`);
}

const ligneTheme = (page: Page, titre: string) =>
  page.locator("#liste-themes > li", { has: page.getByText(titre, { exact: true }) });

test("une admin règle les thèmes du formulaire : modifier, ajouter, ordonner, masquer, supprimer", async ({
  page,
  context,
  browserName,
}) => {
  const supabase = await fauxSupabase(context, [
    ligne(1, { theme: "dates", texte: "Il est venu avec sa mère" }),
  ]);
  await entrer(page);
  await page.getByRole("link", { name: "Formulaire" }).click();
  await expect(page.getByRole("heading", { name: "Le formulaire" })).toBeVisible();
  await expect(page.locator("#liste-themes > li")).toHaveCount(themes.length);

  // Modifier : le titre change partout, jusque dans les filtres des anecdotes.
  await page.getByRole("button", { name: "Modifier Les pires dates" }).click();
  await expect(page.getByRole("heading", { name: "Modifier « Les pires dates »" })).toBeFocused();
  await page.getByLabel("Titre", { exact: true }).fill("Les dates ratées");
  await page.getByLabel("Question dans le champ vide").fill("Raconte le pire moment");
  await page.getByLabel("Animation du dessin").selectOption({ label: "Danse" });
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.locator("#form-theme")).toBeHidden();
  await expect(ligneTheme(page, "Les dates ratées")).toBeVisible();
  expect(supabase.themes.find((t) => t.slug === "dates")).toMatchObject({
    titre: "Les dates ratées",
    invite: "Raconte le pire moment",
    mouvement: "danse",
  });

  // Ajouter, avec un dessin téléversé (réduit et converti dans le navigateur).
  await page.getByRole("button", { name: "Ajouter un thème" }).click();
  await page.getByLabel("Titre", { exact: true }).fill("Mes collègues relous");
  await page.getByLabel("Sous-titre").fill("Au bureau, en télétravail…");
  await page.locator("#televerser").setInputFiles({
    name: "dessin.webp",
    mimeType: "image/webp",
    buffer: await readFile("src/dessins/coeur.webp"),
  });
  await expect(page.locator("#etat-theme")).toHaveText(
    "Dessin ajouté. N'oublie pas d'enregistrer.",
  );
  const choisi = page.locator("#choix-dessins input:checked");
  await expect(choisi).toHaveValue(/^\/dessins\/mes-collegues-relous-[0-9a-f]{8}\.(webp|png)$/);
  const dessin = await choisi.inputValue();
  const envoye = supabase.dessins.get(dessin.slice("/dessins/".length));
  expect(envoye).toBeDefined();
  // WebKit cache à Playwright le fichier envoyé (voir `fichierEnvoye`) : le contenu se vérifie
  // sur les autres navigateurs.
  if (browserName !== "webkit") expect(envoye!.contenu.length).toBeGreaterThan(100);
  await page.getByRole("button", { name: "Enregistrer" }).click();
  const nouveau = ligneTheme(page, "Mes collègues relous");
  await expect(nouveau).toBeVisible();
  await expect(page.locator("#liste-themes > li").last()).toContainText("Mes collègues relous");
  // Le dessin s'affiche, servi par notre site, et jamais plus grand que 600 px.
  await expect
    .poll(() => nouveau.locator("img").evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);
  expect(
    await nouveau.locator("img").evaluate((img: HTMLImageElement) => img.naturalWidth),
  ).toBeLessThanOrEqual(600);
  expect(supabase.themes.at(-1)).toMatchObject({
    slug: "mes-collegues-relous",
    sous_titre: "Au bureau, en télétravail…",
    dessin,
    ordre: themes.length + 1,
    actif: true,
  });

  // Monter d'un cran : le focus reste sur le bouton.
  await page.getByRole("button", { name: "Monter Mes collègues relous" }).click();
  await expect(page.locator("#liste-themes > li").nth(themes.length - 1)).toContainText(
    "Mes collègues relous",
  );
  await expect(page.getByRole("button", { name: "Monter Mes collègues relous" })).toBeFocused();
  expect(supabase.themes.find((t) => t.slug === themes.at(-1)?.slug)?.ordre).toBe(
    themes.length + 1,
  );

  // Masquer : il reste dans les coulisses, en pointillés.
  await page
    .getByRole("checkbox", { name: "Ma pire anecdote de voyage : visible sur le formulaire" })
    .uncheck();
  await expect(ligneTheme(page, "Ma pire anecdote de voyage")).toContainText(
    "Masqué du formulaire",
  );
  expect(supabase.themes.find((t) => t.slug === "voyage")?.actif).toBe(false);

  // Un thème qui a des anecdotes ne se supprime pas.
  await page.getByRole("button", { name: "Modifier Les dates ratées" }).click();
  await page.getByRole("button", { name: "Supprimer le thème" }).click();
  await page.locator("#confirmer-ok").click();
  await expect(page.locator("#etat-theme")).toContainText("Décoche « Visible » pour le masquer");
  await page.getByRole("button", { name: "Annuler" }).click();

  // Un thème sans anecdote, si.
  await page.getByRole("button", { name: "Modifier Mes collègues relous" }).click();
  await page.getByRole("button", { name: "Supprimer le thème" }).click();
  await page.locator("#confirmer-ok").click();
  await expect(page.locator("#liste-themes > li")).toHaveCount(themes.length);
  expect(supabase.themes.some((t) => t.slug === "mes-collegues-relous")).toBe(false);

  // Les filtres des anecdotes suivent.
  await page.getByRole("link", { name: "Anecdotes" }).click();
  await expect(page.locator(".puce", { hasText: "Les dates ratées" })).toBeVisible();
  await expect(page.locator(".carte-theme")).toHaveText("Les dates ratées");
  await expect(page.locator(".puce[data-masque]")).toHaveText(/Ma pire anecdote de voyage/);
});

test("un titre vide n'est pas enregistré", async ({ page, context }) => {
  const supabase = await fauxSupabase(context);
  await entrer(page, EQUIPE, "#formulaire");
  await page.getByRole("button", { name: "Ajouter un thème" }).click();
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.locator("#etat-theme")).toHaveText("Il faut un titre.");
  await expect(page.getByLabel("Titre", { exact: true })).toBeFocused();
  expect(supabase.themes).toHaveLength(themes.length);
});

test("une éditrice ne voit pas le réglage du formulaire", async ({ page, context }) => {
  const editrice = "editrice@exemple.fr";
  await fauxSupabase(context, [], [EQUIPE, membre(editrice, { role: "editeur" })]);
  await entrer(page, editrice, "#formulaire");
  await expect(page.getByRole("link", { name: "Formulaire" })).toBeHidden();
  await expect(page.locator("#page-formulaire")).toBeHidden();
  await expect(page.locator("#tableau")).toBeVisible();
});

test("la page publique prend les thèmes à jour, sans rien interpréter comme du HTML", async ({
  page,
  envois,
}) => {
  const aJour = [
    {
      ...themes.find((t) => t.slug === "dates")!,
      titre: "Les dates <b>ratées</b>",
      invite: 'Raconte "tout"',
    },
    {
      slug: "collegues",
      titre: "Mes collègues relous",
      sousTitre: "<img src=x onerror=alert(1)>",
      invite: "",
      dessin: "/dessins/collegues-1a2b3c4d.webp",
      mouvement: "danse",
    },
    themes[0],
  ];
  await page.route("**/api/themes", (route) => route.fulfill({ json: { themes: aJour } }));
  const dessinDemande = page.waitForRequest("**/dessins/collegues-1a2b3c4d.webp");
  await page.route("**/dessins/collegues-1a2b3c4d.webp", async (route) =>
    route.fulfill({ body: await readFile("src/dessins/voyage.webp"), contentType: "image/webp" }),
  );
  await page.goto("./");
  await expect(page.locator("#themes details")).toHaveCount(3);
  await expect(page.locator("#themes summary").first()).toContainText("Les dates <b>ratées</b>");
  await expect(page.locator("#themes img[src='x']")).toHaveCount(0);
  await dessinDemande;
  // Les stickers des thèmes absents disparaissent.
  await expect(page.locator(".sticker")).toHaveCount(0);

  const collegues = await ouvrir(page, 1);
  await expect(collegues.details.locator(".theme-sous-titre")).toHaveText(
    "<img src=x onerror=alert(1)>",
  );
  await collegues.champ.fill("Elle vole mes yaourts");
  await expect((await ouvrir(page, 0)).champ).toHaveAttribute("placeholder", 'Raconte "tout"');
  await page.locator("#envoyer").click();
  await expect(page.locator("#merci")).toBeVisible();
  expect([...envois[0].keys()]).toEqual(["collegues"]);
});

test("sans réponse de /api/themes, la page garde les thèmes écrits à la construction", async ({
  page,
}) => {
  await page.route("**/api/themes", (route) => route.abort());
  await page.goto("./");
  await expect(page.locator("#themes details")).toHaveCount(themes.length);
  await expect(page.locator(".sticker")).toHaveCount(4);
});
