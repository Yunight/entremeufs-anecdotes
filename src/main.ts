import "./style.css";
import {
  animerStickers,
  animerVignettes,
  apaiser,
  calme,
  endormir,
  fairePleuvoir,
  type Mouvement,
  rebondir,
  refuser,
  reveiller,
} from "./animations.ts";
import {
  DELAI_OUVERTURE_MS,
  doitAfficherBd,
  noterBdVue,
  noterReservation,
  RESERVATION,
} from "./bd.ts";
import { garderBrouillon, lireBrouillon } from "./brouillon.ts";
import { chargerThemes, mettreAJour } from "./catalogue.ts";
import { oublierIdentifiant } from "./auteur.ts";
import { EnvoiRefuse, envoyer, preparerEnvoi } from "./envoi.ts";

function trouver<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Élément #${id} introuvable`);
  return element as T;
}

const formulaire = trouver<HTMLFormElement>("formulaire");
const liste = trouver("themes");
const bouton = trouver<HTMLButtonElement>("envoyer");
const erreur = trouver("erreur");
const merci = trouver("merci");
const panneau = trouver("stickers");
const encore = trouver<HTMLButtonElement>("encore");
const confirmer = trouver<HTMLDialogElement>("confirmer");
const piege = trouver<HTMLInputElement>("piege");
const bd = trouver<HTMLDialogElement>("bd");
const reserver = trouver<HTMLAnchorElement>("bd-reserver");

// Les thèmes ont peut-être changé depuis les coulisses : la page se met à jour avant de s'animer.
const aJour = await chargerThemes();
if (aJour) mettreAJour(liste, panneau, aJour);

const details = [...liste.querySelectorAll("details")];
const champs = [...liste.querySelectorAll("textarea")];
const vignettes = [...liste.querySelectorAll<HTMLImageElement>(".theme-vignette")];
const stickers = [...panneau.querySelectorAll<HTMLElement>(".sticker")];

function lireReponses(): URLSearchParams | null {
  return preparerEnvoi(champs.map((champ): [string, string] => [champ.name, champ.value]));
}

function actualiser(): void {
  for (const champ of champs) {
    champ.closest("details")?.toggleAttribute("data-ecrit", champ.value.trim() !== "");
  }
  const nombre = lireReponses()?.size ?? 0;
  bouton.textContent = nombre > 1 ? `Balancer mes ${nombre} anecdotes` : "Balancer mon anecdote";
  const pretAvant = formulaire.hasAttribute("data-pret");
  formulaire.toggleAttribute("data-pret", nombre > 0);
  if (nombre > 0 && !pretAvant) rebondir(bouton);
}

/** Le champ grandit avec le texte, là où le navigateur ne sait pas le faire seul. */
const grandirAuto = CSS.supports("field-sizing", "content");
function grandir(champ: HTMLTextAreaElement): void {
  if (grandirAuto || champ.scrollHeight <= champ.clientHeight) return;
  champ.style.height = `${champ.scrollHeight + champ.offsetHeight - champ.clientHeight}px`;
}

/** Efface tout, à l'écran comme dans le brouillon. */
function vider(): void {
  formulaire.reset();
  garderBrouillon(null);
  for (const champ of champs) champ.style.height = "";
  actualiser();
}

function signaler(message: string): void {
  erreur.textContent = message;
  erreur.hidden = message === "";
}

function signalerChamp(champ: HTMLTextAreaElement, message: string): void {
  champ.ariaInvalid = message ? "true" : null;
  if (champ.nextElementSibling) champ.nextElementSibling.textContent = message;
}

/** Rien n'est écrit : on ouvre un thème et on le dit sous son champ. */
function demanderUnTexte(): void {
  refuser(bouton);
  const theme = details.find(({ open }) => open) ?? details[0];
  const champ = theme.querySelector("textarea");
  if (!champ) return;
  theme.open = true;
  signalerChamp(champ, "Écris au moins une anecdote avant d'envoyer.");
  champ.focus({ preventScroll: true });
  theme.scrollIntoView({ block: "center" });
}

function occuper(oui: boolean): void {
  bouton.ariaBusy = oui ? "true" : null;
  liste.inert = oui;
  if (oui) {
    bouton.innerHTML = `<span class="loading loading-spinner" aria-hidden="true"></span> Envoi en cours…`;
  }
}

/** `autofocus` seul ne suffit pas à Safari : le focus y est posé à la main. */
function ouvrirFenetre(fenetre: HTMLDialogElement): void {
  fenetre.showModal();
  fenetre.querySelector<HTMLElement>("[autofocus]")?.focus();
}

const auDoigt = matchMedia("(pointer: coarse)");
/** Part de l'écran laissée libre par le clavier, et hauteur des premières lignes du champ. */
const HAUT_LIBRE = 0.5;
const PREMIERES_LIGNES = 64;

/**
 * Au doigt, un thème qui s'ouvre monte en haut de l'écran et le clavier s'ouvre : titre, question et
 * champ restent visibles au-dessus du clavier. Le focus doit être donné pendant le toucher même,
 * sinon l'iPhone n'ouvre pas le clavier. Renvoie `false` à la souris ou au clavier.
 */
