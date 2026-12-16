import { couperApi, DATES, expect, EXS, ouvrir, test, theme } from "./outils.ts";

test("envoyer sans rien écrire : le message apparaît sous le champ, rien ne part", async ({
  page,
  envois,
}) => {
  await page.goto("./");
  await page.locator("#envoyer").click();
  const { champ, erreur } = theme(page, EXS);
  await expect(erreur).toHaveText("Écris au moins une anecdote avant d'envoyer.");
  await expect(champ).toBeFocused();
  await expect(champ).toHaveAttribute("aria-invalid", "true");
  expect(envois).toHaveLength(0);

  // Le message disparaît dès qu'on écrit.
  await champ.fill("x");
  await expect(erreur).toBeEmpty();
});

test("envoyer deux anecdotes : un seul envoi, le merci, puis tout est vidé", async ({
  page,
  envois,
}) => {
  await page.goto("./");
  await (await ouvrir(page, EXS)).champ.fill("  Il a gardé mon chat  \n");
  await (await ouvrir(page, DATES)).champ.fill("Il est venu avec sa mère 💀");
  await expect(page.locator("#envoyer")).toHaveText("Balancer mes 2 anecdotes");
  await page.locator("#envoyer").click();

  await expect(page.locator("#merci")).toBeVisible();
  await expect(page.locator("#formulaire")).toBeHidden();
  expect(envois).toHaveLength(1);
  const [corps] = envois;
  expect([...corps.keys()]).toEqual(["ex", "dates"]);
  expect([...corps.values()]).toEqual(["Il a gardé mon chat", "Il est venu avec sa mère 💀"]);

  // Plus rien sur l'appareil.
  await page.reload();
  await expect(theme(page, EXS).champ).toHaveValue("");
  await expect(theme(page, DATES).champ).toHaveValue("");

  await page.goto("./");
  await (await ouvrir(page, EXS)).champ.fill("une autre");
  await page.locator("#envoyer").click();
  await page.locator("#encore").click();
  await expect(page.locator("#formulaire")).toBeVisible();
  await expect(theme(page, EXS).champ).toHaveValue("");

  // Les deux envois portent le même identifiant anonyme : celui de l'appareil, rien d'autre.
  expect(envois.auteurs).toHaveLength(2);
  expect(envois.auteurs[0]).toMatch(
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
  );
  expect(envois.auteurs[1]).toBe(envois.auteurs[0]);
});

test("deux appareils, deux identifiants anonymes", async ({ browser }) => {
  const auteurs: unknown[] = [];
  for (let i = 0; i < 2; i++) {
    const context = await browser.newContext();
    const envois = await couperApi(context);
    const page = await context.newPage();
    await page.goto("./");
    await (await ouvrir(page, EXS)).champ.fill("Une histoire");
    await page.locator("#envoyer").click();
    await expect(page.locator("#merci")).toBeVisible();
    auteurs.push(...envois.auteurs);
    await context.close();
  }
  expect(auteurs).toHaveLength(2);
  expect(auteurs[0]).not.toBe(auteurs[1]);
});

test("panne réseau : le message d'erreur, et le texte est toujours là", async ({
  page,
  context,
}) => {
  await context.route("**/api/anecdotes", (route) => route.abort("internetdisconnected"));
  await page.goto("./");
  const { champ } = await ouvrir(page, EXS);
  await champ.fill("Mon anecdote précieuse");
  await page.locator("#envoyer").click();

  await expect(page.locator("#erreur")).toContainText("Vérifie ta connexion");
  await expect(champ).toHaveValue("Mon anecdote précieuse");
  await expect(page.locator("#envoyer")).toBeEnabled();
  await expect(page.locator("#envoyer")).toHaveText("Balancer mon anecdote");
  await expect(page.locator("#merci")).toBeHidden();
});

test("piège à robots rempli : rien ne part, et on peut réessayer", async ({ page, envois }) => {
  await page.goto("./");
  const { champ } = await ouvrir(page, EXS);
  await champ.fill("anecdote");
  await page
    .locator("#piege")
    .evaluate((el: HTMLInputElement) => (el.value = "https://spam.example"));
  await page.locator("#envoyer").click();
  await expect(page.locator("#erreur")).toContainText("Ça n'est pas parti");
  expect(envois).toHaveLength(0);

  await page.locator("#envoyer").click();
  await expect(page.locator("#merci")).toBeVisible();
  expect(envois).toHaveLength(1);
});

test("le brouillon revient après avoir quitté la page, thème ouvert", async ({ page }) => {
  await page.goto("./");
  const { champ } = await ouvrir(page, DATES);
  await champ.fill("Je reviens finir plus tard");
  await page.reload();
  await expect(theme(page, DATES).champ).toBeVisible();
  await expect(theme(page, DATES).champ).toHaveValue("Je reviens finir plus tard");
  await expect(theme(page, DATES).details.locator(".theme-ecrit")).toBeVisible();
});

test("« Tout effacer » demande confirmation", async ({ page }) => {
  await page.goto("./");
  const { champ } = await ouvrir(page, EXS);
  await champ.fill("à garder");

  await page.locator("#effacer").click();
  // Le focus va sur le choix sans risque, même quand les animations sont réduites.
  await expect(page.getByRole("button", { name: "Garder" })).toBeFocused();
  await page.getByRole("button", { name: "Garder" }).click();
  await expect(champ).toHaveValue("à garder");

  await page.locator("#effacer").click();
  await page.locator("#confirmer").getByRole("button", { name: "Tout effacer" }).click();
  await expect(champ).toHaveValue("");
  await page.reload();
  await expect(theme(page, EXS).champ).toHaveValue("");
});

test("au clavier : ouvrir un thème, écrire, envoyer", async ({ page, envois, isMobile }) => {
  test.skip(isMobile, "pas de clavier physique au téléphone");
  await page.goto("./");
  const { titre, champ } = theme(page, DATES);
  await titre.focus();
  await page.keyboard.press("Enter");
  await expect(champ).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(champ).toBeFocused();
  await page.keyboard.type("tapé au clavier");
  await page.locator("#envoyer").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#merci")).toBeFocused();
  expect(envois).toHaveLength(1);
});

test("toucher un sticker ouvre son thème", async ({ page }) => {
  await page.goto("./");
  const sticker = page.locator(".sticker").first();
  const slug = await sticker.getAttribute("data-theme-cible");
  const cible = page.locator(`#themes details[data-slug="${slug}"]`);
  await sticker.click();
  await expect(cible.locator("textarea")).toBeVisible();
  await expect(cible.locator("summary")).toBeInViewport();
});

test("refus du serveur (trop d'envois) : son message, et le texte est toujours là", async ({
  page,
  context,
}) => {
  await context.route("**/api/anecdotes", (route) =>
    route.fulfill({
      status: 429,
      json: { erreur: "Doucement ma puce, réessaie dans 10 minutes." },
    }),
  );
  await page.goto("./");
  const { champ } = await ouvrir(page, EXS);
  await champ.fill("Mon anecdote");
  await page.locator("#envoyer").click();
  await expect(page.locator("#erreur")).toHaveText("Doucement ma puce, réessaie dans 10 minutes.");
  await expect(champ).toHaveValue("Mon anecdote");
});

test("la page publique charge Vercel Web Analytics", async ({ page }) => {
  await page.goto("./");
  await expect.poll(() => page.evaluate(() => "__analytics" in window)).toBe(true);
});
