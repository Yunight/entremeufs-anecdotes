import type { RealtimeChannel } from "@supabase/supabase-js";
import "./coulisses.css";
import { lesThemes, themeDe, titreTheme, vignette } from "./catalogue.ts";
import {
  type Anecdote,
  codePersonne,
  COLONNES,
  longueur,
  NOMS_STATUTS,
  STATUTS,
  type Statut,
} from "./donnees.ts";
import { brancherEquipe, COLONNES_MEMBRE, type Membre } from "./equipe.ts";
import { enCsv, enJson, nomDeFichier } from "./export.ts";
import {
  appliquerFiltres,
  ecrireFiltres,
  type Filtres,
  filtresActifs,
  lireFiltres,
} from "./filtres.ts";
import { brancherFormulaire, chargerCatalogue } from "./formulaire.ts";
import {
  brancherLundis,
  chargerCalendrier,
  etiquetteLundi,
  remplirChoixLundi,
  rangSuivant,
} from "./lundis.ts";
import { quandRevenue, signalerNouveautes } from "./pastille.ts";
import { supabase } from "./supabase.ts";

const PAR_PAGE = 50;
const PAR_EXPORT = 1000;

function trouver<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Élément #${id} introuvable`);
  return element as T;
}

const chargement = trouver("chargement");
const connexion = trouver("connexion");
const refus = trouver("refus");
const tableau = trouver("tableau");
const compte = trouver("compte");
const formEmail = trouver<HTMLFormElement>("form-email");
const lienEnvoye = trouver("lien-envoye");
const champEmail = trouver<HTMLInputElement>("email");
const erreurConnexion = trouver("erreur-connexion");
const formFiltres = trouver<HTMLFormElement>("filtres");
const liste = trouver<HTMLOListElement>("liste");
const vide = trouver("vide");
const plus = trouver<HTMLButtonElement>("plus");
const erreur = trouver("erreur");
const compteResultats = trouver("compte-resultats");
const reinitialiser = trouver<HTMLButtonElement>("reinitialiser");
const envoiActif = trouver<HTMLButtonElement>("envoi-actif");
const personneActif = trouver<HTMLButtonElement>("personne-actif");
const confirmer = trouver<HTMLDialogElement>("confirmer");
const modele = trouver<HTMLTemplateElement>("modele-carte");
const textesEntiers = trouver<HTMLInputElement>("textes-entiers");
const toutChoisir = trouver<HTMLButtonElement>("tout-choisir");
const barreSelection = trouver("selection");

// ---------- Écrans ----------

type Ecran = "chargement" | "connexion" | "refus" | "coulisses";
const menu = trouver("menu");
const pageEquipe = trouver("page-equipe");
const pageProfil = trouver("page-profil");
const pageFormulaire = trouver("page-formulaire");
const pageLundis = trouver("page-lundis");
const ongletFormulaire = trouver("onglet-formulaire");
const menuCompte = trouver<HTMLDetailsElement>("menu-compte");
// Le menu du compte se ferme d'un clic ailleurs ou avec Échap, comme un vrai menu.
document.addEventListener("click", (evenement) => {
  if (menuCompte.open && !menuCompte.contains(evenement.target as Node)) menuCompte.open = false;
});
document.addEventListener("keydown", (evenement) => {
  if (evenement.key !== "Escape" || !menuCompte.open) return;
  menuCompte.open = false;
  menuCompte.querySelector("summary")?.focus();
});

/** `nom` : ce qui s'affiche en haut à droite (le nom d'affichage, ou l'adresse si refusée). */
function montrer(ecran: Ecran, nom?: string): void {
  chargement.hidden = ecran !== "chargement";
  connexion.hidden = ecran !== "connexion";
  refus.hidden = ecran !== "refus";
  menu.hidden = ecran !== "coulisses";
  if (ecran === "coulisses") afficherPage();
  else {
    pageAffichee = undefined;
    lundis.fermerFocus();
    for (const page of [tableau, pageLundis, pageEquipe, pageProfil, pageFormulaire]) {
      page.hidden = true;
    }
  }
  compte.hidden = !nom;
  trouver("compte-nom").textContent = nom ?? "";
  // Pour qui n'est pas de l'équipe, pas de profil à ouvrir : seulement « Déconnexion ».
  trouver("lien-profil").hidden = ecran !== "coulisses";
  menuCompte.open = false;
}

// ---------- Pages : Anecdotes, Lundis, Équipe, Formulaire, Mon profil (selon l'ancre) ----------

type Page = "anecdotes" | "lundis" | "equipe" | "formulaire" | "profil";
function pageDemandee(): Page {
  const ancre = location.hash.slice(1);
  // Le formulaire public ne se règle que par une admin.
  if (ancre === "formulaire") return moi?.role === "admin" ? ancre : "anecdotes";
  // `#lundis/AAAA-MM-JJ/N` : la page Lundis, un lundi ouvert en grand.
  if (ancre === "lundis" || ancre.startsWith("lundis/")) return "lundis";
  return ancre === "equipe" || ancre === "profil" ? ancre : "anecdotes";
}

/** La page à l'écran : d'un lundi en grand à la page Lundis, rien à relire. */
let pageAffichee: Page | undefined;

let moi: Membre | undefined;
const equipe = brancherEquipe({
  trouver,
  signaler,
  demanderConfirmation,
  moi: () => moi,
  quandJeChange: (membre) => {
    moi = membre;
    trouver("compte-nom").textContent = membre.nom;
  },
});

const formulairePublic = brancherFormulaire({
  trouver,
  signaler,
  demanderConfirmation,
  moi: () => moi,
  quandThemesChangent: () => {
    construirePuces();
    afficherFiltres();
    // Les cartes déjà affichées prennent le nouveau titre et le nouveau dessin.
    for (const carte of liste.querySelectorAll<HTMLElement>(".carte")) {
      const anecdote = anecdoteDe.get(carte);
      const theme = anecdote && themeDe(anecdote.theme);
      if (!theme) continue;
      const titre = carte.querySelector(".carte-theme");
      if (titre) titre.textContent = theme.titre;
      const dessin = carte.querySelector<HTMLImageElement>(".carte-dessin");
      if (dessin) dessin.src = vignette(theme.dessin);
    }
    void chargerStatistiques();
  },
});

