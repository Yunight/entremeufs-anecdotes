/**
 * Import des réponses d'un fichier Excel (page « Formulaire », admins). Le fichier est lu dans le
 * navigateur ; l'admin choisit le thème de chaque colonne et voit ce qui part et ce qui est écarté.
 * Rien n'est envoyé avant « Importer ». La base refait les contrôles et ignore ce qu'elle a déjà.
 */
import { lesThemes } from "./catalogue.ts";
import type { Feuille } from "./excel.ts";
import {
  type AImporter,
  colonnesDe,
  type Ecartee,
  horodateurDe,
  lettreColonne,
  normaliser,
  preparer,
  RAISONS,
  type Raison,
  themeProche,
} from "./import.ts";
import { supabase } from "./supabase.ts";

/** Lignes envoyées par appel (la base en accepte 500 ; des textes longs pèsent vite lourd). */
const PAR_LOT = 200;
/** Écartées montrées à l'écran : au-delà, le bilan donne les nombres. */
const ECARTEES_MONTREES = 300;
/** Ce que l'admin a choisi pour chaque titre de colonne, repris au prochain import. */
const MEMOIRE = "coulisses-import-colonnes";
const HORODATAGE = "@horodatage";

type Outils = {
  trouver: <T extends HTMLElement>(id: string) => T;
  signaler: (zone: HTMLElement, message: string) => void;
  /** Des anecdotes sont arrivées : la liste et les chiffres se rechargent. */
  apresImport: () => void;
};

const nombre = (n: number) => n.toLocaleString("fr-FR");
const accorder = (n: number, un: string, plusieurs: string) =>
  `${nombre(n)} ${n > 1 ? plusieurs : un}`;

function memoire(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(MEMOIRE) ?? "{}") as Record<string, string>;
  } catch {
    return {};
  }
}

