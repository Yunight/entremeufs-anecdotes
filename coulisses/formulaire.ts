/**
 * Page « Formulaire » des coulisses (admins) : les thèmes du formulaire public. Ajouter, modifier,
 * changer l'ordre, masquer, supprimer un thème sans anecdote, choisir ou téléverser un dessin.
 * La base vérifie les droits : une non-admin ne peut rien changer, même en passant outre la page.
 */
import { COLONNES_THEME, DESSINS, NOMS_MOUVEMENTS, slugDepuisTitre } from "../src/themes.ts";
import { lesThemes, remplacerThemes, type ThemeComplet, vignette } from "./catalogue.ts";
import type { Membre } from "./equipe.ts";
import { supabase } from "./supabase.ts";

/** Dossier du stockage Supabase où vont les dessins téléversés (servis sous `/dessins/`). */
const DOSSIER = "dessins";
/** Côté le plus long d'un dessin téléversé : assez pour le grand dessin, léger à charger. */
const COTE_MAX = 600;
const POIDS_MAX = 1024 * 1024;

/** Relit tous les thèmes, visibles ou non. Renvoie `false` si la base n'a pas répondu. */
export async function chargerCatalogue(): Promise<boolean> {
  const { data, error } = await supabase.from("themes").select(COLONNES_THEME).order("ordre");
  if (error || !data?.length) return false;
  remplacerThemes(data);
  return true;
}

type Outils = {
  trouver: <T extends HTMLElement>(id: string) => T;
  signaler: (zone: HTMLElement, message: string) => void;
  demanderConfirmation: (titre: string, texte: string, bouton: string) => Promise<boolean>;
  moi: () => Membre | undefined;
  /** Les thèmes ont changé : les filtres et les cartes se mettent à jour. */
  quandThemesChangent: () => void;
};

/** Réduit l'image et la convertit en webp (ou png, si le navigateur ne sait pas écrire le webp). */
async function preparerDessin(fichier: File): Promise<Blob> {
  const image = await createImageBitmap(fichier);
  const echelle = Math.min(1, COTE_MAX / Math.max(image.width, image.height));
  const toile = document.createElement("canvas");
  toile.width = Math.max(1, Math.round(image.width * echelle));
  toile.height = Math.max(1, Math.round(image.height * echelle));
  toile.getContext("2d")?.drawImage(image, 0, 0, toile.width, toile.height);
  image.close();
  const enFormat = (type: string) => new Promise<Blob | null>((ok) => toile.toBlob(ok, type, 0.86));
  const webp = await enFormat("image/webp");
  const blob = webp?.type === "image/webp" ? webp : await enFormat("image/png");
  if (!blob) throw new Error("image illisible");
  return blob;
}

