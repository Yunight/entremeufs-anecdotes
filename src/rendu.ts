/**
 * HTML des thèmes et des stickers. Écrit dans la page à la construction (voir `vite.config.ts`),
 * puis réécrit par la page si les thèmes ont changé depuis les coulisses (voir `src/main.ts`).
 */
import { TEXTE_MAX } from "./limites.ts";
import type { Theme } from "./themes.ts";

/** Adresse de l'image d'un dessin : elle diffère à la construction et dans le navigateur. */
export type Images = (dessin: string) => string;

const ENTITES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

/** Les textes viennent de la base : rien n'y est pris pour du HTML. */
export function echapper(texte: string): string {
  return texte.replace(/[&<>"']/g, (signe) => ENTITES[signe] ?? signe);
}

function afficherTheme(theme: Theme, i: number, image: Images): string {
  const { slug, titre, sousTitre, invite, mouvement } = theme;
  const src = echapper(image(theme.dessin));
  return `
    <details class="theme collapse collapse-plus" name="theme" data-slug="${echapper(slug)}" data-mouvement="${echapper(mouvement)}">
      <summary class="theme-titre collapse-title">
        <img class="theme-vignette" src="${src}" alt="" loading="lazy" />
        <span id="titre-${i}">${echapper(titre)}</span>
        <span class="theme-ecrit badge badge-neutral">Écrit</span>
      </summary>
      <div class="theme-contenu collapse-content">
        <img class="theme-dessin" src="${src}" alt="" loading="lazy" />
        <div>
          ${sousTitre ? `<p class="theme-sous-titre" id="sous-titre-${i}">${echapper(sousTitre)}</p>` : ""}
          <textarea
            class="textarea textarea-lg w-full"
            name="${echapper(slug)}"
            rows="5"
            maxlength="${TEXTE_MAX}"
            placeholder="${echapper(invite)}"
            aria-labelledby="titre-${i}"
            aria-describedby="${sousTitre ? `sous-titre-${i} ` : ""}erreur-${i}"
          ></textarea>
          <p class="theme-erreur" id="erreur-${i}"></p>
        </div>
      </div>
    </details>`;
}

/**
 * Dessins collés autour du logo : thème, place, inclinaison, largeur sur mobile (--m) et ordinateur
 * (--d). Un thème masqué ou supprimé depuis les coulisses perd son sticker.
 */
const STICKERS = [
  { theme: "trompe", style: "left:3%; top:5%; --angle:-8deg; --m:23%; --d:36%" },
  { theme: "mariages", style: "right:3%; top:5%; --angle:7deg; --m:20%; --d:32%" },
  { theme: "voyage", style: "left:2%; bottom:4%; --angle:6deg; --m:18%; --d:30%" },
  { theme: "amities", style: "right:6%; bottom:4%; --angle:-6deg; --m:14%; --d:18%" },
];

export function themesHtml(themes: Theme[], image: Images): string {
  return themes.map((theme, i) => afficherTheme(theme, i, image)).join("");
}

/** Un raccourci à la souris ou au doigt. Au clavier, la liste juste en dessous suffit. */
export function stickersHtml(themes: Theme[], image: Images): string {
  return STICKERS.flatMap(({ theme: slug, style }, i) => {
    const theme = themes.find((t) => t.slug === slug);
    if (!theme) return [];
    return `
    <span class="sticker" data-theme-cible="${slug}" tabindex="-1" style="${style}; --i:${i}"
      ><span class="block"><img src="${echapper(image(theme.dessin))}" alt="" loading="lazy" /></span
    ></span>`;
  }).join("");
}