const lundis = brancherLundis({
  trouver,
  signaler,
  avantChangement: (id) => noterMonChangement(id),
  apresChangement: (ligne) => {
    const carte = carteDe(ligne.id);
    const anecdote = carte && anecdoteDe.get(carte);
    if (carte && anecdote) {
      Object.assign(anecdote, ligne);
      remplirCarte(carte, anecdote);
    }
    chargerStatistiquesBientot();
  },
  quandCalendrierChange: () => rafraichirChoixLundi(),
  demanderConfirmation,
  montrerAnecdotes: (choisis) => {
    changerFiltres({ ...lireFiltres(""), ...choisis });
    location.hash = "anecdotes";
    window.scrollTo({ top: 0 });
  },
});

function afficherPage(): void {
  const page = pageDemandee();
  tableau.hidden = page !== "anecdotes";
  pageLundis.hidden = page !== "lundis";
  pageEquipe.hidden = page !== "equipe";
  pageProfil.hidden = page !== "profil";
  pageFormulaire.hidden = page !== "formulaire";
  ongletFormulaire.hidden = moi?.role !== "admin";
  for (const lien of document.querySelectorAll<HTMLAnchorElement>("[data-page]")) {
    if (lien.dataset.page === page) lien.ariaCurrent = "page";
    else lien.ariaCurrent = null;
  }
  menuCompte.open = false;
  if (page === "lundis") {
    // L'adresse ouvre (ou ferme) le mode focus ; la page se charge en arrivant.
    lundis.suivreAdresse();
    if (pageAffichee !== "lundis") void lundis.afficher();
  } else lundis.fermerFocus();
  pageAffichee = page;
  if (page === "equipe") void equipe.afficherEquipe();
  if (page === "profil") equipe.afficherProfil();
  if (page === "formulaire") void formulairePublic.afficher();
}

window.addEventListener("hashchange", () => {
  if (menu.hidden) return;
  // « Précédent » ou un lien : la question ou la fenêtre ouverte par-dessus n'a plus lieu d'être.
  for (const fenetre of [confirmer, trouver<HTMLDialogElement>("ajout-reserve")]) {
    if (fenetre.open) fenetre.close();
  }
  afficherPage();
});

function signaler(zone: HTMLElement, message: string): void {
  zone.textContent = message;
  zone.hidden = message === "";
}

/**
 * Rejoue une petite animation CSS (classe `joue-…`), même si elle tourne déjà. Avec « réduire les
 * animations », le CSS les coupe : seul l'état final compte.
 */
function jouer(element: Element, classe: string, duree = 700): void {
  element.classList.remove(classe);
  // Lire la taille force le navigateur à repartir de zéro : l'animation rejoue.
  (element as HTMLElement).getBoundingClientRect();
  element.classList.add(classe);
  setTimeout(() => element.classList.remove(classe), duree);
}

/** La carte s'efface (fondu, puis se replie) avant de quitter la liste. */
function fairePartir(carte: HTMLElement): Promise<void> {
  carte.classList.add("s-en-va");
  return new Promise((fini) =>
    setTimeout(() => {
      carte.remove();
      fini();
    }, 260),
  );
}

// ---------- Connexion ----------

/** Demande un lien magique à Supabase. Renvoie faux (avec un message) si c'est impossible. */
async function envoyerLien(email: string): Promise<boolean> {
  // `shouldCreateUser: false` : seules les adresses déjà inscrites par l'équipe reçoivent un lien.
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: false, emailRedirectTo: `${location.origin}/coulisses/` },
  });
  // Même réponse que l'adresse existe ou non : la page ne dit pas qui fait partie de l'équipe.
  if (error?.status === 429) {
    signaler(
      erreurConnexion,
      "Trop de liens demandés : attends un peu, ou utilise le dernier lien reçu.",
    );
    return false;
  }
  if (error && error.status !== 400 && error.status !== 422) {
    signaler(
      erreurConnexion,
      "Impossible d'envoyer le lien pour l'instant. Réessaie dans une minute.",
    );
    return false;
  }
  signaler(erreurConnexion, "");
  return true;
}

formEmail.addEventListener("submit", async (evenement) => {
  evenement.preventDefault();
  const email = champEmail.value.trim().toLowerCase();
  if (!champEmail.checkValidity() || !email) {
    signaler(erreurConnexion, "Écris une adresse e-mail valide.");
    champEmail.focus();
    return;
  }
  signaler(erreurConnexion, "");
  // Le temps de la réponse : le bouton patiente (et ne part pas deux fois).
  const bouton = formEmail.querySelector<HTMLButtonElement>("button");
  if (bouton) {
    if (bouton.ariaBusy === "true") return;
    bouton.ariaBusy = "true";
  }
  const envoye = await envoyerLien(email);
  if (bouton) bouton.ariaBusy = null;
  if (!envoye) return;
  formEmail.hidden = true;
  lienEnvoye.hidden = false;
  const dessin = connexion.querySelector("img");
  if (dessin) jouer(dessin, "joue-coucou", 1200);
  const texte = trouver("lien-envoye-texte");
  texte.textContent = `Si ${email} fait partie de l'équipe, un e-mail vient de partir. Clique sur le lien qu’il contient pour entrer.`;
  texte.focus();
});

const renvoyer = trouver<HTMLButtonElement>("renvoyer");
renvoyer.addEventListener("click", async () => {
  renvoyer.disabled = true;
  if (await envoyerLien(champEmail.value.trim().toLowerCase())) {
    renvoyer.textContent = "Lien renvoyé";
  }
  // Une minute d'attente avant un autre envoi : la limite de Supabase.
  setTimeout(() => {
    renvoyer.disabled = false;
    renvoyer.textContent = "Renvoyer le lien";
  }, 60_000);
});

// Lien expiré ou déjà utilisé : Supabase revient avec l'erreur dans l'ancre de l'adresse.
const retour = new URLSearchParams(location.hash.slice(1));
if (retour.has("error")) {
  signaler(erreurConnexion, "Ce lien a expiré ou a déjà servi. Demande-en un autre.");
  history.replaceState(null, "", location.pathname + location.search);
}

