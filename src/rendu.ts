/** HTML des thèmes et des stickers, écrit dans la page à la construction (voir `vite.config.ts`). */
import { TEXTE_MAX } from "./limites.ts";
import { type Theme, themes } from "./themes.ts";

function image({ dessin }: Theme): string {
  return `/src/dessins/${dessin}.webp`;
}

function afficherTheme(theme: Theme, i: number): string {
  const { slug, titre, sousTitre, invite, mouvement } = theme;
  return `
    <details class="theme collapse collapse-plus" name="theme" data-mouvement="${mouvement}">
      <summary class="theme-titre collapse-title">
        <img class="theme-vignette" src="${image(theme)}" alt="" loading="lazy" />
        <span id="titre-${i}">${titre}</span>
        <span class="theme-ecrit badge badge-neutral">Écrit</span>
      </summary>
      <div class="theme-contenu collapse-content">
        <img class="theme-dessin" src="${image(theme)}" alt="" loading="lazy" />
        <div>
          ${sousTitre ? `<p class="theme-sous-titre" id="sous-titre-${i}">${sousTitre}</p>` : ""}
          <textarea
            class="textarea textarea-lg w-full"
            name="${slug}"
            rows="5"
            maxlength="${TEXTE_MAX}"
            placeholder="${invite}"
            aria-labelledby="titre-${i}"
            aria-describedby="${sousTitre ? `sous-titre-${i} ` : ""}erreur-${i}"
          ></textarea>
          <p class="theme-erreur" id="erreur-${i}"></p>
        </div>
      </div>
    </details>`;
}

/** Dessins collés autour du logo : place, inclinaison, largeur sur mobile (--m) et ordinateur (--d). */
const STICKERS = [
  { theme: 7, style: "left:3%; top:5%; --angle:-8deg; --m:23%; --d:36%" },
  { theme: 3, style: "right:3%; top:5%; --angle:7deg; --m:20%; --d:32%" },
  { theme: 8, style: "left:2%; bottom:4%; --angle:6deg; --m:18%; --d:30%" },
  { theme: 6, style: "right:6%; bottom:4%; --angle:-6deg; --m:14%; --d:18%" },
];

export const themesHtml = themes.map(afficherTheme).join("");

/** Un raccourci à la souris ou au doigt. Au clavier, la liste juste en dessous suffit. */
export const stickersHtml = STICKERS.map(
  ({ theme, style }, i) => `
    <span class="sticker" data-theme-cible="${theme}" tabindex="-1" style="${style}; --i:${i}"
      ><span class="block"><img src="${image(themes[theme])}" alt="" loading="lazy" /></span
    ></span>`,
).join("");
