import type { Page } from "@playwright/test";
import {
  aujourdhui,
  datesDuLundi,
  lundiDe,
  nomCourt,
  nomDuJour,
  prochainsLundis,
} from "../coulisses/calendrier.ts";
import { EQUIPE, fauxSupabase, type Ligne, ligne, retourDuLien } from "./faux-supabase.ts";
import { attendreRienQuiDeborde, expect, test } from "./outils.ts";

// Les tests suivent le vrai calendrier : le lundi de la semaine, puis les deux suivants.
const CETTE_SEMAINE = lundiDe(aujourdhui());
const [PROCHAIN, SUIVANT] = prochainsLundis(aujourdhui(), 2);

/** Entre par le lien de l'e-mail (la connexion est testée dans `coulisses.e2e.ts`). */
async function entrer(page: Page) {
  await page.goto(`/coulisses/${retourDuLien(EQUIPE)}`);
  await expect(page.locator("#compte-nom")).toHaveText("animatrice");
}

async function allerAuxLundis(page: Page) {
  await page.getByRole("link", { name: "Lundis" }).click();
  await expect(page.getByRole("heading", { name: "Les lundis" })).toBeVisible();
}

const carte = (page: Page, texte: string) => page.locator(".carte", { hasText: texte });
const lundi = (page: Page, jour: string) => page.locator(`.lundi[data-lundi="${jour}"]`);
const prevue = (page: Page, jour: string, texte: string) =>
  lundi(page, jour).locator(".prevue", { hasText: texte });
const trouverLigne = (lignes: Ligne[], texte: string) => lignes.find((l) => l.texte === texte);

test("la page met le prochain lundi en premier, l'épisode en ligne après", async ({
  page,
  context,
}) => {
  await fauxSupabase(context, [
    ligne(1, { theme: "dates", texte: "En ligne", statut: "lue", lundi: CETTE_SEMAINE, rang: 1 }),
    ligne(2, { theme: "ex", texte: "À lire lundi", statut: "retenue", lundi: PROCHAIN, rang: 1 }),
    ligne(3, { theme: "voisins", texte: "En réserve", statut: "retenue" }),
  ]);
  await entrer(page);
  await allerAuxLundis(page);
  const premier = page.locator("#lundis-a-venir .lundi").first();
  await expect(premier).toHaveAttribute("data-lundi", PROCHAIN);
  await expect(premier).toHaveAttribute("data-prochain", "");
  await expect(premier).toContainText("Prochain épisode");
  await expect(page.locator("#lundis-a-venir .lundi[data-prochain]")).toHaveCount(1);
  // La réserve tient en une ligne, sans titre ; l'épisode en ligne vient après ceux à venir.
  await expect(page.getByRole("heading", { name: "La réserve" })).toHaveCount(0);
  const ordre = await page.evaluate(() => {
    const avant = (a: string, b: string) =>
      Boolean(
        document.querySelector(a)!.compareDocumentPosition(document.querySelector(b)!) &
        Node.DOCUMENT_POSITION_FOLLOWING,
      );
    return [avant("#reserve-texte", "#lundis-a-venir"), avant("#lundis-a-venir", "#lundi-semaine")];
  });
  expect(ordre).toEqual([true, true]);
});

