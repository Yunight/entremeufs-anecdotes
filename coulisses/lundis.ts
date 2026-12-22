/**
 * Page « Lundis » des coulisses : le podcast sort chaque lundi. L'équipe y prévoit, plusieurs
 * semaines d'avance, les anecdotes de chaque épisode et leur ordre ; une jauge additionne leurs
 * durées à voix haute. Le lundi de la sortie, la base les passe « lues à l'antenne »
 * (`publier_lundis`). Les cartes de la page Anecdotes choisissent leur lundi avec le même état.
 */
import {
  aujourdhui,
  CIBLE_PAR_DEFAUT,
  dansCombien,
  datesDuLundi,
  dureeLisible,
  etatJauge,
  lundiConseille,
  lundiDe,
  lundisDeReserve,
  lundisPasses,
  minutes,
  nomCourt,
  nomDuJour,
  prochainsLundis,
  type Remplissage,
} from "./calendrier.ts";
import { themeDe, titreTheme, vignette } from "./catalogue.ts";
import { type Anecdote, COLONNES } from "./donnees.ts";
import type { Filtres } from "./filtres.ts";
import { brancherAjout } from "./ajout.ts";
import { brancherFocus } from "./focus.ts";
import { adresseFocus, dansLOrdre, lireAdresseFocus, texteReserve } from "./lundis-logique.ts";
import { supabase } from "./supabase.ts";

/** Combien de lundis à venir on montre d'abord (un mois), et de combien on va plus loin. */
const HORIZON_DE_DEPART = 4;
const HORIZON_EN_PLUS = 4;
const PASSES_PAR_PAGE = 8;

export type Reglage = {
  lundi: string;
  titre: string | null;
  duree_cible: number;
  pause: boolean;
  modifie_le?: string;
};

// ---------- L'état partagé avec les cartes ----------

let horizon = HORIZON_DE_DEPART;
let reglages = new Map<string, Reglage>();
/** Ce qui est déjà prévu, lundi par lundi, à partir de celui de la semaine. */
/** `dernierRang` : la plus grande place prise ; une anecdote retirée laisse un trou. */
type Plein = { nombre: number; mots: number; dernierRang: number };
let remplissage = new Map<string, Plein>();

/** Le temps visé d'un lundi sans réglage : le dernier choisi par l'équipe, sinon 45 minutes. */
function cibleHabituelle(): number {
  let dernier: Reglage | undefined;
  for (const r of reglages.values()) {
    if (r.modifie_le && (!dernier?.modifie_le || r.modifie_le > dernier.modifie_le)) dernier = r;
  }
  return dernier?.duree_cible ?? CIBLE_PAR_DEFAUT;
}

export function reglageDe(lundi: string): Reglage {
  return (
    reglages.get(lundi) ?? { lundi, titre: null, duree_cible: cibleHabituelle(), pause: false }
  );
}

export function remplissageDe(lundi: string): Plein {
  return remplissage.get(lundi) ?? { nombre: 0, mots: 0, dernierRang: 0 };
}

/** La place d'une anecdote qu'on ajoute à ce lundi : après la dernière, même s'il y a un trou. */
export function rangSuivant(lundi: string): number {
  return remplissageDe(lundi).dernierRang + 1;
}

/** Les lundis qu'une carte peut choisir, avec ce qui y est déjà prévu. */
export function lundisAVenir(jour = aujourdhui()): Remplissage[] {
  return prochainsLundis(jour, horizon).map((lundi) => {
    const { duree_cible, pause } = reglageDe(lundi);
    return { lundi, mots: remplissageDe(lundi).mots, duree_cible, pause };
  });
}

/** Relit les réglages et le remplissage des lundis. Renvoie `false` si la base n'a pas répondu. */
export async function chargerCalendrier(jour = aujourdhui()): Promise<boolean> {
  const [lus, prevues] = await Promise.all([
    supabase.from("lundis").select("lundi, titre, duree_cible, pause, modifie_le").order("lundi"),
    supabase.from("anecdotes").select("lundi, mots, rang").gte("lundi", lundiDe(jour)),
  ]);
  if (lus.error || prevues.error) return false;
  reglages = new Map((lus.data as Reglage[]).map((r) => [r.lundi, r]));
  remplissage = new Map();
  type Prevue = { lundi: string; mots: number; rang: number | null };
  for (const { lundi, mots, rang } of prevues.data as Prevue[]) {
    const actuel = remplissageDe(lundi);
    remplissage.set(lundi, {
      nombre: actuel.nombre + 1,
      mots: actuel.mots + (mots ?? 0),
      dernierRang: Math.max(actuel.dernierRang, rang ?? 0),
    });
  }
  return true;
}

