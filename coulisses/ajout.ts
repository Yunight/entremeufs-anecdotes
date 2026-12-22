/**
 * « Ajouter depuis la réserve » : une fenêtre ouverte sur un lundi liste les retenues pas encore
 * prévues (favorites d'abord, puis les plus anciennes). Chaque ajout la range à la fin de
 * l'épisode et la jauge suit, sans quitter le lundi qu'on remplit.
 */
import { dureeLisible, minutes, nomDuJour } from "./calendrier.ts";
import { titreTheme } from "./catalogue.ts";
import { type Anecdote, COLONNES } from "./donnees.ts";
import { ordreReserve } from "./lundis-logique.ts";
import { supabase } from "./supabase.ts";

/** Au-delà, la réserve déborde de toute façon d'une fenêtre : les plus anciennes suffisent. */
const RESERVE_MAX = 500;

type Outils = {
  trouver: <T extends HTMLElement>(id: string) => T;
  signaler: (zone: HTMLElement, message: string) => void;
  /** Change une anecdote ; vrai si la base l'a pris. */
  changer: (anecdote: Anecdote, changement: Partial<Anecdote>) => Promise<boolean>;
  /** Relit ce qui est prévu sur chaque lundi. */
  relireCalendrier: () => Promise<boolean>;
  /** Ce lundi : combien de mots, la dernière place prise, quel temps visé. */
  remplissage: (lundi: string) => { mots: number; dernierRang: number; cible: number };
  /** La fenêtre s'est fermée : la page redessine ce lundi. */
  quandFerme: (lundi: string) => void;
  /** La réserve est vide : la page Anecdotes, sur les nouvelles à trier. */
  montrerNouvelles: () => void;
};

export function brancherAjout(outils: Outils): { ouvrir: (lundi: string) => Promise<void> } {
  const { trouver, signaler } = outils;
  const fenetre = trouver<HTMLDialogElement>("ajout-reserve");
  const titre = trouver("ajout-titre");
  const jauge = trouver<HTMLProgressElement>("ajout-progression");
  const total = trouver("ajout-total");
  const erreur = trouver("ajout-erreur");
  const liste = trouver<HTMLOListElement>("ajout-liste");
  const vide = trouver("ajout-vide");

  let lundi = "";
  /** La place du prochain ajout, après la dernière : deux clics rapides ne prennent pas la même. */
  let prochainRang = 1;
  let versNouvelles = false;
  let generation = 0;

  function dessinerJauge(): void {
    const { mots, cible } = outils.remplissage(lundi);
    jauge.value = Math.min(100, Math.round((minutes(mots) / cible) * 100));
    jauge.ariaLabel = `Lecture prévue : ${dureeLisible(mots)} sur ${cible} minutes`;
    total.textContent = `${dureeLisible(mots)} sur ${cible} min`;
  }

  function ligneDe(anecdote: Anecdote): HTMLLIElement {
    const item = document.createElement("li");
    item.className = "ajout-item";
    const corps = document.createElement("div");
    corps.className = "ajout-corps";
    const tete = document.createElement("p");
    tete.className = "ajout-tete";
    const theme = document.createElement("strong");
    theme.textContent = titreTheme(anecdote.theme);
    const duree = document.createElement("span");
    duree.className = "ajout-duree";
    duree.textContent = dureeLisible(anecdote.mots);
    tete.append(theme, duree);
    const extrait = document.createElement("p");
    extrait.className = "ajout-extrait";
    extrait.textContent = anecdote.texte;
    const entier = document.createElement("details");
    const resume = document.createElement("summary");
    resume.textContent = "Lire en entier";
    const texte = document.createElement("p");
    texte.className = "ajout-texte";
    texte.textContent = anecdote.texte;
    entier.append(resume, texte);
    corps.append(tete, extrait, entier);
    if (anecdote.note) {
      const note = document.createElement("p");
      note.className = "ajout-note";
      note.textContent = `Note : ${anecdote.note}`;
      corps.append(note);
    }

    const ajouter = document.createElement("button");
    ajouter.type = "button";
    ajouter.className = "btn btn-sm btn-primary";
    ajouter.textContent = "Ajouter";
    ajouter.ariaLabel = `Ajouter « ${titreTheme(anecdote.theme)} » à ce lundi`;
    ajouter.addEventListener("click", async () => {
      // Désactivé tout de suite : un double clic n'envoie qu'un ajout.
      if (ajouter.disabled) return;
      ajouter.disabled = true;
      const rang = prochainRang++;
      const fait = await outils.changer(anecdote, { lundi, rang });
      if (!fait) {
        ajouter.disabled = false;
        signaler(erreur, "L'ajout n'est pas passé. Réessaie.");
        return;
      }
      signaler(erreur, "");
      // Le focus passe à la suivante, pour en ajouter plusieurs au clavier.
      const suivante = item.nextElementSibling ?? item.previousElementSibling;
      item.remove();
      const ensuite =
        suivante?.querySelector<HTMLButtonElement>("button.btn") ??
        fenetre.querySelector<HTMLButtonElement>(".modal-action button");
      ensuite?.focus();
      vide.hidden = liste.children.length > 0;
      await outils.relireCalendrier();
      prochainRang = Math.max(prochainRang, outils.remplissage(lundi).dernierRang + 1);
      dessinerJauge();
    });
    item.append(corps, ajouter);
    return item;
  }

  async function ouvrir(nouveau: string): Promise<void> {
    const numero = ++generation;
    lundi = nouveau;
    versNouvelles = false;
    titre.textContent = `Ajouter au ${nomDuJour(lundi)}`;
    signaler(erreur, "");
    liste.replaceChildren();
    vide.hidden = true;
    fenetre.ariaBusy = "true";
    dessinerJauge();
    fenetre.showModal();
    const [, reserve] = await Promise.all([
      outils.relireCalendrier(),
      supabase
        .from("anecdotes")
        .select(COLONNES)
        .eq("statut", "retenue")
        .is("lundi", null)
        .order("cree_le")
        .limit(RESERVE_MAX),
    ]);
    if (numero !== generation || !fenetre.open) return;
    fenetre.ariaBusy = null;
    prochainRang = outils.remplissage(lundi).dernierRang + 1;
    dessinerJauge();
    if (reserve.error) {
      signaler(erreur, "Impossible de charger la réserve. Réessaie.");
      return;
    }
    const anecdotes = ordreReserve(reserve.data as Anecdote[]);
    liste.replaceChildren(...anecdotes.map(ligneDe));
    vide.hidden = anecdotes.length > 0;
  }

  trouver("ajout-nouvelles").addEventListener("click", () => {
    versNouvelles = true;
    fenetre.close();
  });

  fenetre.addEventListener("close", () => {
    generation++;
    if (versNouvelles) outils.montrerNouvelles();
    else outils.quandFerme(lundi);
  });

  return { ouvrir };
}