trouver("autre-email").addEventListener("click", () => {
  lienEnvoye.hidden = true;
  formEmail.hidden = false;
  signaler(erreurConnexion, "");
  champEmail.focus();
});

trouver("deconnexion").addEventListener("click", () => {
  void supabase.auth.signOut();
});

// ---------- Filtres ----------

let filtres = lireFiltres(location.search);

type Puce = { slug: string; label: HTMLLabelElement; case_: HTMLInputElement; nombre: HTMLElement };
let puces: Puce[] = [];

/** Une puce par thème, masqués compris : leurs anecdotes restent à trier. */
function construirePuces(): void {
  const zone = trouver("themes");
  zone.replaceChildren();
  puces = lesThemes().map(({ slug, titre, dessin, actif }) => {
    const label = document.createElement("label");
    label.className = "puce";
    label.toggleAttribute("data-masque", !actif);
    if (!actif) label.title = "Masqué du formulaire";
    const case_ = Object.assign(document.createElement("input"), {
      type: "checkbox",
      name: "themes",
      value: slug,
    });
    const image = Object.assign(document.createElement("img"), {
      src: vignette(dessin),
      alt: "",
      width: 32,
      height: 32,
    });
    const nom = document.createElement("span");
    nom.className = "puce-nom";
    nom.textContent = titre;
    const nombre = document.createElement("span");
    nombre.className = "puce-nombre";
    label.append(case_, image, nom, nombre);
    zone.append(label);
    // L'état choisi passe par un attribut (et non `:has(:checked)` en CSS) : visible sur tous les
    // téléphones, même ceux dont le navigateur ne connaît pas `:has`.
    case_.addEventListener("change", () => label.toggleAttribute("data-choisie", case_.checked));
    return { slug, label, case_, nombre };
  });
}
construirePuces();

/** Remplit le formulaire de filtres depuis l'état. */
function afficherFiltres(): void {
  const champs = formFiltres.elements;
  (champs.namedItem("texte") as HTMLInputElement).value = filtres.texte;
  (champs.namedItem("statut") as HTMLSelectElement).value = filtres.statut;
  (champs.namedItem("favori") as HTMLInputElement).checked = filtres.favori;
  (champs.namedItem("libres") as HTMLInputElement).checked = filtres.libres;
  (champs.namedItem("du") as HTMLInputElement).value = filtres.du;
  (champs.namedItem("au") as HTMLInputElement).value = filtres.au;
  (champs.namedItem("tri") as HTMLSelectElement).value = filtres.tri;
  for (const { slug, label, case_ } of puces) {
    case_.checked = filtres.themes.includes(slug);
    label.toggleAttribute("data-choisie", case_.checked);
  }
  reinitialiser.hidden = !filtresActifs(filtres);
  envoiActif.hidden = !filtres.envoi;
  personneActif.hidden = !filtres.personne;
  personneActif.textContent = filtres.personne
    ? `Personne ${codePersonne(filtres.personne)} ✕`
    : "";
  for (const chiffre of document.querySelectorAll<HTMLButtonElement>(".chiffre")) {
    chiffre.ariaPressed = String(chiffre.dataset.statut === filtres.statut);
  }
}

/**
 * Lit le formulaire de filtres. L'envoi et la personne suivis n'y figurent pas : ils viennent d'un
 * bouton de carte.
 */
function lireFormulaire(): Filtres {
  const donnees = new FormData(formFiltres);
  const texte = (nom: string): string => {
    const valeur = donnees.get(nom);
    return typeof valeur === "string" ? valeur : "";
  };
  return lireFiltres(
    ecrireFiltres({
      texte: texte("texte"),
      themes: donnees.getAll("themes").filter((v) => typeof v === "string"),
      statut: texte("statut") as Statut | "",
      favori: donnees.has("favori"),
      libres: donnees.has("libres"),
      du: texte("du"),
      au: texte("au"),
      envoi: filtres.envoi,
      personne: filtres.personne,
      tri: donnees.get("tri") === "ancien" ? "ancien" : "recent",
    }),
  );
}

function changerFiltres(nouveaux: Filtres): void {
  filtres = nouveaux;
  history.replaceState(null, "", `${location.pathname}${ecrireFiltres(filtres)}${location.hash}`);
  afficherFiltres();
  void charger();
}

let attente: ReturnType<typeof setTimeout> | undefined;
formFiltres.addEventListener("input", (evenement) => {
  clearTimeout(attente);
  // On laisse finir la frappe avant de chercher.
  const delai = (evenement.target as HTMLElement).matches("[type=search]") ? 350 : 0;
  attente = setTimeout(() => changerFiltres(lireFormulaire()), delai);
});
formFiltres.addEventListener("submit", (evenement) => {
  evenement.preventDefault();
  clearTimeout(attente);
  changerFiltres(lireFormulaire());
});
reinitialiser.addEventListener("click", () => changerFiltres(lireFiltres("")));
envoiActif.addEventListener("click", () => changerFiltres({ ...filtres, envoi: "" }));
personneActif.addEventListener("click", () => changerFiltres({ ...filtres, personne: "" }));
for (const chiffre of document.querySelectorAll<HTMLButtonElement>(".chiffre")) {
  chiffre.addEventListener("click", () =>
    changerFiltres({ ...filtres, statut: (chiffre.dataset.statut ?? "") as Statut | "" }),
  );
}

// ---------- Statistiques ----------

async function chargerStatistiques(): Promise<void> {
  const { data, error } = await supabase.rpc("statistiques");
  if (error || !data) return;
  const lignes = data as { theme: string; statut: Statut; nombre: number }[];
  const somme = (garder: (l: (typeof lignes)[number]) => boolean) =>
    lignes.filter(garder).reduce((total, l) => total + Number(l.nombre), 0);
  for (const chiffre of document.querySelectorAll<HTMLButtonElement>(".chiffre")) {
    const statut = chiffre.dataset.statut;
    const valeur = somme((l) => !statut || l.statut === statut);
    const nombre = chiffre.querySelector("strong");
    const texte = valeur.toLocaleString("fr-FR");
    if (nombre && nombre.textContent !== texte) {
      // Le chiffre saute quand il change (pas au premier affichage).
      if (nombre.dataset.vu) jouer(nombre, "joue-pop");
      nombre.dataset.vu = "1";
      nombre.textContent = texte;
    }
    // « 1 nouvelle », « 2 nouvelles ».
    const libelle = chiffre.querySelector<HTMLElement>("span[data-un]");
    if (libelle) {
      libelle.dataset.plusieurs ??= libelle.textContent ?? "";
      libelle.textContent = valeur > 1 ? libelle.dataset.plusieurs : (libelle.dataset.un ?? "");
    }
  }
  for (const { slug, nombre } of puces) {
    nombre.textContent = String(somme((l) => l.theme === slug));
  }
}

