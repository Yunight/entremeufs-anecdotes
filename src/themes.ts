import type { Mouvement } from "./animations.ts";

export type Theme = {
  /** Identifiant du thème dans la base (table `themes`). Ne change pas, sinon les anecdotes se perdent. */
  slug: string;
  titre: string;
  sousTitre?: string;
  /** Exemple affiché dans le champ vide. */
  invite: string;
  /** Nom du fichier dans `src/dessins` sans l'extension, ou dessin téléversé (`/dessins/…`). */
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
    slug: "droles",
    titre: "Vos anecdotes drôles",
    sousTitre: "Hontes, bourdes, etc.",
    invite: "La honte de ta vie, c'était quoi ?",
    dessin: "droles",
    mouvement: "fouRire",
  },
  {
    slug: "beaux-parents",
    titre: "Les beaux-parents (belles-mères) toxiques",
    invite: "Qu'est-ce qu'elle a encore dit ?",
    dessin: "amities",
    mouvement: "tremblement",
  },
  {
    slug: "rencontres",
    titre: "Rencontres improbables/insolites - j’ai rencontré l’amour, le vrai",
    sousTitre: "Je veux vos plus belles anecdotes <3",
    invite: "Comment vous vous êtes rencontrés ?",
    dessin: "coeur",
    mouvement: "battement",
  },
  {
    slug: "famille",
    titre: "Parents/familles toxiques",
    invite: "Raconte, on t'écoute.",
    dessin: "voisins",
    mouvement: "soupir",
  },
  {
    slug: "mariages",
    titre: "Pires anecdotes de mariages",
    invite: "À quel moment ça a dérapé ?",
    dessin: "evjf",
    mouvement: "saut",
  },
  {
    slug: "mort-imminente",
    titre: "Expérience de mort imminente",
    invite: "Qu'est-ce qui s'est passé ?",
    dessin: "orgasme",
    mouvement: "envol",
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
    slug: "plus-age",
    titre: "Sortir avec femme/homme bcp plus âgé",
    invite: "Raconte-nous tout.",
    dessin: "dates",
    mouvement: "balancier",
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
  {
    slug: "secret",
    titre: "Partagez-moi votre secret le plus sombre",
    sousTitre: "Pas trop non plus ptdr on veut pas finir à la police",
    invite: "Promis, on dira rien.",
    dessin: "trompe",
    mouvement: "vibreur",
  },
  {
    slug: "voisins",
    titre: "Pires anecdotes de voisins",
    invite: "Qu'est-ce qu'ils ont encore fait ?",
    dessin: "voisins",
    mouvement: "tremblement",
  },
  {
    slug: "colocation",
    titre: "Vos pires anecdotes de colocation",
    invite: "C'était quoi, le pire ?",
    dessin: "voisins",
    mouvement: "danse",
  },
  {
    slug: "anecdote-folle",
    titre: "Vous avez une anecdote folle qui ne rentre nulle part ? La mettre ici",
    invite: "Vas-y, lâche-toi.",
    dessin: "droles",
    mouvement: "fouRire",
  },
];

// ---------- Thèmes modifiables depuis les coulisses (page « Formulaire ») ----------
// La liste ci-dessus est celle écrite dans la page à la construction ; la base a le dernier mot.

/** Au plus autant d'anecdotes par envoi (la base vérifie aussi). */
export const THEMES_MAX = 20;
export const TITRE_MAX = 120;
export const SOUS_TITRE_MAX = 300;
export const INVITE_MAX = 200;

/** Identifiant d'un thème : minuscules, chiffres et tirets (comme dans la base). */
export const SLUG = /^[a-z][a-z0-9-]{0,39}$/;

/** Les dessins livrés avec le site (`src/dessins`). */
export const DESSINS = [
  "ex",
  "orgasme",
  "voisins",
  "evjf",
  "droles",
  "dates",
  "amities",
  "trompe",
  "voyage",
  "coeur",
] as const;

/** Un dessin téléversé depuis les coulisses, servi par notre site sous `/dessins/`. */
export const DESSIN_TELEVERSE = /^\/dessins\/[a-z0-9-]{1,80}\.(webp|png)$/;

export function estDessin(dessin: string): boolean {
  return (DESSINS as readonly string[]).includes(dessin) || DESSIN_TELEVERSE.test(dessin);
}

/** Les animations des dessins, et leur nom dans les coulisses. */
export const NOMS_MOUVEMENTS = {
  soupir: "Soupir",
  envol: "Envol",
  tremblement: "Tremblement",
  saut: "Saut",
  fouRire: "Fou rire",
  courbette: "Courbette",
  danse: "Danse",
  vibreur: "Vibreur",
  balancier: "Balancier",
  battement: "Battement de cœur",
} as const satisfies Record<Mouvement, string>;

export function estMouvement(mouvement: unknown): mouvement is Mouvement {
  return typeof mouvement === "string" && Object.hasOwn(NOMS_MOUVEMENTS, mouvement);
}

/** Un thème tel que la base le range (colonnes de la table `themes`). */
export type LigneTheme = {
  slug: string;
  titre: string;
  sous_titre: string | null;
  invite: string;
  dessin: string;
  mouvement: string;
  ordre: number;
  actif: boolean;
};

export const COLONNES_THEME = "slug, titre, sous_titre, invite, dessin, mouvement, ordre, actif";

/** Une ligne de la base, vérifiée, devient un thème de la page. `null` si elle est abîmée. */
export function depuisLigne(ligne: unknown): Theme | null {
  if (typeof ligne !== "object" || ligne === null) return null;
  // `sous_titre` dans la base, `sousTitre` dans la réponse de `/api/themes`.
  const { slug, titre, invite, dessin, mouvement, sousTitre } = ligne as Record<string, unknown>;
  const { sous_titre = sousTitre } = ligne as Record<string, unknown>;
  if (typeof slug !== "string" || !SLUG.test(slug)) return null;
  if (typeof titre !== "string" || !titre.trim()) return null;
  if (typeof dessin !== "string" || !estDessin(dessin) || !estMouvement(mouvement)) return null;
  const theme: Theme = {
    slug,
    titre: titre.trim(),
    invite: typeof invite === "string" ? invite.trim() : "",
    dessin,
    mouvement,
  };
  if (typeof sous_titre === "string" && sous_titre.trim()) theme.sousTitre = sous_titre.trim();
  return theme;
}

/** Les thèmes envoyés par `/api/themes`, vérifiés. `null` si la réponse n'en est pas une. */
export function lireThemes(donnees: unknown): Theme[] | null {
  if (typeof donnees !== "object" || donnees === null || !("themes" in donnees)) return null;
  const { themes: liste } = donnees;
  if (!Array.isArray(liste) || liste.length === 0) return null;
  const vus = new Set<string>();
  const propres: Theme[] = [];
  for (const ligne of liste as unknown[]) {
    const theme = depuisLigne(ligne);
    if (!theme || vus.has(theme.slug)) continue;
    vus.add(theme.slug);
    propres.push(theme);
  }
  return propres.length ? propres : null;
}

/** « Les pires dates ! » → « les-pires-dates » ; « -2 », « -3 »… si l'identifiant est déjà pris. */
export function slugDepuisTitre(titre: string, pris: ReadonlySet<string>): string {
  const base =
    titre
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replaceAll("œ", "oe")
      .replaceAll("æ", "ae")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^[^a-z]+/, "")
      .slice(0, 32)
      .replace(/-+$/, "") || "theme";
  let slug = base;
  for (let n = 2; pris.has(slug); n++) slug = `${base}-${n}`;
  return slug;
}