function ecrireToutDeSuite(theme: HTMLDetailsElement): boolean {
  const champ = theme.querySelector("textarea");
  if (!auDoigt.matches || !theme.open || !champ) return false;
  champ.focus({ preventScroll: true });
  theme.scrollIntoView({ block: "start", behavior: "instant" });
  // Petit écran : si les premières lignes du champ tomberaient sous le clavier (environ la moitié
  // basse), on remonte encore, quitte à cacher le haut du titre. Le champ passe avant.
  const depassement =
    champ.getBoundingClientRect().top + PREMIERES_LIGNES - innerHeight * HAUT_LIBRE;
  if (depassement > 0) window.scrollBy({ top: depassement, behavior: "instant" });
  return true;
}

/** Ouvre ou ferme un thème sans que son titre bouge : l'ancien thème se referme au-dessus. */
function basculer(theme: HTMLDetailsElement): void {
  const avant = theme.getBoundingClientRect().top;
  theme.open = !theme.open;
  const decalage = theme.getBoundingClientRect().top - avant;
  window.scrollBy({ top: decalage, behavior: "instant" });
}

formulaire.addEventListener("input", () => {
  signaler("");
  for (const champ of champs) {
    signalerChamp(champ, "");
    grandir(champ);
  }
  garderBrouillon(lireReponses());
  actualiser();
});

formulaire.addEventListener("submit", async (evenement) => {
  evenement.preventDefault();
  if (bouton.ariaBusy) return;
  const corps = lireReponses();
  if (!corps) {
    demanderUnTexte();
    return;
  }
  if (piege.value) {
    // Vidé aussitôt : si une extension l'a rempli chez une vraie personne, réessayer suffit.
    piege.value = "";
    signaler("Ça n'est pas parti. Réessaie, ton texte est toujours là.");
    return;
  }

  signaler("");
  occuper(true);
  try {
    await envoyer(corps);
    vider();
    formulaire.hidden = true;
    merci.hidden = false;
    merci.scrollIntoView({ block: "start" });
    merci.focus({ preventScroll: true });
    void fairePleuvoir(vignettes.map(({ src }) => src));
  } catch (probleme) {
    signaler(
      probleme instanceof EnvoiRefuse
        ? probleme.message
        : "Ça n'est pas parti. Vérifie ta connexion et réessaie, ton texte est toujours là.",
    );
  } finally {
    occuper(false);
    actualiser();
  }
});

encore.addEventListener("click", () => {
  merci.hidden = true;
  formulaire.hidden = false;
  liste.querySelector("summary")?.focus();
});

trouver("effacer").addEventListener("click", () => {
  confirmer.returnValue = "";
  ouvrirFenetre(confirmer);
});
confirmer.addEventListener("close", () => {
  if (confirmer.returnValue !== "effacer") return;
  vider();
  // Téléphone partagé : la personne suivante ne sera pas confondue avec celle-ci.
  oublierIdentifiant();
  liste.querySelector("summary")?.focus();
});

// Les dessins se calment pendant qu'on écrit.
liste.addEventListener("focusin", ({ target }) => apaiser(target instanceof HTMLTextAreaElement));
liste.addEventListener("focusout", () => apaiser(false));

for (const sticker of stickers) {
  sticker.addEventListener("click", () => {
    const theme = details.find(({ dataset }) => dataset.slug === sticker.dataset.themeCible);
    if (!theme) return;
    theme.open = true;
    if (ecrireToutDeSuite(theme)) return;
    theme.querySelector("summary")?.focus({ preventScroll: true });
    theme.scrollIntoView({ block: "start", behavior: calme ? "instant" : "smooth" });
  });
}

for (const theme of details) {
  const titre = theme.querySelector("summary");
  const champ = theme.querySelector("textarea");
  const dessin = theme.querySelector<HTMLElement>(".theme-dessin");
  const vignette = theme.querySelector<HTMLElement>(".theme-vignette");
  if (!titre || !champ || !dessin || !vignette) continue;

  // Position de la vignette juste avant l'ouverture : c'est de là que part le grand dessin.
  // Au doigt, la page défile aussitôt : le dessin grandit simplement sur place.
  let depart: DOMRect | undefined;
  titre.addEventListener("click", (evenement) => {
    evenement.preventDefault();
    const ouverture = !theme.open;
    depart = ouverture && !auDoigt.matches ? vignette.getBoundingClientRect() : undefined;
    basculer(theme);
    if (ouverture) ecrireToutDeSuite(theme);
  });

  const suivre = (): void => {
    if (!theme.open) {
      endormir(dessin);
      return;
    }
    void reveiller(dessin, theme.dataset.mouvement as Mouvement, depart);
    grandir(champ);
  };
  theme.addEventListener("toggle", suivre);
  if (theme.open) suivre();
}

const brouillon = lireBrouillon();
for (const champ of champs) champ.value = brouillon.get(champ.name) ?? "";
const repris = champs.find(({ value }) => value)?.closest("details");
if (repris) repris.open = true;
actualiser();

animerStickers(stickers);
animerVignettes(vignettes);

// Annonce de la BD, une fois la page posée. Jamais par-dessus quelqu'un qui écrit déjà.
reserver.href = RESERVATION;
reserver.addEventListener("click", () => {
  noterReservation();
  bd.close();
});
if (doitAfficherBd()) {
  setTimeout(() => {
    if (liste.contains(document.activeElement) || document.querySelector("dialog[open]")) return;
    ouvrirFenetre(bd);
    noterBdVue();
  }, DELAI_OUVERTURE_MS);
}