// ---------- Liste ----------

let generation = 0;
let chargees = 0;

function requete(debut: number, fin: number) {
  const base = supabase.from("anecdotes").select(COLONNES, { count: "exact" });
  return appliquerFiltres(base, filtres).range(debut, fin);
}

const formatDate = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeStyle: "short" });
const formatRelatif = new Intl.RelativeTimeFormat("fr-FR", { numeric: "auto" });

function ilYA(iso: string): string {
  const secondes = (new Date(iso).getTime() - Date.now()) / 1000;
  const unites: [Intl.RelativeTimeFormatUnit, number][] = [
    ["day", 86_400],
    ["hour", 3600],
    ["minute", 60],
  ];
  for (const [unite, duree] of unites) {
    if (Math.abs(secondes) >= duree || unite === "minute") {
      if (unite === "day" && Math.abs(secondes) > 7 * 86_400)
        return formatDate.format(new Date(iso));
      return formatRelatif.format(Math.round(secondes / duree), unite);
    }
  }
  return "";
}

type Modifiable = Pick<Anecdote, "statut" | "favori" | "note" | "lundi" | "rang">;

/**
 * Dernière demande envoyée pour chaque champ de chaque anecdote. Deux clics rapprochés (statut puis
 * étoile) partent en même temps : la réponse du premier ne doit pas effacer le second à l'écran.
 */
const demandes = new WeakMap<Anecdote, Partial<Record<keyof Modifiable, number>>>();
let numeroDemande = 0;

/** Vrai si la base a pris le changement. */
async function modifier(
  carte: HTMLElement,
  anecdote: Anecdote,
  changement: Partial<Modifiable>,
): Promise<boolean> {
  const numero = ++numeroDemande;
  const champs = Object.keys(changement) as (keyof Modifiable)[];
  const dernieres = demandes.get(anecdote) ?? {};
  demandes.set(anecdote, dernieres);
  const avant: Partial<Modifiable> = {};
  for (const champ of champs) {
    Object.assign(avant, { [champ]: anecdote[champ] });
    dernieres[champ] = numero;
  }
  Object.assign(anecdote, changement);
  remplirCarte(carte, anecdote);
  noterMonChangement(anecdote.id);
  // On relit la ligne : la base y a noté qui l'a modifiée.
  const { data, error } = await supabase
    .from("anecdotes")
    .update(changement)
    .eq("id", anecdote.id)
    .select(COLONNES)
    .single();
  /** Champs qu'une demande plus récente a changés depuis : on n'y touche pas. */
  const depasses = new Set(
    (Object.keys(dernieres) as (keyof Modifiable)[]).filter((c) => (dernieres[c] ?? 0) > numero),
  );
  if (error || !data) {
    for (const champ of champs) {
      if (!depasses.has(champ)) Object.assign(anecdote, { [champ]: avant[champ] });
    }
    remplirCarte(carte, anecdote);
    signaler(erreur, "La modification n'est pas passée. Réessaie.");
    jouer(carte, "joue-refus");
    return false;
  }
  const lundiAvant = anecdote.lundi;
  const recue = { ...(data as Anecdote) } as Partial<Anecdote>;
  for (const champ of depasses) delete recue[champ];
  Object.assign(anecdote, recue);
  remplirCarte(carte, anecdote);
  signaler(erreur, "");
  // Prévue, écartée ou remise en nouvelle : la base a pu changer à la fois le statut et le lundi.
  if ("statut" in changement || "favori" in changement || "lundi" in changement) {
    void chargerStatistiques();
  }
  if ("lundi" in changement || "statut" in changement || lundiAvant !== anecdote.lundi) {
    void rafraichirCalendrier();
  }
  return true;
}

function remplirCarte(carte: HTMLElement, anecdote: Anecdote): void {
  carte.dataset.statut = anecdote.statut;
  const favori = carte.querySelector<HTMLButtonElement>(".carte-favori");
  if (favori) {
    favori.ariaPressed = String(anecdote.favori);
    favori.textContent = anecdote.favori ? "★" : "☆";
    favori.ariaLabel = anecdote.favori ? "Retirer des favorites" : "Mettre en favorite";
    favori.title = favori.ariaLabel;
  }
  for (const bouton of carte.querySelectorAll<HTMLButtonElement>(".carte-statuts button")) {
    bouton.ariaPressed = String(bouton.value === anecdote.statut);
  }
  const prevue = carte.querySelector<HTMLElement>(".carte-prevue");
  if (prevue) {
    prevue.textContent = etiquetteLundi(anecdote);
    prevue.hidden = !anecdote.lundi;
  }
  const choixLundi = carte.querySelector<HTMLSelectElement>(".carte-lundi select");
  if (choixLundi) remplirChoixLundi(choixLundi, anecdote);
  const modif = carte.querySelector(".carte-modif");
  if (modif) {
    modif.textContent =
      anecdote.modifie_le && anecdote.modifie_par
        ? `Modifiée par ${anecdote.modifie_par.split("@")[0]}`
        : "";
  }
}

