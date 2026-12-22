import type { Page } from "@playwright/test";
import { aujourdhui, decaler, nomDuJour, prochainsLundis } from "../coulisses/calendrier.ts";
import { EQUIPE, fauxSupabase, type Ligne, ligne, retourDuLien } from "./faux-supabase.ts";
import { attendreRienQuiDeborde, expect, test } from "./outils.ts";

// Le mode focus : un lundi en grand, une anecdote à la fois, pour l'enregistrement.
const [PROCHAIN, SUIVANT] = prochainsLundis(aujourdhui(), 2);

/** Trois anecdotes sur le prochain lundi : 10, 10 et 20 minutes à voix haute. */
function troisAnecdotes(): Ligne[] {
  return [
    ligne(1, {
      theme: "ex",
      texte: "Première histoire",
      statut: "retenue",
      lundi: PROCHAIN,
      rang: 1,
      mots: 1500,
    }),
    ligne(2, {
      theme: "dates",
      texte: "Deuxième histoire",
      statut: "retenue",
      lundi: PROCHAIN,
      rang: 2,
      mots: 1500,
      note: "Léa la lit",
    }),
    ligne(3, {
      theme: "voisins",
      texte: "Troisième histoire",
      statut: "retenue",
      lundi: PROCHAIN,
      rang: 3,
      mots: 3000,
    }),
  ];
}

async function entrer(page: Page) {
  await page.goto(`/coulisses/${retourDuLien(EQUIPE)}`);
  await expect(page.locator("#compte-nom")).toHaveText("animatrice");
}

async function allerAuxLundis(page: Page) {
  await page.getByRole("link", { name: "Lundis" }).click();
  await expect(page.getByRole("heading", { name: "Les lundis" })).toBeVisible();
}

const lundi = (page: Page, jour: string) => page.locator(`.lundi[data-lundi="${jour}"]`);
const focus = (page: Page) => page.locator("#focus");
const texte = (page: Page) => focus(page).locator(".focus-texte");
const position = (page: Page) => focus(page).locator("#focus-position");

async function ouvrirEnGrand(page: Page, jour = PROCHAIN) {
  await lundi(page, jour)
    .getByRole("link", { name: /Ouvrir en grand/ })
    .click();
  await expect(focus(page)).toBeVisible();
}

