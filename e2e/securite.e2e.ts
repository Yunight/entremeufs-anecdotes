import { DATES, ESPION, expect, EXS, ouvrir, test } from "./outils.ts";

test("la politique de sécurité (CSP) est dans la page", async ({ page }) => {
  await page.goto("./");
  const csp = await page
    .locator('meta[http-equiv="Content-Security-Policy"]')
    .getAttribute("content");
  expect(csp).toContain("default-src 'none'");
  expect(csp).toContain("connect-src 'self';");
});

test("le script écrit dans la page est bien autorisé par la CSP", async ({ page, isMobile }) => {
  test.skip(isMobile, "il n'ouvre le premier thème que sur ordinateur");
  await page.goto("./");
  await expect(page.locator("#themes details").first()).toHaveAttribute("open", "");
});

test("la page ne peut rien envoyer ailleurs qu'à notre API", async ({ page }) => {
  await page.goto("./");
  // C'est bien la CSP qui bloque (et pas seulement l'autre site qui refuse).
  const regle = await page.evaluate(async (espion) => {
    const violation = new Promise<string>((resolve) =>
      document.addEventListener("securitypolicyviolation", (e) => resolve(e.effectiveDirective)),
    );
    await fetch(espion, { method: "POST", body: "anecdote" }).catch(() => {});
    return violation;
  }, ESPION);
  expect(regle).toBe("connect-src");
});

test("ni traceur ni service tiers : seul le site est contacté", async ({ page, envois }) => {
  const hotes = new Set<string>();
  page.on("request", (requete) => hotes.add(new URL(requete.url()).host));
  await page.goto("./?bd");
  await page.locator("#bd").getByRole("button", { name: "Plus tard" }).click({ timeout: 4000 });
  await (await ouvrir(page, EXS)).champ.fill("anecdote");
  await (await ouvrir(page, DATES)).champ.fill("autre");
  await page.locator("#envoyer").click();
  await expect(page.locator("#merci")).toBeVisible();
  expect(envois).toHaveLength(1);
  expect([...hotes]).toEqual(["localhost:4173"]);
});

test("après l'envoi, l'anecdote ne reste ni dans l'adresse ni sur l'appareil", async ({ page }) => {
  await page.goto("./");
  await (await ouvrir(page, EXS)).champ.fill("Mon secret très gênant");
  await page.locator("#envoyer").click();
  await expect(page.locator("#merci")).toBeVisible();
  expect(page.url()).not.toContain("secret");
  const stockage = await page.evaluate(() =>
    Array.from({ length: localStorage.length }, (_, i) =>
      localStorage.getItem(localStorage.key(i) ?? ""),
    ).join(),
  );
  expect(stockage).not.toContain("secret");
});

test("les liens qui ouvrent un nouvel onglet ne donnent pas la main sur la page", async ({
  page,
}) => {
  await page.goto("./");
  for (const lien of await page.locator('a[target="_blank"]').all()) {
    await expect(lien).toHaveAttribute("rel", /noopener/);
  }
});