function creerCarte(anecdote: Anecdote): HTMLElement {
  const fragment = modele.content.cloneNode(true) as DocumentFragment;
  const carte = fragment.querySelector<HTMLElement>(".carte");
  if (!carte) throw new Error("Modèle de carte incomplet");
  const q = <T extends HTMLElement>(selecteur: string) => {
    const element = carte.querySelector<T>(selecteur);
    if (!element) throw new Error(`${selecteur} introuvable`);
    return element;
  };
  carte.dataset.id = anecdote.id;
  anecdoteDe.set(carte, anecdote);
  const theme = themeDe(anecdote.theme);
  const dessin = q<HTMLImageElement>(".carte-dessin");
  if (theme) dessin.src = vignette(theme.dessin);
  else dessin.remove();
  q(".carte-theme").textContent = titreTheme(anecdote.theme);
  const date = q<HTMLTimeElement>(".carte-date");
  date.dateTime = anecdote.cree_le;
  date.textContent = ilYA(anecdote.cree_le);
  date.title = formatDate.format(new Date(anecdote.cree_le));
  const duree = longueur(anecdote.texte);
  if (duree) q(".carte-longueur").textContent = ` · ${duree}`;
  // Personne anonyme : un code court tiré de l'identifiant de son appareil.
  const memePersonne = q<HTMLButtonElement>(".carte-meme-personne");
  if (anecdote.auteur) {
    const auteur = anecdote.auteur;
    const code = codePersonne(auteur);
    q(".carte-personne").textContent = ` · Personne ${code}`;
    memePersonne.hidden = false;
    memePersonne.ariaLabel = `Toutes les anecdotes de la personne ${code}`;
    memePersonne.addEventListener("click", () => {
      changerFiltres({ ...lireFiltres(""), personne: auteur });
      window.scrollTo({ top: 0 });
    });
  }

  const choix = q<HTMLInputElement>(".carte-choix");
  choix.ariaLabel = `Sélectionner : ${titreTheme(anecdote.theme)}, ${date.textContent}`;
  choix.checked = selection.has(anecdote.id);
  choix.addEventListener("change", () => {
    if (choix.checked) selection.set(anecdote.id, anecdote);
    else selection.delete(anecdote.id);
    afficherSelection();
  });
  // Toujours en texte, jamais en HTML : une anecdote ne peut pas glisser de code dans la page.
  const texte = q(".carte-texte");
  texte.textContent = anecdote.texte;
  const suite = q<HTMLButtonElement>(".carte-suite");
  suite.addEventListener("click", () => {
    const ouvert = carte.toggleAttribute("data-deplie");
    suite.textContent = ouvert ? "Replier" : "Lire la suite";
  });

  // Le lundi où elle passera : la base la retient au passage.
  const choixLundi = q<HTMLSelectElement>(".carte-lundi select");
  choixLundi.addEventListener("change", () => {
    const lundi = choixLundi.value || null;
    const rang = lundi ? rangSuivant(lundi) : null;
    void modifier(carte, anecdote, { lundi, rang });
  });

  const favori = q<HTMLButtonElement>(".carte-favori");
  favori.addEventListener("click", () => {
    void modifier(carte, anecdote, { favori: !anecdote.favori });
    jouer(favori, anecdote.favori ? "joue-etoile" : "joue-retrait");
  });

  const statuts = q(".carte-statuts");
  statuts.ariaLabel = "Statut de l'anecdote";
  for (const statut of STATUTS) {
    const bouton = Object.assign(document.createElement("button"), {
      type: "button",
      value: statut,
      className: "btn btn-sm",
      textContent: NOMS_STATUTS[statut],
    });
    bouton.addEventListener("click", () => {
      if (anecdote.statut === statut) return;
      void modifier(carte, anecdote, { statut });
      jouer(bouton, "joue-pop");
      jouer(carte, "joue-statut", 900);
    });
    statuts.append(bouton);
  }

  const note = q<HTMLTextAreaElement>(".carte-note textarea");
  note.value = anecdote.note ?? "";
  const etatNote = q(".carte-note-etat");
  let effacerEtatNote: ReturnType<typeof setTimeout> | undefined;
  note.addEventListener("change", async () => {
    const valeur = note.value.trim() || null;
    if (valeur === anecdote.note) return;
    if (!(await modifier(carte, anecdote, { note: valeur }))) return;
    // Un petit « Enregistrée ✓ » : la note est bien partie, pas besoin de bouton.
    etatNote.textContent = valeur ? "Note enregistrée ✓" : "Note effacée ✓";
    jouer(etatNote, "joue-apparait", 2400);
    clearTimeout(effacerEtatNote);
    effacerEtatNote = setTimeout(() => (etatNote.textContent = ""), 2400);
  });

  q(".carte-envoi").addEventListener("click", () => {
    changerFiltres({ ...lireFiltres(""), envoi: anecdote.envoi });
    window.scrollTo({ top: 0 });
  });
  const copier = q<HTMLButtonElement>(".carte-copier");
  copier.addEventListener("click", async () => {
    await navigator.clipboard.writeText(anecdote.texte);
    copier.textContent = "Copiée ✓";
    copier.classList.add("est-fait");
    jouer(copier, "joue-pop");
    setTimeout(() => {
      copier.textContent = "Copier";
      copier.classList.remove("est-fait");
    }, 1500);
  });
  q(".carte-supprimer").addEventListener("click", async () => {
    const oui = await demanderConfirmation(
      "Supprimer cette anecdote ?",
      "Elle disparaît pour de bon, pour toute l'équipe.",
      "Supprimer",
    );
    if (oui) await supprimer([anecdote.id]);
  });

  remplirCarte(carte, anecdote);
  return carte;
}

// ---------- Suppression ----------

/** Ouvre la fenêtre de confirmation ; vrai si l'on confirme. */
function demanderConfirmation(titre: string, texte: string, bouton: string): Promise<boolean> {
  trouver("confirmer-titre").textContent = titre;
  trouver("confirmer-texte").textContent = texte;
  trouver("confirmer-ok").textContent = bouton;
  confirmer.returnValue = "";
  confirmer.showModal();
  // « Garder » a le focus : un Entrée machinal ne supprime rien.
  confirmer.querySelector<HTMLElement>("[autofocus]")?.focus();
  return new Promise((repondre) => {
    confirmer.addEventListener("close", () => repondre(confirmer.returnValue === "supprimer"), {
      once: true,
    });
  });
}

/** Par paquets : une adresse trop longue (des centaines d'identifiants) serait refusée. */
const PAR_SUPPRESSION = 100;

/**
 * Supprime pour de bon, puis recharge la liste et les chiffres. La base renvoie les lignes
 * vraiment supprimées : si elle en a refusé (droits retirés entre-temps), on le dit.
 */