export function brancherImport({ trouver, signaler, apresImport }: Outils): void {
  const fichier = trouver<HTMLInputElement>("fichier-import");
  const erreur = trouver("erreur-import");
  const form = trouver<HTMLFormElement>("form-import");
  const nomFichier = trouver("import-fichier");
  const champFeuille = trouver("champ-feuille");
  const choixFeuille = form.elements.namedItem("feuille") as HTMLSelectElement;
  const colonnes = trouver<HTMLOListElement>("colonnes-import");
  const lues = form.elements.namedItem("lues") as HTMLInputElement;
  const courtes = form.elements.namedItem("courtes") as HTMLInputElement;
  const bilan = trouver("bilan-import");
  const details = trouver<HTMLDetailsElement>("details-ecartees");
  const listeEcartees = trouver<HTMLOListElement>("liste-ecartees");
  const lancer = trouver<HTMLButtonElement>("lancer-import");
  const annuler = trouver<HTMLButtonElement>("annuler-import");
  const progression = trouver<HTMLProgressElement>("progression-import");
  const etat = trouver("etat-import");

  let feuilles: Feuille[] = [];
  let preparation: { aImporter: AImporter[]; ecartees: Ecartee[] } = {
    aImporter: [],
    ecartees: [],
  };
  let enCours = false;

  function fermer(): void {
    form.hidden = true;
    feuilles = [];
    fichier.value = "";
  }

  fichier.addEventListener("change", async () => {
    const choisi = fichier.files?.[0];
    signaler(erreur, "");
    if (!choisi) return;
    try {
      // Le lecteur (et sa décompression) ne se charge qu'ici : la page reste légère.
      const { lireClasseur } = await import("./excel.ts");
      feuilles = lireClasseur(new Uint8Array(await choisi.arrayBuffer()));
    } catch (raison) {
      fermer();
      signaler(
        erreur,
        raison instanceof Error && raison.name === "FichierIllisible"
          ? raison.message
          : "Impossible de lire ce fichier. Est-ce bien un fichier Excel (.xlsx) ?",
      );
      return;
    }
    nomFichier.textContent = choisi.name;
    choixFeuille.replaceChildren(
      ...feuilles.map(
        (f, i) =>
          new Option(
            `${f.nom} (${accorder(Math.max(0, f.lignes.length - 1), "ligne", "lignes")})`,
            String(i),
          ),
      ),
    );
    champFeuille.hidden = feuilles.length < 2;
    etat.hidden = true;
    progression.hidden = true;
    lancer.disabled = false;
    form.hidden = false;
    afficherColonnes();
    nomFichier.focus();
  });

  /** Une liste de choix par colonne remplie : thème, horodatage, ou ignorée. */
  function afficherColonnes(): void {
    const feuille = feuilles[Number(choixFeuille.value) || 0];
    if (!feuille) return;
    const toutes = colonnesDe(feuille).filter((c) => c.remplies > 0);
    const horodateur = horodateurDe(toutes);
    const souvenirs = memoire();
    const themes = lesThemes();
    colonnes.replaceChildren(
      ...toutes.map((colonne) => {
        const li = document.createElement("li");
        li.className = "colonne-import";
        const id = `colonne-import-${colonne.index}`;
        const etiquette = document.createElement("label");
        etiquette.htmlFor = id;
        const lettre = document.createElement("b");
        lettre.textContent = lettreColonne(colonne.index);
        const titre = document.createElement("span");
        titre.textContent = colonne.titre || "(sans titre)";
        titre.title = colonne.titre;
        const compte = document.createElement("small");
        compte.textContent = accorder(colonne.remplies, "réponse", "réponses");
        etiquette.append(lettre, titre, compte);
        const choix = document.createElement("select");
        choix.id = id;
        choix.className = "select select-sm";
        choix.dataset.colonne = String(colonne.index);
        choix.append(
          new Option("Ne pas importer", ""),
          new Option("Date des réponses", HORODATAGE),
          ...themes.map((t) => new Option(t.actif ? t.titre : `${t.titre} (masqué)`, t.slug)),
        );
        const souvenir = souvenirs[normaliser(colonne.titre)];
        const proposee =
          colonne.index === horodateur
            ? HORODATAGE
            : souvenir !== undefined && (souvenir === "" || themes.some((t) => t.slug === souvenir))
              ? souvenir
              : (themeProche(colonne.titre, themes) ?? "");
        choix.value = proposee;
        li.toggleAttribute("data-ignoree", !choix.value);
        li.append(etiquette, choix);
        return li;
      }),
    );
    recalculer();
  }

  function recalculer(): void {
    const feuille = feuilles[Number(choixFeuille.value) || 0];
    if (!feuille) return;
    const themes = new Map<number, string>();
    let horodateur: number | null = null;
    for (const choix of colonnes.querySelectorAll<HTMLSelectElement>("select")) {
      const index = Number(choix.dataset.colonne);
      choix.closest("li")?.toggleAttribute("data-ignoree", !choix.value);
      if (choix.value === HORODATAGE) horodateur ??= index;
      else if (choix.value) themes.set(index, choix.value);
    }
    preparation = preparer(feuille, {
      themes,
      horodateur,
      ecarterLues: lues.checked,
      ecarterCourtes: courtes.checked,
    });
    const { aImporter, ecartees } = preparation;
    const parRaison = new Map<Raison, number>();
    for (const e of ecartees) parRaison.set(e.raison, (parRaison.get(e.raison) ?? 0) + 1);
    const lignes = [
      themes.size
        ? `${accorder(aImporter.length, "anecdote à importer", "anecdotes à importer")}${
            horodateur === null
              ? " (datées du jour de l'import : aucune colonne de date choisie)"
              : ""
          }.`
        : "Choisis le thème d'au moins une colonne.",
      ...[...parRaison].map(
        ([raison, n]) => `${nombre(n)} ${n > 1 ? RAISONS[raison][1] : RAISONS[raison][0]}`,
      ),
    ];
    bilan.replaceChildren(
      ...lignes.map((texte, i) => {
        const p = document.createElement(i ? "span" : "strong");
        p.textContent = texte;
        return p;
      }),
    );
    details.hidden = !ecartees.length;
    listeEcartees.replaceChildren(
      ...ecartees.slice(0, ECARTEES_MONTREES).map((e) => {
        const li = document.createElement("li");
        const ou = document.createElement("b");
        ou.textContent = `Ligne ${e.ligne}, ${lettreColonne(e.colonne)} · ${RAISONS[e.raison][0]}`;
        const extrait = document.createElement("span");
        extrait.textContent = e.texte.length > 140 ? `${e.texte.slice(0, 140)}…` : e.texte;
        li.append(ou, extrait);
        return li;
      }),
      ...(ecartees.length > ECARTEES_MONTREES
        ? [
            Object.assign(document.createElement("li"), {
              textContent: `… et ${nombre(ecartees.length - ECARTEES_MONTREES)} autres.`,
            }),
          ]
        : []),
    );
    lancer.textContent = aImporter.length
      ? `Importer ${accorder(aImporter.length, "anecdote", "anecdotes")}`
      : "Importer";
    lancer.disabled = enCours || !aImporter.length;
  }

  choixFeuille.addEventListener("change", afficherColonnes);
  form.addEventListener("change", (evenement) => {
    if (evenement.target !== choixFeuille) recalculer();
  });
  annuler.addEventListener("click", () => {
    if (!enCours) fermer();
  });

  form.addEventListener("submit", async (evenement) => {
    evenement.preventDefault();
    const { aImporter } = preparation;
    if (enCours || !aImporter.length) return;
    enCours = true;
    lancer.disabled = true;
    annuler.disabled = true;
    signaler(erreur, "");
    etat.hidden = true;
    progression.hidden = false;
    progression.value = 0;
    // On retient le choix de chaque colonne pour le prochain fichier.
    const souvenirs = memoire();
    const feuille = feuilles[Number(choixFeuille.value) || 0];
    const titres = new Map(feuille ? colonnesDe(feuille).map((c) => [c.index, c.titre]) : []);
    for (const choix of colonnes.querySelectorAll<HTMLSelectElement>("select")) {
      const titre = titres.get(Number(choix.dataset.colonne));
      if (titre) souvenirs[normaliser(titre)] = choix.value;
    }
    localStorage.setItem(MEMOIRE, JSON.stringify(souvenirs));

    // Une ligne du tableur = une personne : ses réponses partagent un numéro d'envoi.
    const envois = new Map<number, string>();
    const envoiDe = (ligne: number) => {
      if (!envois.has(ligne)) envois.set(ligne, crypto.randomUUID());
      return envois.get(ligne)!;
    };
    let ajoutees = 0;
    let envoyees = 0;
    let echec = false;
    for (let debut = 0; debut < aImporter.length; debut += PAR_LOT) {
      const lot = aImporter.slice(debut, debut + PAR_LOT).map((a) => ({
        envoi: envoiDe(a.envoi),
        theme: a.theme,
        texte: a.texte,
        cree_le: a.cree_le,
      }));
      const { data, error } = await supabase.rpc("importer_anecdotes", { lignes: lot });
      if (error) {
        echec = true;
        break;
      }
      ajoutees += Number(data) || 0;
      envoyees += lot.length;
      progression.value = envoyees / aImporter.length;
    }
    enCours = false;
    annuler.disabled = false;
    // Le même fichier peut être choisi à nouveau (corrigé, ou pour reprendre après une coupure).
    fichier.value = "";
    progression.hidden = true;
    const dejaLa = envoyees - ajoutees;
    const resultat = `${accorder(ajoutees, "anecdote importée", "anecdotes importées")}${
      dejaLa
        ? `, ${accorder(dejaLa, "déjà dans la base, ignorée", "déjà dans la base, ignorées")}`
        : ""
    }.`;
    if (echec) {
      signaler(
        erreur,
        `L'import s'est arrêté en route (${resultat}) Réessaie : ce qui est déjà arrivé ne sera pas importé deux fois.`,
      );
      lancer.disabled = false;
    } else {
      etat.textContent = `C'est fait : ${resultat}`;
      etat.hidden = false;
    }
    if (ajoutees) apresImport();
  });
}
