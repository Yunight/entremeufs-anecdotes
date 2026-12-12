import type { Page } from "@playwright/test";
import { attendreRienQuiDeborde, EXS, expect, ouvrir, test } from "./outils.ts";

const OUVERTURE_MS = 4000;

test("sans ?bd, la modale ne s'ouvre pas", async ({ page }) => {
  await page.goto("./");
  await page.waitForTimeout(2500);
  await expect(page.locator("#bd")).not.toHaveAttribute("open");
});

test("avec ?bd, la modale tient dans l'écran et ses boutons sont atteignables", async ({
  page,
}) => {
  await page.goto("./?bd");
  const bd = page.locator("#bd");
  await expect(bd).toHaveAttribute("open", "", { timeout: OUVERTURE_MS });
  await expect(page.locator("#bd-reserver")).toBeFocused();
  await attendreRienQuiDeborde(page);

  // Les dessins qui dépassent en haut restent visibles.
  const ecran = page.viewportSize()!;
  for (const dessin of await bd.locator(".bd-dessins img").all()) {
    const boite = (await dessin.boundingBox())!;
    expect(boite.y, "dessin coupé en haut").toBeGreaterThanOrEqual(0);
  }
  const boite = (await bd.locator(".bd-boite").boundingBox())!;
  expect(boite.x).toBeGreaterThanOrEqual(0);
  expect(boite.x + boite.width).toBeLessThanOrEqual(ecran.width);

  // Sur un petit écran, on peut faire défiler jusqu'aux boutons.
  for (const bouton of [
    page.locator("#bd-reserver"),
    bd.getByRole("button", { name: "Plus tard" }),
  ]) {
    await bouton.scrollIntoViewIfNeeded();
    await expect(bouton).toBeInViewport({ ratio: 1 });
  }
});

test("« Je réserve » ouvre la réservation dans un nouvel onglet et ferme la modale", async ({
  page,
  context,
}) => {
  await page.goto("./?bd");
  await expect(page.locator("#bd")).toHaveAttribute("open", "", { timeout: OUVERTURE_MS });
  const lien = page.locator("#bd-reserver");
  await expect(lien).toHaveAttribute("target", "_blank");
  await expect(lien).toHaveAttribute("rel", /noopener/);

  const [onglet] = await Promise.all([context.waitForEvent("page"), lien.click()]);
  await onglet.waitForLoadState();
  expect(onglet.url()).toMatch(/^https:\/\/books\.google\.fr\//);
  await expect(page.locator("#bd")).not.toHaveAttribute("open");
});

for (const [facon, fermer] of [
  [
    "« Plus tard »",
    (p: Page) => p.locator("#bd").getByRole("button", { name: "Plus tard" }).click(),
  ],
  ["Échap", (p: Page) => p.keyboard.press("Escape")],
] as const) {
  test(`${facon} ferme la modale`, async ({ page }) => {
    await page.goto("./?bd");
    await expect(page.locator("#bd")).toHaveAttribute("open", "", { timeout: OUVERTURE_MS });
    await fermer(page);
    await expect(page.locator("#bd")).not.toHaveAttribute("open");
    // La page est de nouveau utilisable.
    const { champ } = await ouvrir(page, EXS);
    await champ.fill("ok");
    await expect(champ).toHaveValue("ok");
  });
}

test("la modale ne s'ouvre pas sur quelqu'un qui écrit déjà", async ({ page }) => {
  await page.goto("./?bd");
  const { champ } = await ouvrir(page, EXS);
  await champ.click();
  await page.keyboard.type("je commence");
  await page.waitForTimeout(2500);
  await expect(page.locator("#bd")).not.toHaveAttribute("open");
  await expect(champ).toBeFocused();
});

test("une fois par jour au plus : pas au rechargement, de nouveau le lendemain", async ({
  page,
}) => {
  const bd = page.locator("#bd");
  await page.clock.setFixedTime(new Date(2026, 11, 20, 9, 0));
  await page.goto("./?bd");
  await expect(bd).toHaveAttribute("open", "", { timeout: OUVERTURE_MS });
  await page.reload();
  await page.waitForTimeout(2500);
  await expect(bd, "déjà vue aujourd'hui, même sans l'avoir fermée").not.toHaveAttribute("open");

  await page.clock.setFixedTime(new Date(2026, 11, 20, 23, 50));
  await page.reload();
  await page.waitForTimeout(2500);
  await expect(bd).not.toHaveAttribute("open");

  await page.clock.setFixedTime(new Date(2026, 11, 21, 8, 0));
  await page.reload();
  await expect(bd).toHaveAttribute("open", "", { timeout: OUVERTURE_MS });
});

test("après « Je réserve », elle ne revient plus", async ({ page, context }) => {
  const bd = page.locator("#bd");
  await page.clock.setFixedTime(new Date(2026, 11, 20, 9, 0));
  await page.goto("./?bd");
  await expect(bd).toHaveAttribute("open", "", { timeout: OUVERTURE_MS });
  await Promise.all([context.waitForEvent("page"), page.locator("#bd-reserver").click()]);

  await page.clock.setFixedTime(new Date(2026, 11, 25, 9, 0));
  await page.reload();
  await page.waitForTimeout(2500);
  await expect(bd).not.toHaveAttribute("open");
});
