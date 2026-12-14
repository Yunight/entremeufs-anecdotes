import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { attendreRienQuiDeborde, expect, test } from "./outils.ts";
import { EQUIPE, fauxSupabase, type Ligne, ligne, membre, retourDuLien } from "./faux-supabase.ts";

async function entrer(page: Page, email = EQUIPE) {
  await page.goto("/coulisses/");
  await page.getByLabel("Ton adresse e-mail").fill(email);
  await page.getByRole("button", { name: "Recevoir mon lien de connexion" }).click();
  await expect(page.locator("#lien-envoye-texte")).toBeVisible();
  // Le clic dans l'e-mail : un nouveau chargement de la page, la session dans l'ancre.
  await page.goto("about:blank");
  await page.goto(`/coulisses/${retourDuLien(email)}`);
}

/** Ouvre le menu du compte (en haut à droite) : Mon profil, Déconnexion. */
async function ouvrirCompte(page: Page) {
  await page.locator("#menu-compte summary").click();
}

const carte = (page: Page, texte: string) => page.locator(".carte", { hasText: texte });

const QUELQUES: Ligne[] = [
  ligne(1, { theme: "ex", texte: "Il est parti avec mon chat" }),
  ligne(2, { theme: "dates", texte: "Il est venu avec sa mère", statut: "retenue", favori: true }),
  ligne(3, { theme: "voisins", texte: "Batterie à 3h du matin, un été entier", statut: "lue" }),
  ligne(4, { theme: "ex", texte: '=HYPERLINK("http://piege")' }),
];

test("connexion par lien magique : la porte, l'e-mail, puis le tableau", async ({
  page,
  context,
}) => {
  const supabase = await fauxSupabase(context, QUELQUES);
  await page.goto("/coulisses/");
  await expect(page.getByRole("heading", { name: "Réservé à l'équipe" })).toBeVisible();
  // Plus de champ de code : seulement le lien.
  await expect(page.getByLabel(/code/i)).toHaveCount(0);

  await page.getByRole("button", { name: "Recevoir mon lien de connexion" }).click();
  await expect(page.getByRole("alert")).toHaveText("Écris une adresse e-mail valide.");

  await page.getByLabel("Ton adresse e-mail").fill(" Animatrice@Exemple.fr ");
  await page.getByRole("button", { name: "Recevoir mon lien de connexion" }).click();
  await expect(page.locator("#lien-envoye-texte")).toContainText(
    "Si animatrice@exemple.fr fait partie de l'équipe, un e-mail vient de partir.",
  );
  await expect(page.locator("#lien-envoye-texte")).toBeFocused();
  expect(supabase.liensDemandes).toEqual([EQUIPE]);
  expect(supabase.redirections).toEqual([new URL("/coulisses/", page.url()).href]);

  // Renvoyer : un deuxième e-mail, puis le bouton attend une minute.
  await page.getByRole("button", { name: "Renvoyer le lien" }).click();
  await expect(page.getByRole("button", { name: "Lien renvoyé" })).toBeDisabled();
  expect(supabase.liensDemandes).toEqual([EQUIPE, EQUIPE]);

  // Changer d'adresse ramène au champ.
  await page.getByRole("button", { name: "Changer d'adresse" }).click();
  await expect(page.getByLabel("Ton adresse e-mail")).toBeFocused();

  // Le lien, ouvert dans un autre onglet : la session arrive dans l'ancre, qui disparaît aussitôt.
  const autre = await context.newPage();
  await autre.goto(`/coulisses/${retourDuLien(EQUIPE)}`);
  await expect(autre.locator("#compte-resultats")).toHaveText("4 anecdotes");
  await expect(autre.locator("#compte-nom")).toHaveText("animatrice");
  await expect(autre.locator(".chiffre").first()).toContainText("4");
  await expect(autre).not.toHaveURL(/access_token/);

  // La session tient au rechargement, la sortie ramène à la porte.
  await autre.reload();
  await expect(autre.locator("#compte-resultats")).toHaveText("4 anecdotes");
  await ouvrirCompte(autre);
  await autre.getByRole("button", { name: "Déconnexion" }).click();
  await expect(autre.getByRole("heading", { name: "Réservé à l'équipe" })).toBeVisible();
});