export function brancherFormulaire(outils: Outils): { afficher: () => Promise<void> } {
  const { trouver, signaler, demanderConfirmation, moi, quandThemesChangent } = outils;
  const liste = trouver<HTMLOListElement>("liste-themes");
  const erreur = trouver("erreur-formulaire");
  const form = trouver<HTMLFormElement>("form-theme");
  const titreForm = trouver("form-theme-titre");
  const choixDessins = trouver("choix-dessins");
  const televerser = trouver<HTMLInputElement>("televerser");
  const etat = trouver("etat-theme");
  const supprimerBouton = trouver<HTMLButtonElement>("supprimer-theme");
  const ajouter = trouver<HTMLButtonElement>("ajouter-theme");
  const champ = <T extends Element>(nom: string) => form.elements.namedItem(nom) as T;

  const mouvements = champ<HTMLSelectElement>("mouvement");
  for (const [valeur, nom] of Object.entries(NOMS_MOUVEMENTS))
    mouvements.append(new Option(nom, valeur));

  /** Le thème en cours de modification ; `null` pour un nouveau. */
  let enCours: ThemeComplet | null = null;
  /** Les dessins déjà téléversés, lus dans le stockage. */
  let televerses: string[] = [];

  // ---------- La liste ----------

  async function afficher(): Promise<void> {
    if (moi()?.role !== "admin") return;
    liste.ariaBusy = "true";
    const [lu] = await Promise.all([chargerCatalogue(), chargerTeleverses()]);
    liste.ariaBusy = null;
    if (!lu) {
      signaler(erreur, "Impossible de charger les thèmes. Recharge la page.");
      return;
    }
    signaler(erreur, "");
    dessinerListe();
    quandThemesChangent();
  }

  async function chargerTeleverses(): Promise<void> {
    const { data } = await supabase.storage
      .from(DOSSIER)
      .list("", { limit: 200, sortBy: { column: "created_at", order: "desc" } });
    televerses = (data ?? [])
      .map(({ name }) => `/dessins/${name}`)
      .filter((chemin) => /\.(webp|png)$/.test(chemin));
  }

  function dessinerListe(): void {
    const themes = lesThemes();
    liste.replaceChildren(...themes.map((theme, i) => ligneTheme(theme, i, themes.length)));
  }

  function ligneTheme(theme: ThemeComplet, i: number, total: number): HTMLLIElement {
    const ligne = document.createElement("li");
    ligne.className = "membre ligne-theme";
    ligne.dataset.slug = theme.slug;
    ligne.toggleAttribute("data-masque", !theme.actif);

    const image = Object.assign(document.createElement("img"), {
      src: vignette(theme.dessin),
      alt: "",
      width: 48,
      height: 48,
    });
    const identite = document.createElement("div");
    identite.className = "membre-identite";
    const nom = document.createElement("strong");
    nom.textContent = theme.titre;
    const detail = document.createElement("span");
    detail.textContent = theme.actif ? (theme.sousTitre ?? theme.invite) : "Masqué du formulaire";
    identite.append(nom, detail);

    const bouton = (texte: string, etiquette: string, action: () => void, inactif = false) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "btn btn-sm btn-ghost";
      b.textContent = texte;
      b.ariaLabel = etiquette;
      b.disabled = inactif;
      b.addEventListener("click", action);
      return b;
    };
    const visible = Object.assign(document.createElement("input"), {
      type: "checkbox",
      className: "toggle toggle-sm",
      checked: theme.actif,
    });
    visible.ariaLabel = `${theme.titre} : visible sur le formulaire`;
    visible.addEventListener("change", () => void rendreVisible(theme, visible));

    const actions = document.createElement("div");
    actions.className = "membre-actions";
    actions.append(
      bouton("▲", `Monter ${theme.titre}`, () => void deplacer(i, -1), i === 0),
      bouton("▼", `Descendre ${theme.titre}`, () => void deplacer(i, 1), i === total - 1),
      visible,
      bouton("Modifier", `Modifier ${theme.titre}`, () => ouvrir(theme)),
    );
    ligne.append(image, identite, actions);
    return ligne;
  }

  async function rendreVisible(theme: ThemeComplet, interrupteur: HTMLInputElement): Promise<void> {
    const { error } = await supabase
      .from("themes")
      .update({ actif: interrupteur.checked })
      .eq("slug", theme.slug);
    if (error) {
      interrupteur.checked = theme.actif;
      signaler(erreur, "Ça n'a pas changé. Réessaie.");
      return;
    }
    signaler(erreur, "");
    await apresChangement(theme.slug, "toggle");
  }

  /** Échange un thème avec son voisin. Les ordres sont réécrits 1, 2, 3… pour rester propres. */
  async function deplacer(i: number, sens: -1 | 1): Promise<void> {
    const themes = [...lesThemes()];
    const j = i + sens;
    if (j < 0 || j >= themes.length) return;
    [themes[i], themes[j]] = [themes[j], themes[i]];
    liste.ariaBusy = "true";
    const changements = themes
      .map((theme, k) => ({ theme, ordre: k + 1 }))
      .filter(({ theme, ordre }) => theme.ordre !== ordre);
    const resultats = await Promise.all(
      changements.map(({ theme, ordre }) =>
        supabase.from("themes").update({ ordre }).eq("slug", theme.slug),
      ),
    );
    liste.ariaBusy = null;
    signaler(
      erreur,
      resultats.some(({ error }) => error) ? "L'ordre n'a pas changé. Réessaie." : "",
    );
    const bouge = themes[j];
    await apresChangement(bouge.slug, sens < 0 ? "Monter" : "Descendre");
  }

  /** Relit les thèmes, redessine la liste et rend le focus au même endroit. */
  async function apresChangement(slug: string, viser: string): Promise<void> {
    await chargerCatalogue();
    dessinerListe();
    quandThemesChangent();
    const ligne = liste.querySelector<HTMLElement>(`[data-slug="${CSS.escape(slug)}"]`);
    const cible =
      viser === "toggle"
        ? ligne?.querySelector<HTMLElement>(".toggle")
        : [...(ligne?.querySelectorAll<HTMLButtonElement>("button") ?? [])].find(
            (b) => b.ariaLabel?.startsWith(viser) && !b.disabled,
          );
    (cible ?? ligne?.querySelector<HTMLElement>("button:not(:disabled)"))?.focus();
  }

  // ---------- Le formulaire d'un thème ----------

  function dessinerChoixDessins(choisi: string): void {
    const tous = [
      ...new Set([...DESSINS, ...televerses, ...lesThemes().map((t) => t.dessin), choisi]),
    ];
    choixDessins.replaceChildren(
      ...tous.map((dessin, i) => {
        const label = document.createElement("label");
        label.className = "choix-dessin";
        const radio = Object.assign(document.createElement("input"), {
          type: "radio",
          name: "dessin",
          value: dessin,
          checked: dessin === choisi,
          className: "sr-only",
        });
        radio.ariaLabel = dessin.startsWith("/") ? `Dessin téléversé ${i + 1}` : `Dessin ${dessin}`;
        const image = Object.assign(document.createElement("img"), {
          src: vignette(dessin),
          alt: "",
          width: 56,
          height: 56,
          loading: "lazy",
        });
        label.append(radio, image);
        return label;
      }),
    );
  }

  function ouvrir(theme: ThemeComplet | null): void {
    enCours = theme;
    form.reset();
    signaler(etat, "");
    titreForm.textContent = theme ? `Modifier « ${theme.titre} »` : "Nouveau thème";
    champ<HTMLInputElement>("titre").value = theme?.titre ?? "";
    champ<HTMLTextAreaElement>("sous_titre").value = theme?.sousTitre ?? "";
    champ<HTMLInputElement>("invite").value = theme?.invite ?? "";
    mouvements.value = theme?.mouvement ?? "balancier";
    champ<HTMLInputElement>("actif").checked = theme?.actif ?? true;
    const libres = DESSINS.filter((d) => !lesThemes().some((t) => t.dessin === d));
    dessinerChoixDessins(theme?.dessin ?? libres[0] ?? DESSINS[0]);
    supprimerBouton.hidden = !theme;
    form.hidden = false;
    ajouter.hidden = true;
    form.scrollIntoView({ block: "start", behavior: "instant" });
    titreForm.focus({ preventScroll: true });
  }

  function fermer(): void {
    const slug = enCours?.slug;
    form.hidden = true;
    ajouter.hidden = false;
    enCours = null;
    const ligne = slug && liste.querySelector<HTMLElement>(`[data-slug="${CSS.escape(slug)}"]`);
    (ligne ? ligne.querySelector<HTMLElement>("button:last-child") : ajouter)?.focus();
  }

  ajouter.addEventListener("click", () => ouvrir(null));
  trouver("annuler-theme").addEventListener("click", fermer);

  televerser.addEventListener("change", async () => {
    const fichier = televerser.files?.[0];
    televerser.value = "";
    if (!fichier) return;
    signaler(etat, "Préparation du dessin…");
    let blob: Blob;
    try {
      blob = await preparerDessin(fichier);
    } catch {
      signaler(etat, "Cette image n'a pas pu être lue. Essaie un fichier PNG, JPEG ou WebP.");
      return;
    }
    if (blob.size > POIDS_MAX) {
      signaler(etat, "Ce dessin est trop lourd, même réduit. Essaie une image plus simple.");
      return;
    }
    const extension = blob.type === "image/webp" ? "webp" : "png";
    const base = slugDepuisTitre(champ<HTMLInputElement>("titre").value || "dessin", new Set());
    const nom = `${base.slice(0, 40)}-${crypto.randomUUID().slice(0, 8)}.${extension}`;
    const { error } = await supabase.storage
      .from(DOSSIER)
      .upload(nom, blob, { contentType: blob.type, cacheControl: "31536000", upsert: false });
    if (error) {
      signaler(etat, "Le dessin n'est pas parti. Réessaie.");
      return;
    }
    const chemin = `/dessins/${nom}`;
    televerses.unshift(chemin);
    dessinerChoixDessins(chemin);
    signaler(etat, "Dessin ajouté. N'oublie pas d'enregistrer.");
  });

  form.addEventListener("submit", async (evenement) => {
    evenement.preventDefault();
    const titre = champ<HTMLInputElement>("titre").value.trim();
    if (!titre) {
      signaler(etat, "Il faut un titre.");
      champ<HTMLInputElement>("titre").focus();
      return;
    }
    const dessin = new FormData(form).get("dessin");
    const valeurs = {
      titre,
      sous_titre: champ<HTMLTextAreaElement>("sous_titre").value.trim() || null,
      invite: champ<HTMLInputElement>("invite").value.trim(),
      dessin: typeof dessin === "string" ? dessin : DESSINS[0],
      mouvement: mouvements.value,
      actif: champ<HTMLInputElement>("actif").checked,
    };
    const bouton = form.querySelector<HTMLButtonElement>("button:not([type])");
    if (bouton) bouton.ariaBusy = "true";
    let slug: string;
    let resultat;
    if (enCours) {
      slug = enCours.slug;
      resultat = await supabase.from("themes").update(valeurs).eq("slug", slug).select("slug");
    } else {
      const themes = lesThemes();
      slug = slugDepuisTitre(titre, new Set(themes.map((t) => t.slug)));
      const ordre = Math.max(0, ...themes.map((t) => t.ordre)) + 1;
      resultat = await supabase
        .from("themes")
        .insert({ slug, ordre, ...valeurs })
        .select("slug");
    }
    if (bouton) bouton.ariaBusy = null;
    if (resultat.error || !resultat.data?.length) {
      signaler(
        etat,
        resultat.error?.code === "23505"
          ? "Un thème porte déjà ce nom. Change un peu le titre."
          : "Ça n'est pas enregistré. Vérifie les champs et réessaie.",
      );
      return;
    }
    await chargerCatalogue();
    dessinerListe();
    quandThemesChangent();
    enCours = lesThemes().find((t) => t.slug === slug) ?? null;
    fermer();
    signaler(erreur, "");
  });

  supprimerBouton.addEventListener("click", async () => {
    const theme = enCours;
    if (!theme) return;
    const oui = await demanderConfirmation(
      `Supprimer « ${theme.titre} » ?`,
      "Il disparaît du formulaire et des coulisses. Impossible s'il a déjà reçu des anecdotes : " +
        "masque-le plutôt.",
      "Supprimer",
    );
    if (!oui) return;
    const { error, data } = await supabase
      .from("themes")
      .delete()
      .eq("slug", theme.slug)
      .select("slug");
    if (error || !data?.length) {
      signaler(
        etat,
        error?.code === "23503"
          ? "Ce thème a déjà des anecdotes : il ne peut pas être supprimé. Décoche « Visible » pour le masquer."
          : "Ça n'est pas supprimé. Réessaie.",
      );
      return;
    }
    enCours = null;
    form.hidden = true;
    ajouter.hidden = false;
    await chargerCatalogue();
    dessinerListe();
    quandThemesChangent();
    ajouter.focus();
  });

  return { afficher };
}