async function supprimer(ids: string[]): Promise<void> {
  const supprimees = new Set<string>();
  let panne = false;
  for (const id of ids) noterMonChangement(id);
  for (let debut = 0; debut < ids.length; debut += PAR_SUPPRESSION) {
    const { data, error } = await supabase
      .from("anecdotes")
      .delete()
      .in("id", ids.slice(debut, debut + PAR_SUPPRESSION))
      .select("id");
    if (error) {
      panne = true;
      break;
    }
    for (const { id } of (data ?? []) as { id: string }[]) supprimees.add(id);
  }
  const departs: Promise<void>[] = [];
  for (const id of supprimees) {
    selection.delete(id);
    const carte = liste.querySelector<HTMLElement>(`.carte[data-id="${CSS.escape(id)}"]`);
    if (carte) departs.push(fairePartir(carte));
  }
  await Promise.all(departs);
  afficherSelection();
  if (supprimees.size) await Promise.all([chargerStatistiques(), charger()]);
  signaler(
    erreur,
    panne || supprimees.size < ids.length
      ? `La suppression n'est pas passée pour ${ids.length - supprimees.size} anecdote${
          ids.length - supprimees.size > 1 ? "s" : ""
        }. Réessaie.`
      : "",
  );
}

/** Montre « Lire la suite » seulement sous les textes vraiment coupés. */
function marquerTextesCoupes(): void {
  if (textesEntiers.checked) {
    for (const suite of liste.querySelectorAll<HTMLElement>(".carte-suite")) suite.hidden = true;
    return;
  }
  for (const carte of liste.querySelectorAll<HTMLElement>(".carte:not([data-deplie])")) {
    const texte = carte.querySelector<HTMLElement>(".carte-texte");
    const suite = carte.querySelector<HTMLButtonElement>(".carte-suite");
    if (texte && suite) suite.hidden = texte.scrollHeight <= texte.clientHeight + 1;
  }
}
addEventListener("resize", marquerTextesCoupes);
// La police de lecture arrive après le premier affichage et change la hauteur des textes.
void document.fonts.ready.then(marquerTextesCoupes);

// « Textes en entier » : plus aucune coupure, choix gardé d'une visite à l'autre.
const CLE_TEXTES_ENTIERS = "coulisses:textes-entiers";
textesEntiers.checked = localStorage.getItem(CLE_TEXTES_ENTIERS) === "oui";
function appliquerTextesEntiers(): void {
  liste.toggleAttribute("data-entier", textesEntiers.checked);
  if (textesEntiers.checked) localStorage.setItem(CLE_TEXTES_ENTIERS, "oui");
  else localStorage.removeItem(CLE_TEXTES_ENTIERS);
  marquerTextesCoupes();
}
textesEntiers.addEventListener("change", appliquerTextesEntiers);
appliquerTextesEntiers();

// ---------- Sélection à la main ----------

/** Les anecdotes cochées, gardées même quand les filtres changent. */
const selection = new Map<string, Anecdote>();

function afficherSelection(): void {
  const nombre = selection.size;
  barreSelection.hidden = nombre === 0;
  trouver("selection-nombre").textContent = `${nombre} sélectionnée${nombre > 1 ? "s" : ""}`;
  for (const choix of liste.querySelectorAll<HTMLInputElement>(".carte-choix")) {
    const id = choix.closest<HTMLElement>(".carte")?.dataset.id ?? "";
    choix.checked = selection.has(id);
  }
}

toutChoisir.addEventListener("click", () => {
  for (const choix of liste.querySelectorAll<HTMLInputElement>(".carte-choix:not(:checked)")) {
    choix.checked = true;
    choix.dispatchEvent(new Event("change"));
  }
});

trouver("selection-supprimer").addEventListener("click", async () => {
  const nombre = selection.size;
  const pluriel = nombre > 1 ? "s" : "";
  const oui = await demanderConfirmation(
    `Supprimer ${nombre} anecdote${pluriel} ?`,
    `${nombre > 1 ? "Elles disparaissent" : "Elle disparaît"} pour de bon, pour toute l'équipe. ` +
      "Pour en garder une trace, exporte la sélection avant.",
    nombre > 1 ? `Supprimer les ${nombre}` : "Supprimer",
  );
  if (oui) await supprimer([...selection.keys()]);
});

trouver("selection-vider").addEventListener("click", () => {
  selection.clear();
  afficherSelection();
});

/** Dans l'ordre des dates, plus récentes d'abord, quel que soit l'ordre des clics. */
function anecdotesChoisies(): Anecdote[] {
  return [...selection.values()].sort((a, b) => b.cree_le.localeCompare(a.cree_le));
}

async function charger(suite = false): Promise<void> {
  const numero = ++generation;
  const debut = suite ? chargees : 0;
  plus.ariaBusy = "true";
  if (!suite) liste.ariaBusy = "true";
  const { data, count, error } = await requete(debut, debut + PAR_PAGE - 1);
  // Une recherche plus récente est partie entre-temps : on laisse sa place.
  if (numero !== generation) return;
  plus.ariaBusy = null;
  liste.ariaBusy = null;
  if (error) {
    signaler(erreur, "Impossible de charger les anecdotes. Recharge la page.");
    return;
  }
  signaler(erreur, "");
  const anecdotes = (data ?? []) as Anecdote[];
  if (!suite) liste.replaceChildren();
  const cartes = anecdotes.map(creerCarte);
  // Elles arrivent les unes après les autres (les premières seulement : pas d'attente au bout).
  cartes.slice(0, 8).forEach((carte, i) => {
    carte.style.setProperty("--i", String(i));
    jouer(carte, "joue-entree", 900);
  });
  liste.append(...cartes);
  chargees = debut + anecdotes.length;
  totalResultats = count ?? chargees;
  afficherTotal();
  marquerTextesCoupes();
}

let totalResultats = 0;

function afficherTotal(): void {
  const total = totalResultats;
  compteResultats.textContent =
    total === 0
      ? "Aucune anecdote"
      : `${total.toLocaleString("fr-FR")} anecdote${total > 1 ? "s" : ""}`;
  vide.hidden = total !== 0;
  plus.hidden = chargees >= total;
  toutChoisir.hidden = total === 0;
}