test("ouvrir un lundi en grand, lire au clavier, revenir", async ({ page, context }) => {
  await fauxSupabase(context, troisAnecdotes());
  await entrer(page);
  await allerAuxLundis(page);
  await ouvrirEnGrand(page);

  await expect(focus(page).locator("#focus-titre")).toHaveText(nomDuJour(PROCHAIN));
  await expect(position(page)).toHaveText("1/3 · reste ~40 min");
  await expect(texte(page)).toHaveText("Première histoire");
  await expect(focus(page).getByRole("button", { name: "Précédente" })).toBeDisabled();
  await expect(page).toHaveURL(new RegExp(`#lundis/${PROCHAIN}/1$`));

  await page.keyboard.press("ArrowRight");
  await expect(texte(page)).toHaveText("Deuxième histoire");
  await expect(position(page)).toHaveText("2/3 · reste ~30 min");
  await expect(focus(page).locator(".focus-note")).toHaveText("Note : Léa la lit");
  await expect(page).toHaveURL(new RegExp(`#lundis/${PROCHAIN}/2$`));
  await expect(focus(page).getByRole("button", { name: "Aller à l'anecdote 2" })).toHaveAttribute(
    "aria-current",
    "true",
  );

  await page.keyboard.press("ArrowLeft");
  await expect(texte(page)).toHaveText("Première histoire");
  await expect(focus(page).locator(".focus-note")).toBeHidden();

  await focus(page).getByRole("button", { name: "Aller à l'anecdote 3" }).click();
  await expect(texte(page)).toHaveText("Troisième histoire");
  await expect(position(page)).toHaveText("3/3 · reste ~20 min");
  await expect(focus(page).getByRole("button", { name: "Suivante" })).toBeDisabled();
  // Le texte a le focus : Espace et ↓ le font défiler, plutôt que de rappuyer sur un bouton.
  await expect(focus(page).locator("#focus-anecdote")).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(focus(page)).toBeHidden();
  await expect(page).toHaveURL(/#lundis$/);
  await expect(page.getByRole("heading", { name: "Les lundis" })).toBeVisible();
});

test("recharger la page garde le lundi et l'anecdote à l'écran", async ({ page, context }) => {
  await fauxSupabase(context, troisAnecdotes());
  await entrer(page);
  await allerAuxLundis(page);
  await ouvrirEnGrand(page);
  await page.keyboard.press("ArrowRight");
  await expect(texte(page)).toHaveText("Deuxième histoire");

  await page.reload();
  await expect(focus(page)).toBeVisible();
  await expect(texte(page)).toHaveText("Deuxième histoire");
  await expect(position(page)).toHaveText("2/3 · reste ~30 min");

  await focus(page).getByRole("button", { name: "Fermer le mode focus" }).click();
  await expect(focus(page)).toBeHidden();
  await expect(page).toHaveURL(/#lundis$/);
});

test("un clic sur une anecdote de la liste l'ouvre en grand", async ({ page, context }) => {
  await fauxSupabase(context, troisAnecdotes());
  await entrer(page);
  await allerAuxLundis(page);
  // Le début du texte et la note restent dans la liste ; le texte entier, en grand.
  await expect(lundi(page, PROCHAIN).locator(".prevue-note")).toHaveText("Note : Léa la lit");
  await lundi(page, PROCHAIN).getByRole("link", { name: "Les pires dates" }).click();
  await expect(focus(page)).toBeVisible();
  await expect(texte(page)).toHaveText("Deuxième histoire");
  await expect(page).toHaveURL(new RegExp(`#lundis/${PROCHAIN}/2$`));
});

test("la taille du texte se règle et reste d'une ouverture à l'autre", async ({
  page,
  context,
}) => {
  await fauxSupabase(context, troisAnecdotes());
  await entrer(page);
  await allerAuxLundis(page);
  await ouvrirEnGrand(page);
  await expect(texte(page)).toHaveCSS("font-size", "30px");

  await focus(page).getByRole("button", { name: "Texte plus grand" }).click();
  await focus(page).getByRole("button", { name: "Texte plus grand" }).click();
  await expect(texte(page)).toHaveCSS("font-size", "34px");
  await page.keyboard.press("Escape");
  await ouvrirEnGrand(page);
  await expect(texte(page)).toHaveCSS("font-size", "34px");

  // Au clavier, et jamais en dessous de 20.
  for (let i = 0; i < 10; i++) await page.keyboard.press("-");
  await expect(texte(page)).toHaveCSS("font-size", "20px");
  await page.keyboard.press("+");
  await expect(texte(page)).toHaveCSS("font-size", "22px");
});

test("« Pas lue → réserve », seulement après confirmation", async ({ page, context }) => {
  const supabase = await fauxSupabase(context, troisAnecdotes());
  await entrer(page);
  await allerAuxLundis(page);
  await ouvrirEnGrand(page);
  await page.keyboard.press("ArrowRight");
  await expect(texte(page)).toHaveText("Deuxième histoire");
  const confirmer = page.locator("#confirmer");
  const retirer = focus(page).getByRole("button", { name: "Pas lue : remettre en réserve" });
  const ligneDe = (t: string) => supabase.lignes.find((l) => l.texte === t);

  // « Garder » : rien ne change.
  await retirer.click();
  await expect(confirmer).toBeVisible();
  await confirmer.getByRole("button", { name: "Garder" }).click();
  await expect(confirmer).toBeHidden();
  await expect(texte(page)).toHaveText("Deuxième histoire");
  expect(ligneDe("Deuxième histoire")).toMatchObject({ lundi: PROCHAIN });

  // Confirmée : elle retourne dans la réserve, la suivante prend sa place.
  await retirer.click();
  await confirmer.getByRole("button", { name: "Remettre en réserve" }).click();
  await expect(texte(page)).toHaveText("Troisième histoire");
  await expect(position(page)).toHaveText("2/2 · reste ~20 min");
  expect(ligneDe("Deuxième histoire")).toMatchObject({ lundi: null, statut: "retenue" });

  // La dernière retirée : on revient à la nouvelle dernière.
  await retirer.click();
  await confirmer.getByRole("button", { name: "Remettre en réserve" }).click();
  await expect(texte(page)).toHaveText("Première histoire");
  await expect(position(page)).toHaveText("1/1 · reste ~10 min");

  // Plus rien : le mode focus se ferme.
  await retirer.click();
  await confirmer.getByRole("button", { name: "Remettre en réserve" }).click();
  await expect(focus(page)).toBeHidden();
  await expect(page).toHaveURL(/#lundis$/);
});

test("le temps réel ne fait pas sauter l'anecdote à l'écran", async ({ page, context }) => {
  const supabase = await fauxSupabase(context, troisAnecdotes());
  await entrer(page);
  await allerAuxLundis(page);
  await ouvrirEnGrand(page);
  await page.keyboard.press("ArrowRight");
  await expect(texte(page)).toHaveText("Deuxième histoire");
  await expect.poll(() => supabase.direct.abonnees()).toBeGreaterThan(0);
  const id = (t: string) => supabase.lignes.find((l) => l.texte === t)!.id;

  // Une autre personne la remonte en tête : elle reste à l'écran, à sa nouvelle place.
  supabase.direct.modifier(id("Première histoire"), { rang: 2 });
  supabase.direct.modifier(id("Deuxième histoire"), { rang: 1 });
  await expect(position(page)).toHaveText("1/3 · reste ~40 min");
  await expect(texte(page)).toHaveText("Deuxième histoire");
  await expect(page).toHaveURL(new RegExp(`#lundis/${PROCHAIN}/1$`));

  // Puis la retire : celle qui la suivait prend l'écran.
  supabase.direct.modifier(id("Deuxième histoire"), { lundi: null, rang: null });
  await expect(texte(page)).toHaveText("Première histoire");
  await expect(position(page)).toHaveText("1/2 · reste ~30 min");
});

test("les flèches ignorent Alt et la confirmation ouverte", async ({ page, context }) => {
  await fauxSupabase(context, troisAnecdotes());
  await entrer(page);
  await allerAuxLundis(page);
  await ouvrirEnGrand(page);

  await page.keyboard.press("Alt+ArrowRight");
  await page.keyboard.press("Control+ArrowRight");
  await expect(texte(page)).toHaveText("Première histoire");
  await expect(position(page)).toHaveText("1/3 · reste ~40 min");

  await focus(page).getByRole("button", { name: "Pas lue : remettre en réserve" }).click();
  await expect(page.locator("#confirmer")).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await page.locator("#confirmer").getByRole("button", { name: "Garder" }).click();
  await expect(texte(page)).toHaveText("Première histoire");
});

test("un lundi vide ou une adresse tordue ramène sur la page des lundis", async ({
  page,
  context,
}) => {
  await fauxSupabase(context, troisAnecdotes());
  await entrer(page);
  await allerAuxLundis(page);

  // Un lundi sans anecdote.
  await page.goto(`/coulisses/#lundis/${SUIVANT}/1`);
  await expect(page).toHaveURL(/#lundis$/);
  await expect(focus(page)).toBeHidden();
  // Un mardi.
  await page.goto(`/coulisses/#lundis/${decaler(PROCHAIN, 1)}/1`);
  await expect(page).toHaveURL(/#lundis$/);
  await expect(focus(page)).toBeHidden();
  await expect(page.getByRole("heading", { name: "Les lundis" })).toBeVisible();
  // Une place trop loin : la dernière.
  await page.goto(`/coulisses/#lundis/${PROCHAIN}/9`);
  await expect(texte(page)).toHaveText("Troisième histoire");
  await expect(page).toHaveURL(new RegExp(`#lundis/${PROCHAIN}/3$`));
});

test("revenir en arrière ferme le mode focus", async ({ page, context }) => {
  await fauxSupabase(context, troisAnecdotes());
  await entrer(page);
  await allerAuxLundis(page);
  await ouvrirEnGrand(page);
  await page.goBack();
  await expect(focus(page)).toBeHidden();
  await expect(page).toHaveURL(/#lundis$/);

  // Ouvert par un lien depuis la page Anecdotes : le retour ramène aux anecdotes, sans rien par-dessus.
  await page.getByRole("link", { name: "Anecdotes", exact: true }).click();
  await expect(page.locator("#tableau")).toBeVisible();
  await page.goto(`/coulisses/#lundis/${PROCHAIN}/2`);
  await expect(texte(page)).toHaveText("Deuxième histoire");
  await page.goBack();
  await expect(page).toHaveURL(/#anecdotes$/);
  await expect(focus(page)).toBeHidden();
  await expect(page.locator("#tableau")).toBeVisible();
});

test("« Plein écran » passe tout l'écran ; fermer le mode focus en sort", async ({
  page,
  context,
}) => {
  await fauxSupabase(context, troisAnecdotes());
  await entrer(page);
  await allerAuxLundis(page);
  await ouvrirEnGrand(page);
  const bouton = focus(page).getByRole("button", { name: "Plein écran" });
  test.skip(!(await bouton.isVisible()), "Ce navigateur n'a pas de plein écran (iPhone).");
  const enPleinEcran = () => page.evaluate(() => document.fullscreenElement !== null);
  await bouton.click();
  await expect.poll(enPleinEcran).toBe(true);
  await expect(texte(page)).toBeVisible();
  await focus(page).getByRole("button", { name: "Fermer le mode focus" }).click();
  await expect(focus(page)).toBeHidden();
  await expect.poll(enPleinEcran).toBe(false);
});

test("un double clic sur « Ouvrir en grand », puis Échap : le mode focus ne revient pas seul", async ({
  page,
  context,
}) => {
  await fauxSupabase(context, troisAnecdotes());
  await entrer(page);
  await allerAuxLundis(page);
  await lundi(page, PROCHAIN)
    .getByRole("link", { name: /Ouvrir en grand/ })
    .dblclick();
  await expect(focus(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(focus(page)).toBeHidden();
  await expect(page).toHaveURL(/#lundis$/);
  // Une action qui redessine la page ne le rouvre pas.
  const menu = lundi(page, PROCHAIN).locator(".prevue").first().locator(".prevue-menu");
  await menu.locator("summary").click();
  await menu.getByRole("button", { name: "Descendre d'une place" }).click();
  await expect(lundi(page, PROCHAIN).locator(".prevue-extrait").first()).toHaveText(
    "Deuxième histoire",
  );
  await expect(focus(page)).toBeHidden();
});

test("un lundi qui ne se charge pas : un message, et un nouvel essai l'ouvre", async ({
  page,
  context,
}) => {
  await fauxSupabase(context, troisAnecdotes());
  await entrer(page);
  await allerAuxLundis(page);
  await page.route(
    /\/rest\/v1\/anecdotes\?.*lundi=eq\./,
    (route) =>
      route.fulfill({
        status: 500,
        json: { message: "panne" },
        headers: { "access-control-allow-origin": "*" },
      }),
    { times: 1 },
  );
  await lundi(page, PROCHAIN)
    .getByRole("link", { name: /Ouvrir en grand/ })
    .click();
  await expect(page.locator("#erreur-lundis")).toHaveText(
    "Impossible d'ouvrir ce lundi en grand. Réessaie.",
  );
  await expect(focus(page)).toBeHidden();
  await ouvrirEnGrand(page);
  await expect(texte(page)).toHaveText("Première histoire");
});

test("« Pas lue → réserve » en panne : le message s'affiche dans le mode focus", async ({
  page,
  context,
}) => {
  const supabase = await fauxSupabase(context, troisAnecdotes());
  await entrer(page);
  await allerAuxLundis(page);
  await ouvrirEnGrand(page);
  const erreur = focus(page).locator("#focus-erreur");
  const remettre = async () => {
    await focus(page).getByRole("button", { name: "Pas lue : remettre en réserve" }).click();
    await page.locator("#confirmer").getByRole("button", { name: "Remettre en réserve" }).click();
  };
  supabase.panneAuProchainChangement = true;
  await remettre();
  await expect(erreur).toHaveText("La remise en réserve n'est pas passée. Réessaie.");
  await expect(texte(page)).toHaveText("Première histoire");
  // Le nouvel essai passe : le message s'en va.
  await remettre();
  await expect(texte(page)).toHaveText("Deuxième histoire");
  await expect(erreur).toBeHidden();
});

test("revenir en arrière ne laisse aucune fenêtre par-dessus la page", async ({
  page,
  context,
}) => {
  await fauxSupabase(context, [
    ...troisAnecdotes(),
    ligne(9, { theme: "mariages", texte: "En réserve", statut: "retenue" }),
  ]);
  await entrer(page);
  await allerAuxLundis(page);
  await ouvrirEnGrand(page);
  await focus(page).getByRole("button", { name: "Pas lue : remettre en réserve" }).click();
  await expect(page.locator("#confirmer")).toBeVisible();
  await page.goBack();
  await expect(focus(page)).toBeHidden();
  await expect(page.locator("#confirmer")).toBeHidden();
  await expect(lundi(page, PROCHAIN).locator(".prevue-extrait")).toHaveCount(3);

  // La fenêtre de la réserve se ferme aussi quand on quitte la page.
  await lundi(page, PROCHAIN).getByRole("button", { name: "Ajouter depuis la réserve" }).click();
  await expect(page.locator("#ajout-reserve")).toBeVisible();
  await page.goBack();
  await expect(page.locator("#tableau")).toBeVisible();
  await expect(page.locator("#ajout-reserve")).toBeHidden();
});

test("rien ne déborde dans le mode focus, même au plus grand avec un très long mot", async ({
  page,
  context,
}) => {
  const long = `Mot${"o".repeat(30_000)}`;
  await fauxSupabase(context, [
    ligne(1, { texte: long, statut: "retenue", lundi: PROCHAIN, rang: 1, note: long }),
    ...Array.from({ length: 11 }, (_, i) =>
      ligne(i + 2, { texte: `Histoire ${i + 2}`, statut: "retenue", lundi: PROCHAIN, rang: i + 2 }),
    ),
  ]);
  await entrer(page);
  await allerAuxLundis(page);
  await ouvrirEnGrand(page);
  for (let i = 0; i < 12; i++) await page.keyboard.press("+");
  await expect(texte(page)).toHaveCSS("font-size", "48px");
  await attendreRienQuiDeborde(page);
});
