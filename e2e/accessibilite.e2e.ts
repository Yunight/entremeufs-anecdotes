import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { EQUIPE, fauxSupabase, ligne, retourDuLien } from "./faux-supabase.ts";
import { expect, EXS, ouvrir, test } from "./outils.ts";

/** Vérification automatique d'accessibilité (contrastes, noms des boutons, structure…). */
async function verifier(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    // Piège à robots : caché exprès aux lecteurs d'écran, hors écran.
    .exclude(".piege")
    .analyze();
  const resume = violations.map(
    ({ id, help, nodes }) => `${id} (${help}) : ${nodes.map((n) => n.target.join(" ")).join(", ")}`,
  );
  expect(resume).toEqual([]);
}

// Chaque écran deux fois : de jour, et téléphone en mode sombre (le site a son thème de nuit).
for (const [nom, colorScheme] of [
  ["de jour", "light"],
  ["de nuit", "dark"],
] as const) {
  test.describe(nom, () => {
    test.use({ colorScheme });

    test("la page au chargement", async ({ page }) => {
      await page.goto("./");
      await verifier(page);
    });

    test("un thème ouvert avec son message d'erreur", async ({ page }) => {
      await page.goto("./");
      await ouvrir(page, EXS);
      await page.locator("#envoyer").click();
      await expect(page.locator(".theme-erreur").first()).not.toBeEmpty();
      await verifier(page);
    });

    test("le merci après l'envoi", async ({ page }) => {
      await page.goto("./");
      await (await ouvrir(page, EXS)).champ.fill("anecdote");
      await page.locator("#envoyer").click();
      await expect(page.locator("#merci")).toBeVisible();
      await verifier(page);
    });

    test("la modale de la BD", async ({ page }) => {
      await page.goto("./?bd");
      await expect(page.locator("#bd")).toHaveAttribute("open", "", { timeout: 4000 });
      await verifier(page);
    });

    test("les coulisses : la porte d'entrée", async ({ page, context }) => {
      await fauxSupabase(context);
      await page.goto("/coulisses/");
      await expect(page.getByLabel("Ton adresse e-mail")).toBeVisible();
      await verifier(page);
      // Puis l'écran « lien envoyé ».
      await page.getByLabel("Ton adresse e-mail").fill(EQUIPE);
      await page.getByRole("button", { name: "Recevoir mon lien de connexion" }).click();
      await expect(page.locator("#lien-envoye-texte")).toBeVisible();
      await verifier(page);
    });

    test("les coulisses : le tableau, avec chaque statut", async ({ page, context }) => {
      await fauxSupabase(context, [
        ligne(1, { statut: "nouvelle", favori: true, note: "À garder" }),
        ligne(2, { statut: "retenue", theme: "dates" }),
        ligne(3, { statut: "lue", theme: "voisins" }),
        ligne(4, { statut: "ecartee", theme: "mariages" }),
      ]);
      // Entrée par le lien de l'e-mail (la porte est vérifiée plus haut).
      await page.goto(`/coulisses/${retourDuLien(EQUIPE)}`);
      await expect(page.locator(".carte")).toHaveCount(4);
      await verifier(page);
      // Avec la barre de sélection, un thème choisi et le statut « retenues » filtré.
      await page.locator(".carte-choix").first().check();
      await page.locator(".puce").first().click();
      await expect(page.locator("#selection")).toBeVisible();
      await verifier(page);
    });

    test("les coulisses : l'équipe et le profil", async ({ page, context }) => {
      await fauxSupabase(context, [], [EQUIPE, "editrice@exemple.fr"]);
      await page.goto(`/coulisses/${retourDuLien(EQUIPE)}`);
      await expect(page.locator("#compte-nom")).toHaveText("animatrice");
      await page.getByRole("link", { name: "Équipe" }).click();
      await expect(page.locator(".membre")).toHaveCount(2);
      await verifier(page);
      await page.goto("/coulisses/#profil");
      await expect(page.getByRole("heading", { name: "Mon profil" })).toBeVisible();
      await verifier(page);
    });
  });
}