plus.addEventListener("click", () => void charger(true));

// ---------- Export ----------

async function toutCharger(): Promise<Anecdote[]> {
  const toutes: Anecdote[] = [];
  for (let debut = 0; ; debut += PAR_EXPORT) {
    const { data, error } = await requete(debut, debut + PAR_EXPORT - 1);
    if (error) throw error;
    toutes.push(...((data ?? []) as Anecdote[]));
    if (!data || data.length < PAR_EXPORT) return toutes;
  }
}

function telecharger(contenu: string, type: string, nom: string): void {
  const lien = document.createElement("a");
  lien.href = URL.createObjectURL(new Blob([contenu], { type }));
  lien.download = nom;
  lien.click();
  setTimeout(() => URL.revokeObjectURL(lien.href), 10_000);
}

for (const [id, format] of [
  ["export-csv", "csv"],
  ["export-json", "json"],
] as const) {
  const bouton = trouver<HTMLButtonElement>(id);
  bouton.addEventListener("click", async () => {
    if (bouton.ariaBusy) return;
    bouton.ariaBusy = "true";
    try {
      const anecdotes = await toutCharger();
      if (format === "csv")
        telecharger(enCsv(anecdotes), "text/csv;charset=utf-8", nomDeFichier("csv"));
      else telecharger(enJson(anecdotes), "application/json", nomDeFichier("json"));
    } catch {
      signaler(erreur, "L'export n'a pas marché. Réessaie.");
    } finally {
      bouton.ariaBusy = null;
    }
  });
}

trouver("selection-csv").addEventListener("click", () => {
  telecharger(
    enCsv(anecdotesChoisies()),
    "text/csv;charset=utf-8",
    nomDeFichier("csv", new Date(), true),
  );
});
trouver("selection-json").addEventListener("click", () => {
  telecharger(
    enJson(anecdotesChoisies()),
    "application/json",
    nomDeFichier("json", new Date(), true),
  );
});

// ---------- Calendrier des lundis ----------

/** Les choix de lundi des cartes affichées suivent le remplissage des lundis. */
function rafraichirChoixLundi(): void {
  for (const carte of liste.querySelectorAll<HTMLElement>(".carte")) {
    const anecdote = anecdoteDe.get(carte);
    const choix = carte.querySelector<HTMLSelectElement>(".carte-lundi select");
    // Pas sous les doigts de qui est en train de choisir.
    if (anecdote && choix && document.activeElement !== choix) remplirChoixLundi(choix, anecdote);
  }
}

async function rafraichirCalendrier(): Promise<void> {
  if (await chargerCalendrier()) rafraichirChoixLundi();
}

let calendrierPrevu: ReturnType<typeof setTimeout> | undefined;
/** Une autre personne a prévu, déplacé ou retiré une anecdote : le calendrier se relit. */
function calendrierBientot(): void {
  clearTimeout(calendrierPrevu);
  calendrierPrevu = setTimeout(() => void rafraichirCalendrier(), 500);
  lundis.rafraichirBientot();
}

// ---------- Temps réel ----------

/** Les données derrière chaque carte affichée, pour la mettre à jour quand une autre la change. */
const anecdoteDe = new WeakMap<Element, Anecdote>();
const carteDe = (id: string) =>
  liste.querySelector<HTMLElement>(`.carte[data-id="${CSS.escape(id)}"]`);

/** Combien de temps l'encart « Nouveau » / « Modifiée » reste sur la carte. */
const DUREE_ENCART = 8000;

/**
 * Anecdotes que je viens de modifier ou de supprimer : l'écho de mes propres changements revient
 * par le temps réel, il ne faut pas l'afficher comme venant des autres.
 */
const mesChangements = new Map<string, number>();
function noterMonChangement(id: string): void {
  mesChangements.set(id, Date.now());
}
function vientDeMoi(id: string, modifiePar?: string | null): boolean {
  const quand = mesChangements.get(id);
  if (quand === undefined || Date.now() - quand > 10_000) return false;
  return modifiePar === undefined || modifiePar === moi?.nom;
}

/** L'encart attend le retour sur l'onglet : vu pour de vrai, pas effacé pendant l'absence. */
function poserEncart(carte: HTMLElement, texte: string): void {
  quandRevenue(() => {
    if (carte.isConnected) poserEncartMaintenant(carte, texte);
  });
}

function poserEncartMaintenant(carte: HTMLElement, texte: string): void {
  carte.querySelector(".carte-encart")?.remove();
  const encart = Object.assign(document.createElement("span"), {
    className: "carte-encart",
    textContent: texte,
  });
  carte.prepend(encart);
  setTimeout(() => encart.remove(), DUREE_ENCART);
}

const annonce = trouver("annonce-temps-reel");
function annoncer(message: string): void {
  annonce.textContent = "";
  // Un temps de pause : un lecteur d'écran relit le même message s'il revient.
  setTimeout(() => (annonce.textContent = message), 50);
}

let statsPrevues: ReturnType<typeof setTimeout> | undefined;
function chargerStatistiquesBientot(): void {
  clearTimeout(statsPrevues);
  statsPrevues = setTimeout(() => void chargerStatistiques(), 500);
}

/** Les arrivées groupées (un envoi = plusieurs anecdotes d'un coup) : une seule lecture. */
let arrivees: string[] = [];
let arriveesPrevues: ReturnType<typeof setTimeout> | undefined;

function recevoirArrivee(id: string): void {
  // Onglet en arrière-plan : pastille sur l'icône et nombre dans le titre.
  signalerNouveautes(1);
  arrivees.push(id);
  clearTimeout(arriveesPrevues);
  arriveesPrevues = setTimeout(() => void afficherArrivees(), 400);
}