test("un lien expiré ramène à la porte avec un message", async ({ page, context }) => {
  await fauxSupabase(context, QUELQUES);
  await page.goto(
    "/coulisses/#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid",
  );
  await expect(page.getByRole("alert")).toHaveText(
    "Ce lien a expiré ou a déjà servi. Demande-en un autre.",
  );
  await expect(page.getByRole("heading", { name: "Réservé à l'équipe" })).toBeVisible();
  await expect(page).not.toHaveURL(/error/);
});

test("hors de l'équipe : le refus, aucune anecdote", async ({ page, context }) => {
  await fauxSupabase(context, QUELQUES);
  await entrer(page, "curieuse@exemple.fr");
  await expect(page.getByRole("heading", { name: "Pas dans l'équipe" })).toBeVisible();
  await expect(page.locator(".carte")).toHaveCount(0);
});

test("filtrer par thème, statut, favorites, recherche : l'adresse suit", async ({
  page,
  context,
}) => {
  await fauxSupabase(context, QUELQUES);
  await entrer(page);
  await expect(page.locator(".carte")).toHaveCount(4);

  await page.locator(".puce", { hasText: "Les exs de la muerte" }).click();
  await expect(page.locator("#compte-resultats")).toHaveText("2 anecdotes");
  expect(new URL(page.url()).searchParams.get("themes")).toBe("ex");

  await page.locator(".puce", { hasText: "Les pires dates" }).click();
  await expect(page.locator("#compte-resultats")).toHaveText("3 anecdotes");
  // Les thèmes choisis se voient à leur contour.
  await expect(page.locator(".puce[data-choisie]")).toHaveText([/Les exs/, /Les pires dates/]);

  await page.getByRole("checkbox", { name: "Favorites" }).check();
  await expect(page.locator(".carte")).toHaveCount(1);
  await expect(page.locator(".carte")).toContainText("sa mère");

  await page.getByRole("button", { name: "Tout réafficher" }).click();
  await expect(page.locator(".carte")).toHaveCount(4);
  await expect(page.getByRole("checkbox", { name: "Favorites" })).not.toBeChecked();
  await expect(page.locator(".puce[data-choisie]")).toHaveCount(0);

  // Recherche sans accents.
  await page.getByLabel("Chercher dans les anecdotes").fill("ete");
  await expect(page.locator(".carte")).toHaveCount(1);
  await expect(page.locator(".carte")).toContainText("Batterie");

  // Un lien partagé rouvre la même sélection.
  await page.goto("/coulisses/?statut=retenue");
  await expect(page.locator(".carte")).toHaveCount(1);
  await expect(page.getByLabel("Filtrer par statut")).toHaveValue("retenue");
  // Au singulier pour une seule.
  await expect(page.locator(".chiffre[aria-pressed=true]")).toContainText("1retenue");

  // Un clic sur un chiffre filtre par statut.
  await page.locator('.chiffre[data-statut="lue"]').click();
  await expect(page.locator(".carte")).toHaveCount(1);
  await expect(page.locator(".carte")).toContainText("Batterie");
});