test("prévoir une anecdote depuis sa carte : elle est retenue et rangée sur son lundi", async ({
  page,
  context,
}) => {
  const supabase = await fauxSupabase(context, [
    ligne(1, { theme: "dates", texte: "Il est venu avec sa mère" }),
    ligne(2, { theme: "ex", texte: "Il est parti avec mon chat", statut: "retenue" }),
  ]);
  await entrer(page);
  const mere = carte(page, "sa mère");
  const choix = mere.getByLabel("Prévue pour le lundi");
  await expect(choix).toHaveValue("");
  // Le premier lundi qui a de la place est conseillé.
  await expect(choix.locator(`option[value="${PROCHAIN}"]`)).toContainText("le prochain à remplir");

  await choix.selectOption(PROCHAIN);
  await expect(mere.locator(".carte-prevue")).toHaveText(`Prévue ${nomCourt(PROCHAIN)}`);
  // Prévue, donc retenue : la base le fait d'elle-même.
  await expect(mere.getByRole("button", { name: "Retenue" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(trouverLigne(supabase.lignes, "Il est venu avec sa mère")).toMatchObject({
    lundi: PROCHAIN,
    rang: 1,
    statut: "retenue",
  });

  // La deuxième se range après la première, une fois le calendrier relu.
  const chat = carte(page, "mon chat").getByLabel("Prévue pour le lundi");
  await expect(chat.locator(`option[value="${PROCHAIN}"]`)).toContainText("< 1 min sur 45");
  await chat.selectOption(PROCHAIN);
  await expect
    .poll(() => trouverLigne(supabase.lignes, "Il est parti avec mon chat")?.rang)
    .toBe(2);

  // Sur la page des lundis : les deux, dans l'ordre, et le temps de lecture.
  await allerAuxLundis(page);
  const bloc = lundi(page, PROCHAIN);
  await expect(bloc.locator(".prevue-theme")).toHaveText([
    "Les pires dates",
    "Les exs de la muerte",
  ]);
  await expect(bloc.locator(".lundi-total")).toHaveText("< 1 min sur 45 min");
  await expect(bloc.getByRole("progressbar")).toBeVisible();
  // Le texte entier se lit en grand.
  await bloc.getByRole("link", { name: "Les pires dates" }).click();
  await expect(page.locator("#focus .focus-texte")).toHaveText("Il est venu avec sa mère");
  await page.keyboard.press("Escape");
  await expect(page.locator("#focus")).toBeHidden();

  // « Pas encore prévues » : il n'en reste aucune.
  await page.getByRole("link", { name: "Anecdotes" }).click();
  await page.getByRole("checkbox", { name: "Pas encore prévues" }).check();
  await expect(page.locator("#compte-resultats")).toHaveText("Aucune anecdote");
  expect(new URL(page.url()).searchParams.get("libres")).toBe("1");
});

test("sur un lundi : changer l'ordre, déplacer sur un autre lundi, retirer", async ({
  page,
  context,
}) => {
  const supabase = await fauxSupabase(context, [
    ligne(1, { theme: "ex", texte: "Première", statut: "retenue", lundi: PROCHAIN, rang: 1 }),
    ligne(2, { theme: "dates", texte: "Deuxième", statut: "retenue", lundi: PROCHAIN, rang: 2 }),
    ligne(3, { theme: "voisins", texte: "Troisième", statut: "retenue", lundi: PROCHAIN, rang: 3 }),
  ]);
  await entrer(page);
  await allerAuxLundis(page);
  const textes = lundi(page, PROCHAIN).locator(".prevue-extrait");
  await expect(textes).toHaveText(["Première", "Deuxième", "Troisième"]);
  // Les actions de chaque anecdote sont rangées derrière « … ».
  await expect(lundi(page, PROCHAIN).getByRole("button", { name: "Retirer du lundi" })).toHaveCount(
    0,
  );
  const menu = (texte: string) => prevue(page, PROCHAIN, texte).locator(".prevue-menu");

  // La première ne monte pas ; au clavier, le focus revient sur le « … » de celle qui descend.
  await menu("Première").locator("summary").click();
  await expect(menu("Première").getByRole("button", { name: "Monter d'une place" })).toHaveCount(0);
  await menu("Première").getByRole("button", { name: "Descendre d'une place" }).focus();
  await page.keyboard.press("Enter");
  await expect(textes).toHaveText(["Deuxième", "Première", "Troisième"]);
  await expect(menu("Première").locator("summary")).toBeFocused();
  await expect(menu("Première")).not.toHaveAttribute("open");
  expect(supabase.lignes.map((l) => [l.texte, l.rang])).toEqual([
    ["Première", 2],
    ["Deuxième", 1],
    ["Troisième", 3],
  ]);

  // La dernière ne descend pas ; elle part sur un autre lundi.
  await menu("Troisième").locator("summary").click();
  await expect(
    menu("Troisième").getByRole("button", { name: "Descendre d'une place" }),
  ).toHaveCount(0);
  await menu("Troisième")
    .getByRole("button", { name: `Déplacer vers ${nomCourt(SUIVANT)}` })
    .click();
  await expect(textes).toHaveText(["Deuxième", "Première"]);
  await expect(lundi(page, SUIVANT).locator(".prevue-extrait")).toHaveText(["Troisième"]);

  // Retirée : elle retourne dans la réserve, toujours retenue.
  await menu("Deuxième").locator("summary").click();
  await menu("Deuxième").getByRole("button", { name: "Retirer du lundi" }).click();
  await expect(textes).toHaveText(["Première"]);
  await expect(page.locator("#reserve-texte")).toContainText("1 retenue pas encore prévue");
  expect(trouverLigne(supabase.lignes, "Deuxième")).toMatchObject({
    lundi: null,
    rang: null,
    statut: "retenue",
  });
});

test("le menu « … » se ferme d'un clic ailleurs ou avec Échap ; un lundi en pause n'est pas proposé", async ({
  page,
  context,
}) => {
  const supabase = await fauxSupabase(context, [
    ligne(1, { theme: "ex", texte: "Seule", statut: "retenue", lundi: PROCHAIN, rang: 1 }),
  ]);
  supabase.lundis.push({
    lundi: SUIVANT,
    titre: null,
    duree_cible: 45,
    pause: true,
    modifie_le: new Date().toISOString(),
  });
  await entrer(page);
  await allerAuxLundis(page);
  const menu = prevue(page, PROCHAIN, "Seule").locator(".prevue-menu");
  const plus = menu.locator("summary");
  await expect(plus).toHaveAccessibleName("Plus d'actions");

  await plus.click();
  await expect(menu).toHaveAttribute("open");
  await expect(
    menu.getByRole("button", { name: `Déplacer vers ${nomCourt(SUIVANT)} · pas d'anecdotes` }),
  ).toBeDisabled();
  await page.getByRole("heading", { name: "Les lundis" }).click();
  await expect(menu).not.toHaveAttribute("open");

  await plus.click();
  await expect(menu).toHaveAttribute("open");
  await page.keyboard.press("Escape");
  await expect(menu).not.toHaveAttribute("open");
  await expect(plus).toBeFocused();
});

test("ajouter depuis la réserve sans quitter le lundi", async ({ page, context }) => {
  const supabase = await fauxSupabase(context, [
    ligne(1, { theme: "ex", texte: "Ancienne", statut: "retenue", mots: 1500, il_y_a: 100 }),
    ligne(2, {
      theme: "dates",
      texte: "Favorite récente",
      statut: "retenue",
      favori: true,
      mots: 3000,
      il_y_a: 1,
    }),
    ligne(3, {
      theme: "voisins",
      texte: "Déjà prévue",
      statut: "retenue",
      lundi: SUIVANT,
      rang: 1,
    }),
    ligne(4, { theme: "mariages", texte: "Pas retenue" }),
  ]);
  await entrer(page);
  await allerAuxLundis(page);
  const ajouter = lundi(page, PROCHAIN).getByRole("button", { name: "Ajouter depuis la réserve" });
  await ajouter.click();
  const fenetre = page.locator("#ajout-reserve");
  await expect(fenetre).toBeVisible();
  await expect(fenetre.locator("#ajout-titre")).toHaveText(`Ajouter au ${nomDuJour(PROCHAIN)}`);
  await expect(fenetre.locator("#ajout-total")).toHaveText("0 min sur 45 min");
  // Les favorites d'abord, puis les plus anciennes ; ni les prévues, ni les autres statuts.
  await expect(fenetre.locator(".ajout-extrait")).toHaveText(["Favorite récente", "Ancienne"]);

  await fenetre.getByRole("button", { name: "Ajouter « Les pires dates » à ce lundi" }).click();
  await expect(fenetre.locator(".ajout-extrait")).toHaveText(["Ancienne"]);
  await expect(fenetre.locator("#ajout-total")).toHaveText("20 min sur 45 min");
  await fenetre
    .getByRole("button", { name: "Ajouter « Les exs de la muerte » à ce lundi" })
    .click();
  await expect(fenetre.locator("#ajout-vide")).toBeVisible();
  await expect(fenetre.locator("#ajout-total")).toHaveText("30 min sur 45 min");

  await fenetre.getByRole("button", { name: "Fermer" }).click();
  await expect(fenetre).toBeHidden();
  await expect(page.getByRole("heading", { name: "Les lundis" })).toBeVisible();
  await expect(lundi(page, PROCHAIN).locator(".prevue-extrait")).toHaveText([
    "Favorite récente",
    "Ancienne",
  ]);
  expect(trouverLigne(supabase.lignes, "Favorite récente")).toMatchObject({
    lundi: PROCHAIN,
    rang: 1,
  });
  expect(trouverLigne(supabase.lignes, "Ancienne")).toMatchObject({ lundi: PROCHAIN, rang: 2 });
  await expect(ajouter).toBeFocused();
});

test("un double clic sur « Ajouter » n'ajoute qu'une fois", async ({ page, context }) => {
  const supabase = await fauxSupabase(context, [
    ligne(1, { theme: "ex", texte: "Une seule", statut: "retenue" }),
    ligne(2, { theme: "dates", texte: "Une autre", statut: "retenue", il_y_a: 50 }),
  ]);
  const changements: string[] = [];
  page.on("request", (requete) => {
    if (requete.method() === "PATCH" && requete.url().includes("/rest/v1/anecdotes")) {
      changements.push(requete.url());
    }
  });
  await entrer(page);
  await allerAuxLundis(page);
  await lundi(page, PROCHAIN).getByRole("button", { name: "Ajouter depuis la réserve" }).click();
  const fenetre = page.locator("#ajout-reserve");
  await fenetre
    .getByRole("button", { name: "Ajouter « Les exs de la muerte » à ce lundi" })
    .dblclick();
  await expect(fenetre.locator(".ajout-extrait")).toHaveText(["Une autre"]);
  expect(changements).toHaveLength(1);
  expect(trouverLigne(supabase.lignes, "Une seule")).toMatchObject({ lundi: PROCHAIN, rang: 1 });
});

test("réserve vide : la fenêtre mène aux nouvelles à trier", async ({ page, context }) => {
  await fauxSupabase(context, [
    ligne(1, { theme: "ex", texte: "Toute nouvelle" }),
    ligne(2, { theme: "dates", texte: "Écartée", statut: "ecartee" }),
  ]);
  await entrer(page);
  await allerAuxLundis(page);
  await lundi(page, PROCHAIN).getByRole("button", { name: "Ajouter depuis la réserve" }).click();
  const fenetre = page.locator("#ajout-reserve");
  await expect(fenetre.locator("#ajout-vide")).toContainText("Aucune anecdote retenue en attente.");
  await fenetre.getByRole("button", { name: "Trier les nouvelles" }).click();
  await expect(fenetre).toBeHidden();
  await expect(page.locator("#tableau")).toBeVisible();
  await expect(page.getByLabel("Filtrer par statut")).toHaveValue("nouvelle");
  await expect(page.locator(".carte")).toHaveCount(1);
  await expect(page.locator(".carte")).toContainText("Toute nouvelle");
});

/** Une anecdote retirée a laissé un trou : places 1 et 3 sur le prochain lundi. */
function avecUnTrou(arrivee: Partial<Ligne>): Ligne[] {
  return [
    ligne(1, { theme: "ex", texte: "Première", statut: "retenue", lundi: PROCHAIN, rang: 1 }),
    ligne(2, { theme: "dates", texte: "Dernière", statut: "retenue", lundi: PROCHAIN, rang: 3 }),
    // Plus ancienne que les deux : à place égale, elle passerait devant.
    ligne(3, { theme: "voisins", texte: "Arrivée", statut: "retenue", il_y_a: 100, ...arrivee }),
  ];
}

test("« Ajouter » range à la fin, même après un trou dans les places", async ({
  page,
  context,
}) => {
  const supabase = await fauxSupabase(context, avecUnTrou({}));
  await entrer(page);
  await allerAuxLundis(page);
  await lundi(page, PROCHAIN).getByRole("button", { name: "Ajouter depuis la réserve" }).click();
  const fenetre = page.locator("#ajout-reserve");
  await fenetre.getByRole("button", { name: /^Ajouter « / }).click();
  await expect(fenetre.locator("#ajout-vide")).toBeVisible();
  await fenetre.getByRole("button", { name: "Fermer" }).click();
  await expect(lundi(page, PROCHAIN).locator(".prevue-extrait")).toHaveText([
    "Première",
    "Dernière",
    "Arrivée",
  ]);
  expect(trouverLigne(supabase.lignes, "Arrivée")?.rang).toBe(4);
});

test("« Déplacer vers » range à la fin, même après un trou dans les places", async ({
  page,
  context,
}) => {
  await fauxSupabase(context, avecUnTrou({ lundi: SUIVANT, rang: 1 }));
  await entrer(page);
  await allerAuxLundis(page);
  const menu = prevue(page, SUIVANT, "Arrivée").locator(".prevue-menu");
  await menu.locator("summary").click();
  await menu.getByRole("button", { name: `Déplacer vers ${nomCourt(PROCHAIN)}` }).click();
  await expect(lundi(page, PROCHAIN).locator(".prevue-extrait")).toHaveText([
    "Première",
    "Dernière",
    "Arrivée",
  ]);
});

test("prévue depuis sa carte, elle se range à la fin, même après un trou", async ({
  page,
  context,
}) => {
  const supabase = await fauxSupabase(context, avecUnTrou({}));
  await entrer(page);
  await carte(page, "Arrivée").getByLabel("Prévue pour le lundi").selectOption(PROCHAIN);
  await expect.poll(() => trouverLigne(supabase.lignes, "Arrivée")?.rang).toBe(4);
});

test("un lundi en pause n'est pas le prochain épisode", async ({ page, context }) => {
  const supabase = await fauxSupabase(context, [
    ligne(1, { theme: "ex", texte: "Après la pause", statut: "retenue", lundi: SUIVANT, rang: 1 }),
  ]);
  supabase.lundis.push({
    lundi: PROCHAIN,
    titre: null,
    duree_cible: 45,
    pause: true,
    modifie_le: new Date().toISOString(),
  });
  await entrer(page);
  await allerAuxLundis(page);
  await expect(page.locator("#lundis-a-venir .lundi[data-prochain]")).toHaveAttribute(
    "data-lundi",
    SUIVANT,
  );
  await expect(lundi(page, PROCHAIN)).not.toContainText("Prochain épisode");
  await expect(lundi(page, SUIVANT)).toContainText("Prochain épisode");
});

test("le « … » reste sur la ligne du thème, même sur un téléphone", async ({ page, context }) => {
  await fauxSupabase(context, [
    ligne(1, {
      theme: "voisins",
      texte: "Mon voisin arrose ses plantes en pleine nuit, en chantant. ".repeat(4),
      statut: "retenue",
      lundi: PROCHAIN,
      rang: 1,
    }),
  ]);
  await entrer(page);
  await allerAuxLundis(page);
  const item = lundi(page, PROCHAIN).locator(".prevue").first();
  const plus = await item.locator(".prevue-menu summary").boundingBox();
  const extrait = await item.locator(".prevue-extrait").boundingBox();
  expect(plus && extrait && plus.y < extrait.y).toBe(true);
});

test("le lundi de la sortie : lue à l'antenne, puis remise en réserve si coupée au montage", async ({
  page,
  context,
}) => {
  const supabase = await fauxSupabase(context, [
    ligne(1, {
      theme: "droles",
      texte: "Le mannequin du magasin",
      statut: "retenue",
      lundi: CETTE_SEMAINE,
      rang: 1,
    }),
    ligne(2, { theme: "ex", texte: "Plus tard", statut: "retenue", lundi: PROCHAIN, rang: 1 }),
  ]);
  await entrer(page);
  const sortie = carte(page, "mannequin");
  await expect(sortie.getByRole("button", { name: "Lue à l'antenne" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(sortie.locator(".carte-prevue")).toHaveText(`Passée ${nomCourt(CETTE_SEMAINE)}`);
  await expect(carte(page, "Plus tard").getByRole("button", { name: "Retenue" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(supabase.publications).toBeGreaterThan(0);

  await allerAuxLundis(page);
  await expect(page.getByRole("heading", { name: "En ligne", exact: true })).toBeVisible();
  const semaine = page.locator("#lundi-semaine .lundi");
  await expect(semaine.locator(".lundi-quand")).toHaveText(
    CETTE_SEMAINE === aujourdhui() ? "en ligne aujourd'hui" : "en ligne depuis lundi",
  );
  await semaine.getByRole("button", { name: "Remettre en réserve" }).click();
  await expect(semaine.locator(".prevue")).toHaveCount(0);
  await expect(semaine).toContainText("Aucune anecdote ce lundi-là.");
  expect(trouverLigne(supabase.lignes, "Le mannequin du magasin")).toMatchObject({
    statut: "retenue",
    lundi: null,
  });
});

test("les réglages d'un lundi : titre, temps visé, pas d'anecdotes", async ({ page, context }) => {
  const supabase = await fauxSupabase(context, [
    ligne(1, { texte: "Une histoire", statut: "retenue" }),
  ]);
  await entrer(page);
  await allerAuxLundis(page);
  const bloc = lundi(page, SUIVANT);
  await bloc.getByText("Réglages du lundi").click();

  await bloc.getByLabel("Titre (facultatif)").fill("Spécial test");
  await bloc.getByLabel("Titre (facultatif)").press("Tab");
  await expect(bloc.locator(".lundi-quand")).toContainText("Spécial test");

  // Les réglages restent ouverts pendant qu'on les change.
  await bloc.getByLabel("Lecture visée (min)").fill("30");
  await bloc.getByLabel("Lecture visée (min)").press("Tab");
  await expect(bloc.locator(".lundi-total")).toHaveText("0 min sur 30 min");
  // Le dernier temps choisi vaut pour les lundis qui n'ont pas de réglage.
  await expect(lundi(page, PROCHAIN).locator(".lundi-total")).toHaveText("0 min sur 30 min");

  await bloc.getByLabel("Pas d'anecdotes ce lundi").click();
  await expect(bloc).toHaveAttribute("data-etat", "pause");
  await expect(bloc.locator(".lundi-total")).toHaveText("Pas d'anecdotes");
  expect(supabase.lundis).toMatchObject([
    { lundi: SUIVANT, titre: "Spécial test", duree_cible: 30, pause: true },
  ]);

  // Sur la carte, ce lundi-là ne se choisit plus.
  await page.getByRole("link", { name: "Anecdotes" }).click();
  await expect(
    carte(page, "Une histoire")
      .getByLabel("Prévue pour le lundi")
      .locator(`option[value="${SUIVANT}"]`),
  ).toHaveJSProperty("disabled", true);
});

test("la réserve mène aux retenues à prévoir ; les dates qui comptent, aux thèmes qui vont avec", async ({
  page,
  context,
}) => {
  await fauxSupabase(context, [
    // 6 750 mots : 45 minutes à voix haute, un lundi entier.
    ligne(1, { theme: "dates", texte: "Retenue en attente", statut: "retenue", mots: 6750 }),
    ligne(2, { theme: "ex", texte: "Déjà prévue", statut: "retenue", lundi: PROCHAIN, rang: 1 }),
    ligne(3, { theme: "voisins", texte: "Toute nouvelle" }),
  ]);
  await entrer(page);
  await allerAuxLundis(page);
  await expect(page.locator("#reserve-texte")).toHaveText(
    "1 retenue pas encore prévue · 45 min · de quoi remplir 1 lundi",
  );
  await expect(page.locator("#reserve-conseil")).toBeVisible();
  await page.getByRole("button", { name: "Voir la réserve" }).click();
  await expect(page.locator(".carte")).toHaveCount(1);
  await expect(page.locator(".carte")).toContainText("Retenue en attente");
  await expect(page.getByLabel("Filtrer par statut")).toHaveValue("retenue");
  await expect(page.getByRole("checkbox", { name: "Pas encore prévues" })).toBeChecked();

  // Un mois au départ, puis plus loin : quatre mois de lundis contiennent toujours une date qui
  // compte (au plus douze semaines entre deux).
  await allerAuxLundis(page);
  await expect(page.locator("#lundis-a-venir .lundi")).toHaveCount(4);
  for (let i = 0; i < 3; i++) {
    await page.getByRole("button", { name: "4 lundis de plus" }).click();
  }
  await expect(page.locator("#lundis-a-venir .lundi")).toHaveCount(16);
  const avecIdees = prochainsLundis(aujourdhui(), 16).find((l) =>
    datesDuLundi(l).some((d) => d.themes.length),
  );
  expect(avecIdees).toBeDefined();
  const date = datesDuLundi(avecIdees ?? "").find((d) => d.themes.length);
  const bloc = lundi(page, avecIdees ?? "");
  await expect(bloc.locator(".lundi-date", { hasText: date?.nom })).toBeVisible();
  await bloc
    .locator(".lundi-date", { hasText: date?.nom })
    .getByRole("button", { name: "Des anecdotes qui vont avec" })
    .click();
  await expect(page.locator("#tableau")).toBeVisible();
  expect(new URL(page.url()).searchParams.get("themes")?.split(",")).toEqual(date?.themes);
  expect(new URL(page.url()).searchParams.get("libres")).toBe("1");
});

test("temps réel : une autre prévoit une anecdote, le lundi se remplit tout seul", async ({
  page,
  context,
}) => {
  const supabase = await fauxSupabase(context, [
    ligne(1, { theme: "ex", texte: "Prévue par une autre", statut: "retenue" }),
  ]);
  await entrer(page);
  await allerAuxLundis(page);
  await expect(lundi(page, PROCHAIN)).toContainText("Rien de prévu pour l'instant.");
  await expect.poll(() => supabase.direct.abonnees()).toBeGreaterThan(0);
  supabase.direct.modifier(supabase.lignes[0].id, { lundi: PROCHAIN, rang: 1 });
  await expect(lundi(page, PROCHAIN).locator(".prevue-extrait")).toHaveText([
    "Prévue par une autre",
  ]);
});

test("rien ne déborde sur la page des lundis, même avec un très long mot", async ({
  page,
  context,
}) => {
  const long = `Mot${"o".repeat(400)}`;
  const supabase = await fauxSupabase(context, [
    ligne(1, { texte: long, statut: "retenue", lundi: PROCHAIN, rang: 1, note: long }),
    ligne(2, { texte: long, statut: "lue", lundi: CETTE_SEMAINE, rang: 1 }),
  ]);
  supabase.lundis.push({
    lundi: PROCHAIN,
    titre: "T".repeat(120),
    duree_cible: 20,
    pause: false,
    modifie_le: new Date().toISOString(),
  });
  await entrer(page);
  await allerAuxLundis(page);
  const bloc = lundi(page, PROCHAIN);
  await bloc.getByText("Réglages du lundi").click();
  await bloc.locator(".prevue-menu summary").click();
  await expect(bloc.getByRole("button", { name: "Retirer du lundi" })).toBeVisible();
  await expect(bloc.locator(".prevue-note")).toBeVisible();
  await attendreRienQuiDeborde(page);
});
