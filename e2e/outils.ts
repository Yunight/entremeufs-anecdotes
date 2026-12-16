import { type BrowserContext, expect, type Page, test as base } from "@playwright/test";
import { themes } from "../src/themes.ts";

/** Adresse qu'un test essaie de contacter pour vérifier que la CSP la bloque. */
export const ESPION = "https://example.com/espion";

/**
 * Ce que la page a posté à l'API pendant le test : thème → texte, un élément par envoi. Dans
 * `auteurs`, l'identifiant anonyme de l'appareil joint à chaque envoi.
 */
export type Envois = URLSearchParams[] & { auteurs: unknown[] };

/**
 * À appeler sur tout nouveau contexte de navigateur : l'API `/api/anecdotes` (fonction Vercel) est
 * imitée, elle répond comme si Supabase avait tout gardé.
 */
export async function couperApi(context: BrowserContext): Promise<Envois> {
  const envois: Envois = Object.assign([], { auteurs: [] });
  await context.route("**/api/anecdotes", async (route) => {
    const { anecdotes, auteur } = route.request().postDataJSON() as {
      anecdotes: { theme: string; texte: string }[];
      auteur?: unknown;
    };
    envois.auteurs.push(auteur);
    envois.push(new URLSearchParams(anecdotes.map(({ theme, texte }) => [theme, texte])));
    await route.fulfill({ status: 201, json: { ok: true } });
  });
  // Les thèmes à jour (`/api/themes`) : par défaut, ceux écrits dans la page.
  await context.route("**/api/themes", (route) => route.fulfill({ json: { themes } }));
  // Vercel Web Analytics : servi par Vercel en ligne, absent du serveur de test. On note le
  // chargement du script (vérifié dans `parcours.e2e.ts`) et on ne compte rien.
  await context.route("**/_vercel/insights/script.js", (route) =>
    route.fulfill({ contentType: "text/javascript", body: "window.__analytics = true;" }),
  );
  await context.route("https://books.google.fr/**", (route) =>
    route.fulfill({ status: 200, contentType: "text/html", body: "<title>BD</title>" }),
  );
  return envois;
}

/**
 * Chaque test :
 * - n'envoie jamais rien à la vraie API ni à Google Livres : les envois sont gardés dans `envois` ;
 * - échoue si la page affiche une erreur JavaScript.
 */
export const test = base.extend<{ envois: Envois }>({
  // Automatique : installé pour chaque test, même s'il ne regarde pas les envois.
  envois: [
    async ({ context }, use) => {
      await use(await couperApi(context));
    },
    { auto: true },
  ],
  page: async ({ page }, use) => {
    const erreurs: string[] = [];
    page.on("pageerror", (erreur) => erreurs.push(erreur.message));
    page.on("console", (message) => {
      const { url } = message.location();
      // Provoqués exprès : pannes et refus de l'API ou du faux Supabase, envoi bloqué par la CSP.
      const attendu =
        url.includes("/api/anecdotes") ||
        url.includes("/api/equipe") ||
        url.includes("/api/themes") ||
        url.startsWith("https://e2e.supabase.co/") ||
        message.text().includes(ESPION);
      if (message.type() === "error" && !attendu) {
        erreurs.push(`${message.text()} ${url}`);
      }
    });
    await use(page);
    expect(erreurs, "erreurs JavaScript dans la page").toEqual([]);
  },
});

export { expect };

/** Index des thèmes utilisés dans les tests (voir `src/themes.ts`). */
export const EXS = 0;
export const DATES = 7;

export function theme(page: Page, index: number) {
  const details = page.locator("#themes details").nth(index);
  return {
    details,
    titre: details.locator("summary"),
    champ: details.locator("textarea"),
    erreur: details.locator(".theme-erreur"),
  };
}

/** Ouvre un thème s'il est fermé (sur ordinateur, le premier est déjà ouvert). */
export async function ouvrir(page: Page, index: number) {
  const t = theme(page, index);
  if (!(await t.details.evaluate((d: HTMLDetailsElement) => d.open))) await t.titre.click();
  await expect(t.champ).toBeVisible();
  return t;
}

/**
 * Rien ne doit sortir de l'écran sur les côtés : la page ne défile qu'en hauteur.
 * Renvoie les éléments fautifs, pour un message d'échec lisible.
 */
export async function debordements(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const largeur = document.documentElement.clientWidth;
    const fautifs: string[] = [];
    if (document.documentElement.scrollWidth > largeur + 1) {
      fautifs.push(`page : ${document.documentElement.scrollWidth}px pour ${largeur}px d'écran`);
    }
    for (const el of document.body.querySelectorAll<HTMLElement>("*")) {
      // Coupés exprès : le panneau rose rogne ses stickers, le piège à robots est hors écran.
      if (el.closest(".affiche, .piege, .pluie, dialog:not([open])")) continue;
      const { left, right, width, height } = el.getBoundingClientRect();
      if (!width || !height) continue;
      if (right > largeur + 1 || left < -1) {
        const nom = el.id
          ? `#${el.id}`
          : `${el.tagName.toLowerCase()}.${[...el.classList].join(".")}`;
        fautifs.push(`${nom} : de ${Math.round(left)} à ${Math.round(right)}px`);
      }
    }
    return fautifs;
  });
}

export async function attendreRienQuiDeborde(page: Page) {
  await expect
    .poll(() => debordements(page), { message: "éléments qui dépassent de l'écran" })
    .toEqual([]);
}
