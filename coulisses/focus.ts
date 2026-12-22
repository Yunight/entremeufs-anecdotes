/**
 * Le mode focus : un lundi en grand, une anecdote à la fois, pour l'enregistrement. Deux personnes
 * lisent à tour de rôle sur un même portable : texte très gros, réglable, rien qui bouge ni qui
 * sonne, et une seule action qui change l'épisode, après confirmation. L'adresse
 * `#lundis/AAAA-MM-JJ/N` garde la place : recharger la page rouvre la même anecdote.
 */
import { dureeLisible, nomDuJour } from "./calendrier.ts";
import { themeDe, titreTheme, vignette } from "./catalogue.ts";
import type { Anecdote } from "./donnees.ts";
import {
  adresseFocus,
  bornerPlace,
  dansLOrdre,
  lireTaille,
  placeApresChangement,
  tailleSuivante,
  texteRepere,
} from "./lundis-logique.ts";

const CLE_TAILLE = "coulisses:taille-focus";

type Outils = {
  trouver: <T extends HTMLElement>(id: string) => T;
  /** Un message sur la page, quand le mode focus n'a pas pu s'ouvrir ("" l'efface). */
  signaler: (message: string) => void;
  /** Les anecdotes du lundi, dans n'importe quel ordre ; rien si la base ne répond pas. */
  charger: (lundi: string) => Promise<Anecdote[] | undefined>;
  /** Pas lue à l'antenne : elle quitte le lundi, toujours retenue. Vrai si la base l'a pris. */
  remettreEnReserve: (anecdote: Anecdote) => Promise<boolean>;
  demanderConfirmation: (titre: string, texte: string, bouton: string) => Promise<boolean>;
  /** Le mode focus vient de se fermer sur ce lundi. */
  quandFerme: (lundi: string) => void;
};

export type Focus = {
  /** Ouvre (ou met à jour) le mode focus ; déjà ouvert sur ce lundi, l'anecdote à l'écran reste. */
  ouvrir: (lundi: string, place: number) => Promise<void>;
  /** Ferme sans toucher à l'adresse : c'est elle qui a changé. */
  fermer: () => void;
  estOuvert: () => boolean;
};

function lireTailleGardee(): string | null {
  try {
    return localStorage.getItem(CLE_TAILLE);
  } catch {
    return null;
  }
}