test("trier, changer de statut, favori, note : tout est gardé", async ({ page, context }) => {
  const supabase = await fauxSupabase(context, QUELQUES);
  await entrer(page);
  await expect(page.locator(".carte").first()).toContainText("mon chat");
  await page.getByLabel("Ordre").selectOption("ancien");
  await expect(page.locator(".carte").first()).toContainText("HYPERLINK");

  const chat = carte(page, "mon chat");
  await chat.getByRole("button", { name: "Retenue" }).click();
  await expect(chat.getByRole("button", { name: "Retenue" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await chat.getByRole("button", { name: "Mettre en favorite" }).click();
  await expect(chat.getByRole("button", { name: "Retirer des favorites" })).toBeVisible();
  await chat.getByLabel("Note de l'équipe").fill("Pour l'épisode 42");
  await chat.getByLabel("Note de l'équipe").blur();
  await expect(chat.locator(".carte-modif")).toHaveText("Modifiée par animatrice");

  // La note part à la sortie du champ : on attend qu'elle soit arrivée en base.
  await expect
    .poll(() => supabase.lignes.find((l) => l.texte.includes("mon chat")))
    .toMatchObject({ statut: "retenue", favori: true, note: "Pour l'épisode 42" });
  await expect(page.locator(".chiffre", { hasText: "retenues" })).toContainText("2");
  // La note dit qu'elle est bien partie, puis le message s'efface.
  await expect(chat.locator(".carte-note-etat")).toHaveText("Note enregistrée ✓");
  await expect(chat.locator(".carte-note-etat")).toBeEmpty({ timeout: 5000 });
});

test("une modification qui échoue est annulée à l'écran et signalée", async ({ page, context }) => {
  const supabase = await fauxSupabase(context, QUELQUES);
  await entrer(page);
  supabase.panneAuProchainChangement = true;
  const chat = carte(page, "mon chat");
  await chat.getByRole("button", { name: "Écartée" }).click();
  await expect(page.locator("#erreur")).toContainText("n'est pas passée");
  await expect(chat.getByRole("button", { name: "Nouvelle" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("deux clics rapprochés : la réponse lente du premier n'efface pas le second", async ({
  page,
  context,
}) => {
  const supabase = await fauxSupabase(context, QUELQUES);
  await entrer(page);
  const chat = carte(page, "mon chat");
  supabase.lenteurAuProchainChangement = 800;
  await chat.getByRole("button", { name: "Retenue" }).click();
  await chat.getByRole("button", { name: "Mettre en favorite" }).click();
  await expect(chat.locator(".carte-modif")).toHaveText("Modifiée par animatrice");
  // La réponse lente (sans l'étoile) arrive après : l'étoile reste, le statut aussi.
  await page.waitForTimeout(1000);
  await expect(chat.getByRole("button", { name: "Retirer des favorites" })).toBeVisible();
  await expect(chat.getByRole("button", { name: "Retenue" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(supabase.lignes.find((l) => l.texte.includes("mon chat"))).toMatchObject({
    statut: "retenue",
    favori: true,
  });
});

test("supprimer demande confirmation", async ({ page, context }) => {
  const supabase = await fauxSupabase(context, QUELQUES);
  await entrer(page);
  const chat = carte(page, "mon chat");
  await chat.getByRole("button", { name: "Supprimer" }).click();
  await page.getByRole("button", { name: "Garder" }).click();
  await expect(chat).toBeVisible();

  await chat.getByRole("button", { name: "Supprimer" }).click();
  await page.locator("#confirmer").getByRole("button", { name: "Supprimer" }).click();
  await expect(chat).toHaveCount(0);
  expect(supabase.lignes).toHaveLength(3);
});

test("supprimer toute une sélection, après confirmation", async ({ page, context }) => {
  const supabase = await fauxSupabase(context, QUELQUES);
  await entrer(page);
  await carte(page, "mon chat").getByRole("checkbox").check();
  await carte(page, "sa mère").getByRole("checkbox").check();
  const barre = page.getByRole("region", { name: "Sélection" });
  const fenetre = page.locator("#confirmer");

  await barre.getByRole("button", { name: "Supprimer" }).click();
  await expect(fenetre.getByRole("heading")).toHaveText("Supprimer 2 anecdotes ?");
  await fenetre.getByRole("button", { name: "Garder" }).click();
  await expect(page.locator(".carte")).toHaveCount(4);
  expect(supabase.lignes).toHaveLength(4);

  await barre.getByRole("button", { name: "Supprimer" }).click();
  await fenetre.getByRole("button", { name: "Supprimer les 2" }).click();
  await expect(page.locator(".carte")).toHaveCount(2);
  await expect(page.locator("#compte-resultats")).toHaveText("2 anecdotes");
  await expect(barre).toBeHidden();
  expect(supabase.lignes.map((l) => l.texte)).not.toContain("Il est parti avec mon chat");
  await expect(page.locator(".chiffre").first()).toContainText("2");
});

test("même envoi : les anecdotes envoyées ensemble", async ({ page, context }) => {
  const envoi = "20000000-0000-4000-8000-000000000000";
  await fauxSupabase(context, [
    ...QUELQUES,
    ligne(5, { envoi, texte: "Première du lot" }),
    ligne(6, { envoi, theme: "dates", texte: "Deuxième du lot" }),
  ]);
  await entrer(page);
  await carte(page, "Première du lot").getByRole("button", { name: "Même envoi" }).click();
  await expect(page.locator(".carte")).toHaveCount(2);
  await page.getByRole("button", { name: "Un seul envoi" }).click();
  await expect(page.locator(".carte")).toHaveCount(6);
});

test("« Voir plus » charge la suite, 50 par 50", async ({ page, context }) => {
  await fauxSupabase(
    context,
    Array.from({ length: 120 }, (_, i) => ligne(i + 1)),
  );
  await entrer(page);
  await expect(page.locator("#compte-resultats")).toHaveText("120 anecdotes");
  await expect(page.locator(".carte")).toHaveCount(50);
  await page.getByRole("button", { name: "Voir plus" }).click();
  await expect(page.locator(".carte")).toHaveCount(100);
  await page.getByRole("button", { name: "Voir plus" }).click();
  await expect(page.locator(".carte")).toHaveCount(120);
  await expect(page.getByRole("button", { name: "Voir plus" })).toBeHidden();
});

test("export CSV : toutes les anecdotes filtrées, formules neutralisées", async ({
  page,
  context,
}) => {
  await fauxSupabase(context, [
    ...QUELQUES,
    ...Array.from({ length: 1100 }, (_, i) => ligne(100 + i, { theme: "voyage" })),
  ]);
  await entrer(page);
  await page.locator(".puce", { hasText: "Les exs de la muerte" }).click();
  await expect(page.locator("#compte-resultats")).toHaveText("2 anecdotes");

  const telechargement = page.waitForEvent("download");
  await page.getByRole("button", { name: "Exporter en CSV" }).click();
  const fichier = await telechargement;
  expect(fichier.suggestedFilename()).toMatch(/^anecdotes-entre-meufs-\d{4}-\d{2}-\d{2}\.csv$/);
  const csv = await readFile(await fichier.path(), "utf8");
  const lignes = csv.trim().split("\r\n");
  expect(lignes).toHaveLength(3);
  expect(csv).toContain("Il est parti avec mon chat");
  expect(csv).toContain(`"'=HYPERLINK(""http://piege"")"`);

  // Sans filtre, plus de 1 000 : l'export va chercher toutes les pages.
  await page.getByRole("button", { name: "Tout réafficher" }).click();
  await expect(page.locator("#compte-resultats")).toHaveText("1 104 anecdotes");
  const json = page.waitForEvent("download");
  await page.getByRole("button", { name: "JSON" }).click();
  const contenu = JSON.parse(await readFile(await (await json).path(), "utf8")) as unknown[];
  expect(contenu).toHaveLength(1104);
});

test("sélection à la main : cocher, garder malgré les filtres, exporter", async ({
  page,
  context,
}) => {
  await fauxSupabase(context, QUELQUES);
  await entrer(page);
  await expect(page.locator(".carte")).toHaveCount(4);
  const barre = page.getByRole("region", { name: "Sélection" });
  await expect(barre).toBeHidden();

  await carte(page, "Il est parti avec mon chat").getByRole("checkbox").check();
  await expect(barre).toContainText("1 sélectionnée");

  // Un filtre cache la carte cochée : la sélection, elle, reste.
  await page.locator(".puce", { hasText: "Les pires dates" }).click();
  await expect(page.locator("#compte-resultats")).toHaveText("1 anecdote");
  await carte(page, "Il est venu avec sa mère").getByRole("checkbox").check();
  await expect(barre).toContainText("2 sélectionnées");

  await page.getByRole("button", { name: "Tout réafficher" }).click();
  await expect(carte(page, "Il est parti avec mon chat").getByRole("checkbox")).toBeChecked();

  const telechargement = page.waitForEvent("download");
  await barre.getByRole("button", { name: "Exporter la sélection en CSV" }).click();
  const fichier = await telechargement;
  expect(fichier.suggestedFilename()).toMatch(/-selection\.csv$/);
  const lignes = (await readFile(await fichier.path(), "utf8")).trim().split("\r\n");
  expect(lignes).toHaveLength(3);
  // Plus récente d'abord, quel que soit l'ordre des clics.
  expect(lignes[1]).toContain("Il est parti avec mon chat");
  expect(lignes[2]).toContain("Il est venu avec sa mère");

  await page.getByRole("button", { name: "Sélectionner les affichées" }).click();
  await expect(barre).toContainText("4 sélectionnées");
  await barre.getByRole("button", { name: "Tout désélectionner" }).click();
  await expect(barre).toBeHidden();
  await expect(page.locator(".carte-choix:checked")).toHaveCount(0);
});

test("les longues histoires : « Lire la suite », ou tout en entier", async ({ page, context }) => {
  const longue = `Début de l'histoire. ${"Et puis il s'est passé autre chose. ".repeat(80)}La toute fin.`;
  await fauxSupabase(context, [ligne(1, { texte: longue })]);
  await entrer(page);
  const fin = page.getByText("La toute fin.", { exact: false });
  await expect(page.locator(".carte-meta")).toContainText("566 mots, ≈ 4 min à voix haute");

  // Coupée par défaut, la fin n'est pas visible.
  await expect(page.getByRole("button", { name: "Lire la suite" })).toBeVisible();
  const texte = page.locator(".carte-texte");
  expect(await texte.evaluate((el) => el.scrollHeight > el.clientHeight + 1)).toBe(true);

  await page.getByRole("button", { name: "Lire la suite" }).click();
  expect(await texte.evaluate((el) => el.scrollHeight > el.clientHeight + 1)).toBe(false);
  await page.getByRole("button", { name: "Replier" }).click();

  // « Textes en entier » : plus de coupure nulle part, et le choix tient au rechargement.
  await page.getByLabel("Textes en entier").check();
  expect(await texte.evaluate((el) => el.scrollHeight > el.clientHeight + 1)).toBe(false);
  await expect(page.getByRole("button", { name: "Lire la suite" })).toBeHidden();
  await page.reload();
  await expect(page.getByLabel("Textes en entier")).toBeChecked();
  await expect(fin).toBeVisible();
  expect(await texte.evaluate((el) => el.scrollHeight > el.clientHeight + 1)).toBe(false);
});

test("une anecdote piégée s'affiche en texte, jamais en code", async ({ page, context }) => {
  await fauxSupabase(context, [
    ligne(1, { texte: '<img src=x onerror="document.body.dataset.pirate=1"><b>gras</b>' }),
  ]);
  await entrer(page);
  await expect(page.locator(".carte-texte")).toHaveText(/<img src=x/);
  await expect(page.locator(".carte-texte b")).toHaveCount(0);
  expect(await page.evaluate(() => document.body.dataset.pirate)).toBeUndefined();
});

test("rien ne déborde, même avec un très long mot", async ({ page, context }) => {
  await fauxSupabase(context, [
    ...QUELQUES,
    ligne(9, { texte: `Mot${"o".repeat(400)} et https://exemple.fr/${"x".repeat(300)}` }),
  ]);
  await entrer(page);
  await expect(page.locator(".carte")).toHaveCount(5);
  await attendreRienQuiDeborde(page);
});

test("les coulisses ne parlent qu'à Supabase et à notre API, et ne sont pas indexées", async ({
  page,
  context,
}) => {
  await fauxSupabase(context, QUELQUES);
  await page.goto("/coulisses/");
  const csp = await page
    .locator('meta[http-equiv="Content-Security-Policy"]')
    .getAttribute("content");
  expect(csp).toContain("connect-src 'self' https://e2e.supabase.co wss://e2e.supabase.co;");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, nofollow");
});

test("même personne : les anecdotes d'un même appareil, sur plusieurs envois", async ({
  page,
  context,
}) => {
  const appareil = "8a1d2c3b-4e5f-4a6b-9c7d-0e1f2a3b4c5d";
  const supabase = await fauxSupabase(context, [
    ligne(1, { auteur: appareil, texte: "Premier envoi" }),
    ligne(2, { auteur: appareil, texte: "Deuxième envoi, plus tard", theme: "dates" }),
    ligne(3, { auteur: "11111111-2222-4333-8444-555555555555", texte: "Quelqu'un d'autre" }),
    ligne(4, { texte: "Ancienne, sans identifiant" }),
  ]);
  await entrer(page);
  const premiere = carte(page, "Premier envoi");
  const code = (await premiere.locator(".carte-personne").textContent())?.replace(" · ", "");
  expect(code).toMatch(/^Personne [2-9A-HJKMNP-Z]{5}$/);
  await expect(carte(page, "Deuxième envoi").locator(".carte-personne")).toHaveText(` · ${code}`);
  await expect(carte(page, "Ancienne").getByRole("button", { name: /Même personne/ })).toBeHidden();

  await premiere.getByRole("button", { name: /Toutes les anecdotes de la personne/ }).click();
  await expect(page.locator(".carte")).toHaveCount(2);
  expect(supabase.derniereLecture?.get("auteur")).toBe(`eq.${appareil}`);
  await expect(page).toHaveURL(new RegExp(`personne=${appareil}`));
  await page.getByRole("button", { name: `${code} ✕` }).click();
  await expect(page.locator(".carte")).toHaveCount(4);
});

// ---------- Équipe et profil ----------

const EDITRICE = "editrice@exemple.fr";
const EQUIPE_DE_DEUX = [
  membre(EQUIPE, { nom: "Animatrice" }),
  membre(EDITRICE, { nom: "Zoé", role: "editeur" as const }),
];
const menu = (page: Page) => page.getByRole("navigation", { name: "Coulisses" });

test("le menu du haut mène aux anecdotes et à l'équipe, le nom au profil", async ({
  page,
  context,
}) => {
  await fauxSupabase(context, QUELQUES, EQUIPE_DE_DEUX);
  await entrer(page);
  await expect(menu(page).getByRole("link", { name: "Anecdotes" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(page.locator("#compte-nom")).toHaveText("Animatrice");

  await menu(page).getByRole("link", { name: "Équipe" }).click();
  await expect(page.getByRole("heading", { name: "L'équipe" })).toBeVisible();
  await expect(page.locator("#tableau")).toBeHidden();
  await expect(page.locator(".membre")).toHaveText([/Animatrice \(toi\)/, /Zoé/]);
  await attendreRienQuiDeborde(page);

  // Les filtres changent l'adresse sans perdre la page.
  await page.goto("/coulisses/?statut=lue#equipe");
  await expect(page.getByRole("heading", { name: "L'équipe" })).toBeVisible();

  await ouvrirCompte(page);
  await page.getByRole("link", { name: "Mon profil" }).click();
  await expect(page.locator("#menu-compte")).not.toHaveAttribute("open");
  await expect(page.getByRole("heading", { name: "Mon profil" })).toBeVisible();
  await expect(page.getByText("Ton rôle : Admin")).toBeVisible();
  await attendreRienQuiDeborde(page);

  await menu(page).getByRole("link", { name: "Anecdotes" }).click();
  await expect(page.locator("#compte-resultats")).toHaveText("1 anecdote");
});

test("une admin ajoute un membre, change son rôle, puis le retire", async ({ page, context }) => {
  const supabase = await fauxSupabase(context, QUELQUES, EQUIPE_DE_DEUX);
  await entrer(page);
  await page.goto("/coulisses/#equipe");
  const form = page.locator("#form-membre");

  await form.getByLabel("Adresse e-mail").fill("nouvelle@exemple.fr");
  await form.getByLabel("Nom d'affichage").fill("Lou");
  await form.getByRole("button", { name: "Ajouter" }).click();
  await expect(page.locator(".membre")).toHaveCount(3);
  expect(supabase.membres.at(-1)).toMatchObject({
    email: "nouvelle@exemple.fr",
    nom: "Lou",
    role: "editeur",
  });
  await expect(form.getByLabel("Adresse e-mail")).toHaveValue("");

  // Déjà dans l'équipe : l'API le dit.
  await form.getByLabel("Adresse e-mail").fill(EDITRICE);
  await form.getByLabel("Nom d'affichage").fill("Encore Zoé");
  await form.getByRole("button", { name: "Ajouter" }).click();
  await expect(page.locator("#erreur-equipe")).toHaveText("Cette adresse est déjà dans l'équipe.");

  await page.getByLabel("Rôle de Lou").selectOption("admin");
  await expect.poll(() => supabase.membres.find((m) => m.nom === "Lou")?.role).toBe("admin");

  await page.getByRole("button", { name: "Retirer Lou de l'équipe" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Retirer" }).click();
  await expect(page.locator(".membre")).toHaveCount(2);
  expect(supabase.membres.map((m) => m.nom)).toEqual(["Animatrice", "Zoé"]);

  // Pas de quoi se retirer ni se rétrograder soi-même.
  await expect(page.getByLabel("Rôle de Animatrice")).toHaveCount(0);
});

test("la base refuse de rétrograder la dernière admin : le rôle revient", async ({
  page,
  context,
}) => {
  const supabase = await fauxSupabase(context, QUELQUES, [
    ...EQUIPE_DE_DEUX,
    membre("autre@exemple.fr", { nom: "Autre" }),
  ]);
  await entrer(page);
  await page.goto("/coulisses/#equipe");
  // Pendant ce temps, l'autre admin a été rétrogradée ailleurs : la base refuse.
  supabase.refusAuProchainRole = "PT409";
  await page.getByLabel("Rôle de Autre").selectOption("editeur");
  await expect(page.locator("#erreur-equipe")).toHaveText(
    "Il faut garder au moins une admin dans l'équipe.",
  );
  await expect(page.getByLabel("Rôle de Autre")).toHaveValue("admin");
  expect(supabase.membres[2].role).toBe("admin");
});

test("un éditeur voit l'équipe mais ne la gère pas", async ({ page, context }) => {
  await fauxSupabase(context, QUELQUES, EQUIPE_DE_DEUX);
  await entrer(page, EDITRICE);
  await expect(page.locator("#compte-nom")).toHaveText("Zoé");
  await menu(page).getByRole("link", { name: "Équipe" }).click();
  await expect(page.locator(".membre")).toHaveCount(2);
  await expect(page.locator("#form-membre")).toBeHidden();
  await expect(page.getByRole("combobox")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Retirer/ })).toHaveCount(0);
  await expect(page.locator("#equipe-intro")).toContainText("demande à une admin");
});

test("chacun change son nom d'affichage et son adresse", async ({ page, context }) => {
  const supabase = await fauxSupabase(context, QUELQUES, EQUIPE_DE_DEUX);
  await entrer(page, EDITRICE);
  await ouvrirCompte(page);
  await page.getByRole("link", { name: "Mon profil" }).click();
  await expect(page.getByText("Ton rôle : Éditeur")).toBeVisible();

  const nom = page.locator("#form-nom");
  // Retour sur l'onglet en pleine saisie : Supabase redit « connectée », la saisie reste.
  await nom.getByLabel("Nom d'affichage").fill("En cours");
  const requetes = supabase.lectures;
  await page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
  await expect.poll(() => supabase.lectures).toBeGreaterThan(requetes);
  await expect(nom.getByLabel("Nom d'affichage")).toHaveValue("En cours");
  await nom.getByLabel("Nom d'affichage").fill("  Zoé B.  ");
  await nom.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.locator("#etat-nom")).toHaveText("C'est enregistré.");
  await expect(page.locator("#compte-nom")).toHaveText("Zoé B.");
  expect(supabase.membres[1].nom).toBe("Zoé B.");

  const adresse = page.locator("#form-adresse");
  await adresse.getByLabel("Adresse e-mail").fill(EQUIPE);
  await adresse.getByRole("button", { name: "Changer d'adresse" }).click();
  await expect(page.locator("#etat-adresse")).toHaveText(
    "Cette adresse est déjà utilisée par un autre compte.",
  );

  await adresse.getByLabel("Adresse e-mail").fill("Zoe.B@Exemple.fr");
  await adresse.getByRole("button", { name: "Changer d'adresse" }).click();
  await expect(page.locator("#etat-adresse")).toContainText(
    "clique sur le lien envoyé à zoe.b@exemple.fr",
  );
  expect(supabase.changementsAdresse).toEqual([
    { email: "zoe.b@exemple.fr", retour: new URL("/coulisses/", page.url()).href },
  ]);
});

test("temps réel : arrivées, changements et suppressions des autres, avec un encart", async ({
  page,
  context,
}) => {
  const supabase = await fauxSupabase(context, QUELQUES);
  await entrer(page);
  await expect(page.locator(".carte")).toHaveCount(4);
  await expect.poll(() => supabase.direct.abonnees()).toBe(1);

  // Un nouvel envoi de deux anecdotes : en tête de liste, avec « Nouveau ».
  supabase.direct.ajouter(
    ligne(10, { theme: "dates", texte: "Arrivée en direct", il_y_a: 0 }),
    ligne(11, { theme: "voisins", texte: "Et une deuxième", il_y_a: 0.01 }),
  );
  await expect(page.locator(".carte").first()).toContainText("Arrivée en direct");
  await expect(carte(page, "Arrivée en direct").locator(".carte-encart")).toHaveText("Nouveau");
  await expect(carte(page, "Et une deuxième").locator(".carte-encart")).toHaveText("Nouveau");
  await expect(page.locator("#compte-resultats")).toHaveText("6 anecdotes");
  await expect(page.locator(".chiffre").first()).toContainText("6");
  await expect(page.locator("#annonce-temps-reel")).toHaveText("2 nouvelles anecdotes");

  // Une autre personne change un statut et une note : la carte suit, avec « Modifiée ».
  const chat = carte(page, "Il est parti avec mon chat");
  supabase.direct.modifier(QUELQUES[0].id, {
    statut: "retenue",
    note: "À lire vendredi",
    modifie_le: new Date().toISOString(),
    modifie_par: "Zoé",
  });
  await expect(chat).toHaveAttribute("data-statut", "retenue");
  await expect(chat.locator(".carte-encart")).toHaveText("Modifiée");
  await expect(chat.locator(".carte-modif")).toHaveText("Modifiée par Zoé");
  await expect(chat.locator("textarea")).toHaveValue("À lire vendredi");

  // Mes propres changements reviennent aussi par le temps réel : pas d'encart pour eux.
  const batterie = carte(page, "Batterie à 3h du matin");
  await batterie.getByRole("button", { name: "Écartée" }).click();
  await expect(batterie).toHaveAttribute("data-statut", "ecartee");
  await expect(batterie.locator(".carte-modif")).toHaveText("Modifiée par animatrice");
  await page.waitForTimeout(300);
  await expect(batterie.locator(".carte-encart")).toHaveCount(0);

  // Une autre personne supprime : la carte s'en va.
  supabase.direct.supprimer(QUELQUES[1].id);
  await expect(carte(page, "Il est venu avec sa mère")).toHaveCount(0);
  await expect(page.locator("#compte-resultats")).toHaveText("5 anecdotes");

  // L'encart s'efface tout seul.
  await expect(chat.locator(".carte-encart")).toHaveCount(0, { timeout: 10_000 });
});

test("temps réel : une arrivée hors des filtres en cours ne s'affiche pas", async ({
  page,
  context,
}) => {
  const supabase = await fauxSupabase(context, QUELQUES);
  await entrer(page);
  await page.locator(".puce", { hasText: "Les exs de la muerte" }).click();
  await expect(page.locator(".carte")).toHaveCount(2);
  await expect.poll(() => supabase.direct.abonnees()).toBe(1);

  supabase.direct.ajouter(
    ligne(20, { theme: "dates", texte: "Pas un ex", il_y_a: 0 }),
    ligne(21, { theme: "ex", texte: "Un ex de plus", il_y_a: 0 }),
  );
  await expect(carte(page, "Un ex de plus").locator(".carte-encart")).toHaveText("Nouveau");
  await expect(carte(page, "Pas un ex")).toHaveCount(0);
  await expect(page.locator("#compte-resultats")).toHaveText("3 anecdotes");
});

test("temps réel : la sortie coupe l'abonnement", async ({ page, context }) => {
  const supabase = await fauxSupabase(context, QUELQUES);
  await entrer(page);
  await expect.poll(() => supabase.direct.abonnees()).toBe(1);
  await ouvrirCompte(page);
  await page.getByRole("button", { name: "Déconnexion" }).click();
  await expect.poll(() => supabase.direct.abonnees()).toBe(0);
});

test("temps réel, onglet en arrière-plan : pastille sur l'icône et nombre dans le titre", async ({
  page,
  context,
}) => {
  const supabase = await fauxSupabase(context, QUELQUES);
  await entrer(page);
  await expect(page.locator(".carte")).toHaveCount(4);
  await expect.poll(() => supabase.direct.abonnees()).toBe(1);
  const titre = await page.title();
  const icone = page.locator('link[rel="icon"]');
  await expect(icone).toHaveAttribute("href", "/favicon.png");

  // L'onglet passe en arrière-plan.
  const cacher = (cache: boolean) =>
    page.evaluate((cache) => {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => cache });
      Object.defineProperty(document, "visibilityState", {
        configurable: true,
        get: () => (cache ? "hidden" : "visible"),
      });
      document.dispatchEvent(new Event("visibilitychange"));
    }, cache);
  await cacher(true);

  supabase.direct.ajouter(
    ligne(30, { texte: "Pendant ton absence", il_y_a: 0 }),
    ligne(31, { texte: "Et encore une", il_y_a: 0.01 }),
  );
  await expect(page).toHaveTitle(`(2) ${titre}`);
  await expect(icone).toHaveAttribute("href", /^data:image\/png/);
  // Les cartes sont déjà là, mais l'encart attend qu'on revienne pour être vu.
  await expect(carte(page, "Pendant ton absence")).toBeAttached();
  await expect(page.locator(".carte-encart")).toHaveCount(0);

  // Retour sur l'onglet : tout s'efface, les encarts « Nouveau » apparaissent.
  await cacher(false);
  await expect(page).toHaveTitle(titre);
  await expect(icone).toHaveAttribute("href", "/favicon.png");
  await expect(carte(page, "Pendant ton absence").locator(".carte-encart")).toHaveText("Nouveau");
  await expect(carte(page, "Et encore une").locator(".carte-encart")).toHaveText("Nouveau");
});