async function afficherArrivees(): Promise<void> {
  const ids = arrivees;
  arrivees = [];
  chargerStatistiquesBientot();
  const numero = generation;
  const trouvees: Anecdote[] = [];
  // La base dit lesquelles passent les filtres en cours (recherche comprise).
  for (let debut = 0; debut < ids.length; debut += PAR_PAGE) {
    const lot = supabase
      .from("anecdotes")
      .select(COLONNES)
      .in("id", ids.slice(debut, debut + PAR_PAGE));
    const { data, error } = await appliquerFiltres(lot, filtres);
    if (error) return;
    trouvees.push(...((data ?? []) as Anecdote[]));
  }
  // La liste a été rechargée entre-temps : elle les contient déjà.
  if (numero !== generation) return;
  const nouvelles = trouvees.filter(({ id }) => !carteDe(id));
  if (!nouvelles.length) return;
  totalResultats += nouvelles.length;
  // En tête des plus récentes ; en fin de liste pour les plus anciennes d'abord, si on y est.
  const enTete = filtres.tri === "recent";
  if (enTete || chargees >= totalResultats - nouvelles.length) {
    const cartes = nouvelles.map(creerCarte);
    if (enTete) liste.prepend(...cartes);
    else liste.append(...cartes);
    chargees += cartes.length;
    for (const carte of cartes) poserEncart(carte, "Nouveau");
    marquerTextesCoupes();
  }
  afficherTotal();
  annoncer(
    nouvelles.length > 1 ? `${nouvelles.length} nouvelles anecdotes` : "Une nouvelle anecdote",
  );
}

/** Seules les colonnes connues passent : le reste de la ligne n'a rien à faire à l'écran. */
const CHAMPS = COLONNES.split(",").map((c) => c.trim()) as (keyof Anecdote)[];

function recevoirModification(ligne: Partial<Anecdote>): void {
  if (!ligne.id || vientDeMoi(ligne.id, ligne.modifie_par)) return;
  chargerStatistiquesBientot();
  const carte = carteDe(ligne.id);
  const anecdote = carte && anecdoteDe.get(carte);
  if (!carte || !anecdote) return;
  for (const champ of CHAMPS) {
    if (champ in ligne) Object.assign(anecdote, { [champ]: ligne[champ] });
  }
  remplirCarte(carte, anecdote);
  // La note : pas sous les doigts de qui est en train de l'écrire.
  const note = carte.querySelector("textarea");
  if (note && document.activeElement !== note) note.value = anecdote.note ?? "";
  poserEncart(carte, "Modifiée");
  annoncer(`Anecdote modifiée par ${anecdote.modifie_par ?? "l'équipe"}`);
}

function recevoirSuppression(id: string | undefined): void {
  if (!id || vientDeMoi(id)) return;
  chargerStatistiquesBientot();
  const carte = carteDe(id);
  if (!carte) return;
  void fairePartir(carte);
  selection.delete(id);
  afficherSelection();
  chargees -= 1;
  totalResultats -= 1;
  afficherTotal();
}

let canal: RealtimeChannel | undefined;

function ecouter(): void {
  if (canal) return;
  canal = supabase
    .channel("coulisses-anecdotes")
    .on<Anecdote>(
      "postgres_changes",
      { event: "*", schema: "public", table: "anecdotes" },
      (changement) => {
        if (!ouvert) return;
        calendrierBientot();
        if (changement.eventType === "INSERT") recevoirArrivee(changement.new.id);
        else if (changement.eventType === "UPDATE") recevoirModification(changement.new);
        else recevoirSuppression(changement.old.id);
      },
    )
    .subscribe();
}

function arreterDEcouter(): void {
  if (canal) void supabase.removeChannel(canal);
  canal = undefined;
}

// ---------- Démarrage ----------

let ouvert = false;

/**
 * Au chargement, Supabase annonce la session deux fois de suite (INITIAL_SESSION puis SIGNED_IN) :
 * une seule lecture pour les deux.
 */
let entreeEnCours: { id: string; promesse: Promise<void> } | undefined;
function entrerUneFois(id: string, email: string): Promise<void> {
  if (entreeEnCours?.id === id) return entreeEnCours.promesse;
  const promesse = entrer(id, email).finally(() => {
    if (entreeEnCours?.promesse === promesse) entreeEnCours = undefined;
  });
  entreeEnCours = { id, promesse };
  return promesse;
}

async function entrer(id: string, email: string): Promise<void> {
  // Sa ligne dans l'équipe : absente pour qui n'en fait pas partie (la base ne montre rien).
  const { data, error } = await supabase
    .from("equipe")
    .select(COLONNES_MEMBRE)
    .eq("user_id", id)
    .maybeSingle();
  if (error) {
    montrer("connexion");
    signaler(erreurConnexion, "Impossible de joindre la base. Recharge la page.");
    return;
  }
  if (!data) {
    moi = undefined;
    montrer("refus", email);
    return;
  }
  // Déjà entrée (Supabase redit « connectée » à chaque retour sur l'onglet) : on met seulement à
  // jour son nom, sans réafficher la page, pour ne pas effacer ce qu'elle est en train d'écrire.
  const dejaLa = ouvert && moi?.user_id === id;
  moi = data as Membre;
  if (dejaLa) {
    trouver("compte-nom").textContent = moi.nom;
    return;
  }
  montrer("coulisses", moi.nom);
  if (ouvert) return;
  ouvert = true;
  // Les thèmes à jour (ajoutés, renommés, masqués) : sinon, ceux écrits dans le code.
  if (await chargerCatalogue()) construirePuces();
  afficherFiltres();
  ecouter();
  // Le lundi de la sortie, les anecdotes prévues passent « lues à l'antenne » (une fois pour toutes).
  await supabase.rpc("publier_lundis");
  await Promise.all([chargerStatistiques(), chargerCalendrier(), charger()]);
  rafraichirChoixLundi();
}

supabase.auth.onAuthStateChange((evenement, session) => {
  // Hors de la boucle de Supabase : ses appels ne doivent pas attendre ici.
  setTimeout(() => {
    if (evenement === "TOKEN_REFRESHED") return;
    if (!session?.user.email) {
      moi = undefined;
      ouvert = false;
      arreterDEcouter();
      liste.replaceChildren();
      selection.clear();
      afficherSelection();
      lienEnvoye.hidden = true;
      formEmail.hidden = false;
      montrer("connexion");
      return;
    }
    // USER_UPDATED : l'adresse a peut-être changé, on relit sa ligne.
    void entrerUneFois(session.user.id, session.user.email);
  });
});