export function brancherFocus(outils: Outils): Focus {
  const { trouver } = outils;
  const dialogue = trouver<HTMLDialogElement>("focus");
  const titre = trouver("focus-titre");
  const points = trouver<HTMLOListElement>("focus-points");
  const position = trouver("focus-position");
  const article = trouver("focus-anecdote");
  const dessin = trouver<HTMLImageElement>("focus-dessin");
  const theme = trouver("focus-theme");
  const duree = trouver("focus-duree");
  const note = trouver("focus-note");
  const texte = trouver("focus-texte");
  const precedente = trouver<HTMLButtonElement>("focus-precedente");
  const suivante = trouver<HTMLButtonElement>("focus-suivante");
  const pleinEcran = trouver<HTMLButtonElement>("focus-plein-ecran");
  const erreur = trouver("focus-erreur");

  let lundi: string | undefined;
  let anecdotes: Anecdote[] = [];
  let place = 1;
  /** Chaque ouverture ou fermeture : une lecture de la base arrivée trop tard est ignorée. */
  let generation = 0;
  /** Fermé par `fermer()` (l'adresse a déjà changé) plutôt que par ✕ ou Échap. */
  let parLeCode = false;
  let verrou: WakeLockSentinel | undefined;
  /** Le dernier essai d'ouverture a échoué : son message est sur la page. */
  let echec = false;
  let taille = lireTaille(lireTailleGardee());

  function appliquerTaille(nouvelle: number): void {
    taille = nouvelle;
    dialogue.style.setProperty("--taille-focus", `${taille}px`);
    try {
      localStorage.setItem(CLE_TAILLE, String(taille));
    } catch {
      // Navigation privée sans stockage : la taille vaut pour cette fois.
    }
  }
  dialogue.style.setProperty("--taille-focus", `${taille}px`);

  function dessiner(): void {
    const anecdote = anecdotes[place - 1];
    if (!lundi || !anecdote) return;
    titre.textContent = nomDuJour(lundi);
    points.replaceChildren(
      ...anecdotes.map((_, i) => {
        const item = document.createElement("li");
        const aller = document.createElement("button");
        aller.type = "button";
        aller.className = `btn btn-xs btn-circle ${i + 1 === place ? "btn-neutral" : "btn-ghost"}`;
        aller.textContent = String(i + 1);
        aller.ariaLabel = `Aller à l'anecdote ${i + 1}`;
        if (i + 1 === place) aller.ariaCurrent = "true";
        aller.addEventListener("click", () => allerA(i + 1));
        item.append(aller);
        return item;
      }),
    );
    const restants = anecdotes.slice(place - 1).reduce((total, a) => total + (a.mots ?? 0), 0);
    position.textContent = texteRepere(place, anecdotes.length, restants);
    const leTheme = themeDe(anecdote.theme);
    dessin.hidden = !leTheme;
    if (leTheme) dessin.src = vignette(leTheme.dessin);
    theme.textContent = titreTheme(anecdote.theme);
    duree.textContent = dureeLisible(anecdote.mots);
    note.hidden = !anecdote.note;
    note.textContent = anecdote.note ? `Note : ${anecdote.note}` : "";
    texte.textContent = anecdote.texte;
    precedente.disabled = place === 1;
    suivante.disabled = place === anecdotes.length;
    // L'adresse suit, sans ajouter d'étape à « Précédent » du navigateur.
    history.replaceState(history.state, "", `#${adresseFocus(lundi, place)}`);
  }

  function prevenir(message: string): void {
    erreur.textContent = message;
    erreur.hidden = message === "";
  }

  /** Une autre anecdote : en haut de son texte, que Espace et ↓ font défiler. */
  function allerA(nouvelle: number): void {
    prevenir("");
    place = bornerPlace(nouvelle, anecdotes.length);
    dessiner();
    article.scrollTop = 0;
    article.focus({ preventScroll: true });
  }

  async function garderEveille(): Promise<void> {
    if (!("wakeLock" in navigator) || document.visibilityState !== "visible") return;
    try {
      const obtenu = await navigator.wakeLock.request("screen");
      if (dialogue.open) verrou = obtenu;
      else void obtenu.release().catch(() => {});
    } catch {
      // Refusé (batterie faible, navigateur) : l'écran se mettra en veille comme d'habitude.
    }
  }

  function relacher(): void {
    void verrou?.release().catch(() => {});
    verrou = undefined;
  }

  async function ouvrir(nouveau: string, voulue: number): Promise<void> {
    const numero = ++generation;
    const liste = await outils.charger(nouveau);
    if (numero !== generation) return;
    if (!liste) {
      // Déjà ouvert, on garde ce qu'on lit ; fermé, on le dit au lieu de ne rien faire.
      if (!dialogue.open) {
        echec = true;
        outils.signaler("Impossible d'ouvrir ce lundi en grand. Réessaie.");
      }
      return;
    }
    const ordre = dansLOrdre(liste);
    if (ordre.length === 0) {
      fermer();
      history.replaceState(null, "", "#lundis");
      return;
    }
    const avant = anecdotes[place - 1]?.id;
    if (dialogue.open && lundi === nouveau && avant) {
      place = placeApresChangement(
        anecdotes.map((a) => a.id),
        avant,
        ordre.map((a) => a.id),
      );
      anecdotes = ordre;
    } else {
      lundi = nouveau;
      anecdotes = ordre;
      place = bornerPlace(voulue, ordre.length);
    }
    dessiner();
    if (anecdotes[place - 1].id !== avant) article.scrollTop = 0;
    if (!dialogue.open) {
      if (echec) outils.signaler("");
      echec = false;
      prevenir("");
      dialogue.showModal();
      article.focus({ preventScroll: true });
      void garderEveille();
    }
  }

  function fermer(): void {
    generation++;
    if (!dialogue.open) return;
    parLeCode = true;
    dialogue.close();
  }

  dialogue.addEventListener("close", () => {
    generation++;
    relacher();
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    if (!parLeCode) {
      // Ouvert d'un clic : on revient à l'étape d'avant ; ouvert par un lien, on la remplace.
      if (history.state?.focus) history.back();
      else history.replaceState(null, "", "#lundis");
    }
    parLeCode = false;
    if (lundi) outils.quandFerme(lundi);
  });

  trouver("focus-fermer").addEventListener("click", () => dialogue.close());
  precedente.addEventListener("click", () => allerA(place - 1));
  suivante.addEventListener("click", () => allerA(place + 1));
  const regler = (sens: 1 | -1) => (evenement: MouseEvent) => {
    appliquerTaille(tailleSuivante(taille, sens));
    // À la souris, le texte reprend la main : Espace le fait défiler, pas re-grossir.
    if (evenement.detail) article.focus({ preventScroll: true });
  };
  trouver("focus-plus").addEventListener("click", regler(1));
  trouver("focus-moins").addEventListener("click", regler(-1));

  pleinEcran.hidden = !document.fullscreenEnabled;
  pleinEcran.addEventListener("click", () => {
    const changer = document.fullscreenElement
      ? document.exitFullscreen()
      : // Toute la page : un <dialog> ne peut pas passer en plein écran, et le mode focus
        // reste par-dessus.
        document.documentElement.requestFullscreen();
    void changer.catch(() => {});
  });

  trouver("focus-reserve").addEventListener("click", async () => {
    const anecdote = anecdotes[place - 1];
    if (!anecdote) return;
    const oui = await outils.demanderConfirmation(
      "Remettre en réserve ?",
      `« ${titreTheme(anecdote.theme)} » quitte ce lundi et retourne dans la réserve, toujours retenue.`,
      "Remettre en réserve",
    );
    if (!oui) return;
    const fait = await outils.remettreEnReserve(anecdote);
    prevenir(fait ? "" : "La remise en réserve n'est pas passée. Réessaie.");
    if (dialogue.open) article.focus({ preventScroll: true });
  });

  // Le clavier : ← et → changent d'anecdote, + et − la taille. Pas quand une confirmation est
  // ouverte par-dessus, ni avec Alt ou Ctrl (raccourcis du navigateur).
  document.addEventListener("keydown", (evenement) => {
    if (!dialogue.open) return;
    const autre = evenement.target instanceof Element ? evenement.target.closest("dialog") : null;
    if (autre && autre !== dialogue) return;
    const { key, altKey, ctrlKey, metaKey, shiftKey } = evenement;
    if (altKey || ctrlKey || metaKey) return;
    if ((key === "ArrowLeft" || key === "ArrowRight") && !shiftKey) {
      evenement.preventDefault();
      allerA(place + (key === "ArrowRight" ? 1 : -1));
    } else if (key === "+" || key === "=" || key === "-") {
      evenement.preventDefault();
      appliquerTaille(tailleSuivante(taille, key === "-" ? -1 : 1));
    }
  });

  document.addEventListener("visibilitychange", () => {
    if (dialogue.open && document.visibilityState === "visible") void garderEveille();
  });

  return { ouvrir, fermer, estOuvert: () => dialogue.open };
}
