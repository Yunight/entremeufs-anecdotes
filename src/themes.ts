import type { Mouvement } from "./animations.ts";

export type Theme = {
  /** Identifiant du thème dans la base (table `themes`). Ne change pas, sinon les anecdotes se perdent. */
  slug: string;
  titre: string;
  sousTitre?: string;
  /** Exemple affiché dans le champ vide. */
  invite: string;
  /** Nom du fichier dans `src/dessins`, sans l'extension. */
  dessin: string;
  /** Façon dont le dessin bouge quand le thème est ouvert. */
  mouvement: Mouvement;
};

export const themes: Theme[] = [
  {
    slug: "ex",
    titre: "Les exs de la muerte",
    invite: "Alors, il a fait quoi ?",
    dessin: "ex",
    mouvement: "soupir",
  },
  {
    slug: "orgasme",
    titre: "Découverte incongrue de l'orgasme",
    sousTitre: "Je veux des anecdotes drôles de comment tu as découvert ton premier orgasme lol",
    invite: "C'était où, quand, comment ?",
    dessin: "orgasme",
    mouvement: "envol",
  },
  {
    slug: "voisins",
    titre: "Pires anecdotes de voisins",
    invite: "Qu'est-ce qu'ils ont encore fait ?",
    dessin: "voisins",
    mouvement: "tremblement",
  },
  {
    slug: "evjf",
    titre: "Pires anecdotes d'EVJF",
    sousTitre: "C'est pas vrmt girl girl finalement",
    invite: "À quel moment ça a dérapé ?",
    dessin: "evjf",
    mouvement: "saut",
  },
  {
    slug: "droles",
    titre: "Vos anecdotes drôles",
    sousTitre: "Hontes, bourdes, etc.",
    invite: "La honte de ta vie, c'était quoi ?",
    dessin: "droles",
    mouvement: "fouRire",
  },
  {
    slug: "dates",
    titre: "Les pires dates",
    invite: "À quel moment t'as voulu partir ?",
    dessin: "dates",
    mouvement: "courbette",
  },
  {
    slug: "amities",
    titre: "Les amitiés toxiques",
    sousTitre: "Le pire vice de tes potes, les crasses entre copines",
    invite: "Elle t'a fait quoi ?",
    dessin: "amities",
    mouvement: "danse",
  },
  {
    slug: "trompe",
    titre: "Comment j'ai découvert qu'il me trompait",
    sousTitre: "Anecdotes insolites svp",
    invite: "Comment tu l'as grillé ?",
    dessin: "trompe",
    mouvement: "vibreur",
  },
  {
    slug: "voyage",
    titre: "Ma pire anecdote de voyage",
    invite: "Ça s'est passé où ?",
    dessin: "voyage",
    mouvement: "balancier",
  },
  {
    slug: "coeur",
    titre: "Vos courriers du cœur",
    sousTitre: "Raconte-nous ton problème ma puce",
    invite: "Dis-nous tout",
    dessin: "coeur",
    mouvement: "battement",
  },
];
