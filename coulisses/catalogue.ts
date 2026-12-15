/**
 * Les thèmes, tels que la base les range : visibles ou masqués (les anecdotes d'un thème masqué
 * restent). Avant lecture, ceux écrits dans le code.
 */
import { depuisLigne, DESSINS, type Theme, themes } from "../src/themes.ts";

export type ThemeComplet = Theme & { ordre: number; actif: boolean };

let catalogue: ThemeComplet[] = themes.map((theme, i) => ({ ...theme, ordre: i + 1, actif: true }));

export function lesThemes(): readonly ThemeComplet[] {
  return catalogue;
}

/** Remplace le catalogue par les lignes lues dans la base (les lignes abîmées sont ignorées). */
export function remplacerThemes(lignes: readonly unknown[]): void {
  const lus: ThemeComplet[] = [];
  for (const ligne of lignes) {
    const theme = depuisLigne(ligne);
    if (!theme) continue;
    const { ordre, actif } = ligne as { ordre?: unknown; actif?: unknown };
    lus.push({ ...theme, ordre: Number(ordre) || 0, actif: actif !== false });
  }
  catalogue = lus.sort((a, b) => a.ordre - b.ordre || a.slug.localeCompare(b.slug));
}

export function themeDe(slug: string): ThemeComplet | undefined {
  return catalogue.find((theme) => theme.slug === slug);
}

export function titreTheme(slug: string): string {
  return themeDe(slug)?.titre ?? slug;
}

/** Petite image d'un dessin : la vignette des dessins du site, le fichier même sinon. */
export function vignette(dessin: string): string {
  return (DESSINS as readonly string[]).includes(dessin)
    ? new URL(`./vignettes/${dessin}.webp`, import.meta.url).href
    : dessin;
}