/** Le lundi d'une anecdote, pour sa carte : « Prévue lun. 4 janv. », « Lue lun. 21 déc. ». */
export function etiquetteLundi(anecdote: Anecdote, jour = aujourdhui()): string {
  if (!anecdote.lundi) return "";
  const passe = anecdote.lundi <= jour;
  return `${passe ? "Passée" : "Prévue"} ${nomCourt(anecdote.lundi)}`;
}

/** Remplit le choix du lundi d'une carte : les lundis à venir, avec leur remplissage. */
export function remplirChoixLundi(choix: HTMLSelectElement, anecdote: Anecdote): void {
  const jour = aujourdhui();
  const avenir = lundisAVenir(jour);
  const conseille = lundiConseille(avenir);
  const options = [new Option("Pas prévue", "")];
  for (const { lundi, mots, duree_cible, pause } of avenir) {
    const { titre } = reglageDe(lundi);
    const morceaux = [nomCourt(lundi)];
    if (pause) morceaux.push("pas d'anecdotes");
    else morceaux.push(`${dureeLisible(mots)} sur ${duree_cible}`);
    if (titre) morceaux.push(titre);
    if (lundi === conseille && anecdote.lundi !== lundi) morceaux.push("le prochain à remplir");
    const option = new Option(morceaux.join(" · "), lundi);
    option.disabled = pause && anecdote.lundi !== lundi;
    options.push(option);
  }
  if (anecdote.lundi && !avenir.some(({ lundi }) => lundi === anecdote.lundi)) {
    const sorti = anecdote.lundi <= jour;
    options.push(
      new Option(`${nomCourt(anecdote.lundi)} · ${sorti ? "sorti" : "prévu"}`, anecdote.lundi),
    );
  }
  choix.replaceChildren(...options);
  choix.value = anecdote.lundi ?? "";
}

// ---------- La page ----------

type Outils = {
  trouver: <T extends HTMLElement>(id: string) => T;
  signaler: (zone: HTMLElement, message: string) => void;
  /** Avant de changer une anecdote : son écho par le temps réel ne vient pas « des autres ». */
  avantChangement: (id: string) => void;
  /** Après : sa carte de la page Anecdotes suit. */
  apresChangement: (anecdote: Anecdote) => void;
  /** Le calendrier a été relu : les choix de lundi des cartes suivent. */
  quandCalendrierChange: () => void;
  /** Ouvre la page Anecdotes avec ces filtres. */
  montrerAnecdotes: (filtres: Partial<Filtres>) => void;
  demanderConfirmation: (titre: string, texte: string, bouton: string) => Promise<boolean>;
};

function element<K extends keyof HTMLElementTagNameMap>(
  balise: K,
  classe = "",
  texte = "",
): HTMLElementTagNameMap[K] {
  const e = document.createElement(balise);
  if (classe) e.className = classe;
  if (texte) e.textContent = texte;
  return e;
}

function bouton(texte: string, classe: string, cle: string): HTMLButtonElement {
  const b = element("button", `btn btn-sm ${classe}`, texte);
  b.type = "button";
  b.dataset.cle = cle;
  return b;
}

export function brancherLundis(outils: Outils): {
  afficher: () => Promise<void>;
  rafraichirBientot: () => void;
  /** L'adresse a changé sur la page Lundis : ouvre ou ferme le mode focus, sans tout relire. */
  suivreAdresse: () => void;
  /** On quitte la page Lundis : rien ne reste par-dessus. */
  fermerFocus: () => void;
} {
  const { trouver, signaler } = outils;
  const page = trouver("page-lundis");
  const erreur = trouver("erreur-lundis");
  const listeSemaine = trouver<HTMLOListElement>("lundi-semaine");
  const listeAVenir = trouver<HTMLOListElement>("lundis-a-venir");
  const listePasses = trouver<HTMLOListElement>("lundis-passes");
  const passes = trouver<HTMLDetailsElement>("passes");
  const plusPasses = trouver<HTMLButtonElement>("plus-passes");
  const reserveTexte = trouver("reserve-texte");
  const reserveConseil = trouver("reserve-conseil");
  const avanceTexte = trouver("avance-texte");

  let nombrePasses = PASSES_PAR_PAGE;
  /** Les réglages ouverts restent ouverts quand la page se redessine. */
  const reglagesOuverts = new Set<string>();
  let generation = 0;

  const focus = brancherFocus({
    trouver,
    signaler: (message) => signaler(erreur, message),
    demanderConfirmation: outils.demanderConfirmation,
    charger: async (lundi) => {
      const { data, error } = await supabase.from("anecdotes").select(COLONNES).eq("lundi", lundi);
      return error ? undefined : (data as Anecdote[]);
    },
    remettreEnReserve: async (anecdote) => {
      // Déjà passée « lue » (le lundi est sorti) : elle redevient retenue.
      const fait = await changer(
        anecdote,
        anecdote.statut === "lue" ? { statut: "retenue", lundi: null } : { lundi: null },
      );
      await afficher();
      return fait;
    },
    quandFerme: (lundi) => {
      // Le bouton qui l'a ouvert reprend le focus ; redessiné entre-temps, celui de son lundi.
      if (page.contains(document.activeElement)) return;
      page.querySelector<HTMLElement>(`.lundi[data-lundi="${lundi}"] .lundi-ouvrir`)?.focus();
    },
  });

  const ajout = brancherAjout({
    trouver,
    signaler,
    changer: (anecdote, changement) => changer(anecdote, changement),
    relireCalendrier: () => chargerCalendrier(),
    remplissage: (lundi) => ({ ...remplissageDe(lundi), cible: reglageDe(lundi).duree_cible }),
    // Le lundi se redessine, et le bouton qui a ouvert la fenêtre reprend le focus.
    quandFerme: (lundi) => void puisRedessiner(Promise.resolve(), `${lundi}:ajouter`),
    montrerNouvelles: () => outils.montrerAnecdotes({ statut: "nouvelle" }),
  });

  /** Un lien vers le mode focus : il s'ouvre sur place, et « Précédent » le referme. */
  function lienFocus(lien: HTMLAnchorElement, lundi: string, place: number): void {
    lien.href = `#${adresseFocus(lundi, place)}`;
    lien.addEventListener("click", (evenement) => {
      // Ctrl-clic, clic du milieu : un nouvel onglet, comme tout lien.
      if (evenement.button || evenement.ctrlKey || evenement.metaKey || evenement.shiftKey) return;
      evenement.preventDefault();
      // Un double clic n'ajoute qu'une étape : « Précédent » ressort bien du mode focus.
      if (location.hash !== lien.hash) history.pushState({ focus: true }, "", lien.href);
      void focus.ouvrir(lundi, place);
    });
  }

  function suivreAdresse(): void {
    const ancre = location.hash.slice(1);
    const voulu = lireAdresseFocus(ancre);
    if (voulu) {
      void focus.ouvrir(voulu.lundi, voulu.place);
      return;
    }
    focus.fermer();
    // Une adresse tordue (pas un lundi) : la page Lundis, simplement.
    if (ancre.startsWith("lundis/")) history.replaceState(null, "", "#lundis");
  }

  trouver("voir-reserve").addEventListener("click", () =>
    outils.montrerAnecdotes({ statut: "retenue", libres: true }),
  );
  trouver("plus-lundis").addEventListener("click", () => {
    horizon += HORIZON_EN_PLUS;
    void afficher();
  });
  // Les menus « … » se ferment d'un clic ailleurs ou avec Échap, comme celui du compte.
  document.addEventListener("click", (evenement) => {
    for (const menu of page.querySelectorAll<HTMLDetailsElement>(".prevue-menu[open]")) {
      if (!menu.contains(evenement.target as Node)) menu.open = false;
    }
  });
  document.addEventListener("keydown", (evenement) => {
    if (evenement.key !== "Escape") return;
    for (const menu of page.querySelectorAll<HTMLDetailsElement>(".prevue-menu[open]")) {
      const dedans = menu.contains(document.activeElement);
      menu.open = false;
      if (dedans) menu.querySelector("summary")?.focus();
    }
  });
  passes.addEventListener("toggle", () => {
    if (passes.open) void afficherPasses();
  });
  plusPasses.addEventListener("click", () => {
    nombrePasses += PASSES_PAR_PAGE;
    void afficherPasses();
  });

  /** Change une anecdote ; vrai si la base l'a pris. */
  async function changer(anecdote: Anecdote, changement: Partial<Anecdote>): Promise<boolean> {
    outils.avantChangement(anecdote.id);
    const { data, error } = await supabase
      .from("anecdotes")
      .update(changement)
      .eq("id", anecdote.id)
      .select(COLONNES)
      .single();
    if (error || !data) {
      signaler(erreur, "Le changement n'est pas passé. Réessaie.");
      return false;
    }
    signaler(erreur, "");
    outils.apresChangement(data as Anecdote);
    return true;
  }

  async function regler(lundi: string, changement: Partial<Reglage>): Promise<void> {
    const { titre, duree_cible, pause } = { ...reglageDe(lundi), ...changement };
    const { error } = await supabase.from("lundis").upsert({ lundi, titre, duree_cible, pause });
    signaler(erreur, error ? "Le réglage n'est pas passé. Réessaie." : "");
    await afficher();
  }

  /**
   * Après un changement, le focus revient sur le même bouton (ou sur celui que `cle` désigne),
   * même si la page s'est redessinée.
   */
  async function puisRedessiner(action: Promise<unknown>, cleVoulue?: string): Promise<void> {
    const cle = cleVoulue ?? (document.activeElement as HTMLElement | null)?.dataset.cle;
    await action;
    await afficher();
    if (!cle) return;
    const cible = page.querySelector<HTMLElement>(`[data-cle="${CSS.escape(cle)}"]`);
    if (cible && !(cible as HTMLButtonElement).disabled) cible.focus();
    else cible?.closest(".prevue")?.querySelector<HTMLElement>("button:not(:disabled)")?.focus();
  }

  function blocAnecdote(
    lundi: string,
    anecdote: Anecdote,
    voisines: Anecdote[],
    position: number,
    sorti: boolean,
  ): HTMLLIElement {
    const item = element("li", "prevue");
    item.dataset.id = anecdote.id;
    // La place et le dessin : côte à côte, l'un sous l'autre sur un téléphone.
    const repere = element("div", "prevue-repere");
    repere.append(element("span", "prevue-rang", String(position + 1)));
    const theme = themeDe(anecdote.theme);
    if (theme) {
      const dessin = element("img", "prevue-dessin");
      Object.assign(dessin, { src: vignette(theme.dessin), alt: "", width: 40, height: 40 });
      repere.append(dessin);
    }
    item.append(repere);
    // Le titre et le début du texte ; le texte entier en grand, d'un clic sur le titre.
    const corps = element("div", "prevue-corps");
    const tete = element("p", "prevue-tete");
    const lien = element("a", "prevue-theme", titreTheme(anecdote.theme));
    lien.title = "Lire en grand";
    lienFocus(lien, lundi, position + 1);
    tete.append(lien, element("span", "prevue-duree", dureeLisible(anecdote.mots)));
    corps.append(tete, element("p", "prevue-extrait", anecdote.texte));
    if (anecdote.note) corps.append(element("p", "prevue-note", `Note : ${anecdote.note}`));
    item.append(corps);

    if (sorti) {
      const actions = element("div", "prevue-actions");
      if (anecdote.statut === "lue") {
        const remettre = bouton("Remettre en réserve", "btn-ghost", `${anecdote.id}:remettre`);
        remettre.title = "Coupée au montage : elle redevient retenue, sans lundi.";
        remettre.addEventListener(
          "click",
          () => void puisRedessiner(changer(anecdote, { statut: "retenue" })),
        );
        actions.append(remettre);
      }
      item.append(actions);
    } else {
      item.append(menuAnecdote(anecdote, voisines, position));
    }
    return item;
  }

  /** « … » : monter, descendre, déplacer, retirer. Rangés : rien ne se touche par mégarde. */
  function menuAnecdote(
    anecdote: Anecdote,
    voisines: Anecdote[],
    position: number,
  ): HTMLDetailsElement {
    const menu = element("details", "dropdown dropdown-end prevue-menu");
    const ouvrir = element("summary", "btn btn-sm btn-ghost btn-square");
    const cle = `${anecdote.id}:menu`;
    ouvrir.dataset.cle = cle;
    const points = element("span", "", "…");
    points.ariaHidden = "true";
    ouvrir.append(points, element("span", "sr-only", "Plus d'actions"));
    const liste = element("ul", "menu dropdown-content");
    menu.append(ouvrir, liste);

    const action = (texte: string, faire: () => Promise<unknown>, desactivee = false) => {
      const choix = element("button", "", texte);
      choix.type = "button";
      choix.disabled = desactivee;
      choix.addEventListener("click", () => void puisRedessiner(faire(), cle));
      const ligne = element("li", desactivee ? "menu-disabled" : "");
      ligne.append(choix);
      liste.append(ligne);
    };
    const echanger = (sens: -1 | 1) => {
      const ordre = [...voisines];
      [ordre[position], ordre[position + sens]] = [ordre[position + sens], ordre[position]];
      return Promise.all(
        ordre
          .map((a, i) => ({ a, rang: i + 1 }))
          .filter(({ a, rang }) => a.rang !== rang)
          .map(({ a, rang }) => changer(a, { rang })),
      );
    };
    if (position > 0) action("Monter d'une place", () => echanger(-1));
    if (position < voisines.length - 1) action("Descendre d'une place", () => echanger(1));
    for (const { lundi, pause } of lundisAVenir()) {
      if (lundi === anecdote.lundi) continue;
      action(
        `Déplacer vers ${nomCourt(lundi)}${pause ? " · pas d'anecdotes" : ""}`,
        () => changer(anecdote, { lundi, rang: rangSuivant(lundi) }),
        pause,
      );
    }
    action("Retirer du lundi", () => changer(anecdote, { lundi: null }));
    // Un seul menu ouvert à la fois.
    menu.addEventListener("toggle", () => {
      if (!menu.open) return;
      for (const autre of page.querySelectorAll<HTMLDetailsElement>(".prevue-menu[open]")) {
        if (autre !== menu) autre.open = false;
      }
    });
    return menu;
  }

  /** `prochain` : le lundi à enregistrer, mis en avant en tête de page. */
  function blocLundi(
    lundi: string,
    anecdotes: Anecdote[],
    jour: string,
    prochain = false,
  ): HTMLLIElement {
    const sorti = lundi <= jour;
    const reglage = reglageDe(lundi);
    const ordre = dansLOrdre(anecdotes);
    const mots = ordre.reduce((total, a) => total + (a.mots ?? 0), 0);
    const etat = etatJauge(mots, reglage.duree_cible);

    const bloc = element("li", "lundi");
    bloc.dataset.lundi = lundi;
    bloc.dataset.etat = reglage.pause ? "pause" : etat;
    bloc.toggleAttribute("data-sorti", sorti);
    bloc.toggleAttribute("data-prochain", prochain);

    const entete = element("header", "lundi-entete");
    const nom = element("div", "lundi-nom");
    if (prochain) nom.append(element("p", "lundi-etiquette", "Prochain épisode"));
    nom.append(element("h2", "", nomDuJour(lundi, jour)));
    const quand = sorti
      ? lundi === jour
        ? "en ligne aujourd'hui"
        : lundi === lundiDe(jour)
          ? "en ligne depuis lundi"
          : "sorti"
      : dansCombien(lundi, jour);
    nom.append(element("p", "lundi-quand", [quand, reglage.titre].filter(Boolean).join(" · ")));
    entete.append(nom);
    const resume = reglage.pause
      ? "Pas d'anecdotes"
      : sorti
        ? `${ordre.length} anecdote${ordre.length > 1 ? "s" : ""} · ${dureeLisible(mots)}`
        : `${dureeLisible(mots)} sur ${reglage.duree_cible} min`;
    entete.append(element("p", "lundi-total", resume));
    bloc.append(entete);

    if (!sorti && !reglage.pause && mots > 0) {
      const jauge = element("progress", `progress lundi-jauge`);
      jauge.max = 100;
      jauge.value = Math.min(100, Math.round((minutes(mots) / reglage.duree_cible) * 100));
      jauge.ariaLabel = `Lecture prévue : ${dureeLisible(mots)} sur ${reglage.duree_cible} minutes`;
      bloc.append(jauge);
      if (etat === "trop") {
        bloc.append(
          element("p", "lundi-alerte", "Trop long : déplace une anecdote sur un autre lundi."),
        );
      }
    }

    // Les dates qui comptent cette semaine, et des thèmes qui vont avec.
    if (!sorti) {
      for (const date of datesDuLundi(lundi)) {
        const ligne = element("p", "lundi-date");
        ligne.append(element("strong", "", date.nom), ` · ${nomDuJour(date.jour, jour)}`);
        const themes = date.themes.filter((slug) => themeDe(slug));
        if (themes.length) {
          const idees = bouton(
            "Des anecdotes qui vont avec",
            "btn-ghost",
            `${lundi}:idees-${date.nom}`,
          );
          idees.title = themes.map(titreTheme).join(", ");
          idees.addEventListener("click", () => outils.montrerAnecdotes({ themes, libres: true }));
          ligne.append(idees);
        }
        bloc.append(ligne);
      }
    }

    if (ordre.length) {
      const ouvrir = element(
        "a",
        `btn lundi-ouvrir ${prochain ? "btn-primary" : sorti ? "btn-sm btn-ghost" : "btn-sm btn-neutral"}`,
        "Ouvrir en grand",
      );
      ouvrir.ariaLabel = `Ouvrir en grand : ${nomDuJour(lundi, jour)}`;
      lienFocus(ouvrir, lundi, 1);
      bloc.append(ouvrir);
      const liste = element("ol", "lundi-anecdotes");
      liste.ariaLabel = `Anecdotes du ${nomDuJour(lundi, jour)}`;
      ordre.forEach((a, i) => liste.append(blocAnecdote(lundi, a, ordre, i, sorti)));
      bloc.append(liste);
    } else if (!reglage.pause) {
      bloc.append(
        element(
          "p",
          "lundi-vide",
          sorti ? "Aucune anecdote ce lundi-là." : "Rien de prévu pour l'instant.",
        ),
      );
    }
    // Remplir sans quitter le lundi : la réserve s'ouvre par-dessus.
    if (!sorti && !reglage.pause) {
      const ajouter = bouton("Ajouter depuis la réserve", "btn-outline", `${lundi}:ajouter`);
      ajouter.classList.add("lundi-ajouter");
      ajouter.addEventListener("click", () => void ajout.ouvrir(lundi));
      bloc.append(ajouter);
    }

    if (!sorti) bloc.append(blocReglages(lundi, reglage));
    return bloc;
  }

  function blocReglages(lundi: string, reglage: Reglage): HTMLDetailsElement {
    const details = element("details", "lundi-reglages");
    details.open = reglagesOuverts.has(lundi);
    details.addEventListener("toggle", () => {
      if (details.open) reglagesOuverts.add(lundi);
      else reglagesOuverts.delete(lundi);
    });
    details.append(element("summary", "", "Réglages du lundi"));
    const champs = element("div", "lundi-champs");

    const champTitre = element("label", "champ");
    const titre = element("input", "input input-sm w-full");
    Object.assign(titre, { maxLength: 120, value: reglage.titre ?? "", autocomplete: "off" });
    titre.placeholder = "Spécial Saint-Valentin…";
    titre.dataset.cle = `${lundi}:titre`;
    titre.addEventListener(
      "change",
      () => void regler(lundi, { titre: titre.value.trim() || null }),
    );
    champTitre.append(element("span", "", "Titre (facultatif)"), titre);

    const champCible = element("label", "champ");
    const cible = element("input", "input input-sm w-24");
    Object.assign(cible, {
      type: "number",
      min: "1",
      max: "240",
      value: String(reglage.duree_cible),
    });
    cible.dataset.cle = `${lundi}:cible`;
    cible.addEventListener("change", () => {
      const valeur = Math.round(Number(cible.value));
      if (valeur >= 1 && valeur <= 240) void regler(lundi, { duree_cible: valeur });
    });
    champCible.append(element("span", "", "Lecture visée (min)"), cible);

    const champPause = element("label", "champ champ-case");
    const pause = element("input", "toggle toggle-sm");
    pause.type = "checkbox";
    pause.checked = reglage.pause;
    pause.dataset.cle = `${lundi}:pause`;
    pause.addEventListener("change", () => void regler(lundi, { pause: pause.checked }));
    champPause.append(pause, element("span", "", "Pas d'anecdotes ce lundi"));

    champs.append(champTitre, champCible, champPause);
    details.append(champs);
    return details;
  }

  async function chargerPrevues(du: string, au: string): Promise<Anecdote[] | undefined> {
    const { data, error } = await supabase
      .from("anecdotes")
      .select(COLONNES)
      .gte("lundi", du)
      .lte("lundi", au)
      .order("lundi")
      .order("rang");
    return error ? undefined : (data as Anecdote[]);
  }

  function parLundi(anecdotes: Anecdote[], lundi: string): Anecdote[] {
    return anecdotes.filter((a) => a.lundi === lundi);
  }

  async function afficher(): Promise<void> {
    const numero = ++generation;
    const jour = aujourdhui();
    page.ariaBusy = "true";
    // Un onglet resté ouvert jusqu'au lundi : la bascule se fait aussi ici.
    await supabase.rpc("publier_lundis");
    const avenir = prochainsLundis(jour, horizon);
    const [lu, prevues, reserve] = await Promise.all([
      chargerCalendrier(jour),
      chargerPrevues(lundiDe(jour), avenir[avenir.length - 1]),
      supabase.from("anecdotes").select("mots").eq("statut", "retenue").is("lundi", null),
    ]);
    if (numero !== generation) return;
    page.ariaBusy = null;
    if (!lu || !prevues) {
      signaler(erreur, "Impossible de charger les lundis. Recharge la page.");
      return;
    }
    outils.quandCalendrierChange();

    listeSemaine.replaceChildren(blocLundi(lundiDe(jour), parLundi(prevues, lundiDe(jour)), jour));
    // Le prochain épisode : le premier lundi à venir qui n'est pas en pause.
    const prochain = avenir.find((l) => !reglageDe(l).pause);
    listeAVenir.replaceChildren(
      ...avenir.map((l) => blocLundi(l, parLundi(prevues, l), jour, l === prochain)),
    );

    // La réserve : les retenues pas encore prévues.
    const mots = ((reserve.data ?? []) as { mots: number }[]).reduce(
      (t, r) => t + (r.mots ?? 0),
      0,
    );
    const nombre = reserve.data?.length ?? 0;
    const cible = cibleHabituelle();
    const lundis = lundisDeReserve(mots, cible);
    reserveTexte.textContent = texteReserve(nombre, mots, cible);
    reserveConseil.hidden = lundis > 1;
    // Les lundis prêts à la suite, à partir de la semaine prochaine : l'avance réelle.
    const pret = (l: Remplissage) =>
      l.pause || ["plein", "trop"].includes(etatJauge(l.mots, l.duree_cible));
    const suivants = lundisAVenir(jour);
    const premierAPreparer = suivants.findIndex((l) => !pret(l));
    const suite = premierAPreparer === -1 ? suivants.length : premierAPreparer;
    avanceTexte.textContent =
      suite === 0
        ? "Le prochain lundi n'est pas encore plein."
        : `Prêts d'avance : ${suite} lundi${suite > 1 ? "s" : ""} à la suite.`;

    if (passes.open) await afficherPasses();
    // Ouvert, le mode focus suit ce qui a changé ; fermé, seule la navigation le rouvre.
    if (focus.estOuvert()) suivreAdresse();
  }

  async function afficherPasses(): Promise<void> {
    const jour = aujourdhui();
    // Sans celui de la semaine, déjà en tête de page.
    const lundis = lundisPasses(jour, nombrePasses + 1).slice(1);
    const prevues = await chargerPrevues(lundis[lundis.length - 1], lundis[0]);
    if (!prevues) {
      signaler(erreur, "Impossible de charger les lundis passés. Réessaie.");
      return;
    }
    listePasses.replaceChildren(...lundis.map((l) => blocLundi(l, parLundi(prevues, l), jour)));
  }

  let prevu: ReturnType<typeof setTimeout> | undefined;
  function rafraichirBientot(): void {
    clearTimeout(prevu);
    prevu = setTimeout(() => {
      if (!page.hidden) void afficher();
    }, 500);
  }

  return { afficher, rafraichirBientot, suivreAdresse, fermerFocus: () => focus.fermer() };
}
