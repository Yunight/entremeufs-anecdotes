/** Lien du bouton « Je réserve ». Provisoire : la fiche Google Livres, en attendant la précommande. */
export const RESERVATION =
  "https://books.google.fr/books/about/L_Amour_c_est_quoi_ce_bordel_Histoires_v.html?id=Qm03EgAAQBAJ&redir_esc=y";

/**
 * `false` : la modale ne s'ouvre qu'avec `?bd` dans l'adresse (entremeufs-anecdotes.vercel.app/?bd),
 * pour la montrer sans l'imposer à tout le monde. `true` : elle s'ouvre pour toutes les visiteuses.
 */
export const POUR_TOUS = false;

/** Sans `?bd`, la modale s'arrête le lendemain de la sortie, à minuit (heure de l'appareil). */
const FIN = new Date(2027, 1, 5).getTime();
/** Laisse le logo et les stickers se poser avant d'ouvrir la modale. */
export const DELAI_OUVERTURE_MS = 1500;

// Préfixée : les coulisses vivent à la même adresse et ont leurs propres clés.
const CLE = "entremeufs-bd";

/** Ce que l'appareil retient : le moment où la modale s'est affichée, et si on a réservé. */
type Souvenir = { vue?: number; reserve?: boolean };

function lireSouvenir(): Souvenir {
  try {
    const brut = JSON.parse(localStorage.getItem(CLE) ?? "{}");
    // Ancienne forme ({ choix, date }), d'avant la règle « une fois par jour ».
    return {
      vue: brut.vue ?? brut.date,
      reserve: brut.reserve ?? brut.choix === "reserve",
    };
  } catch {
    return {};
  }
}

function garder(souvenir: Souvenir): void {
  try {
    localStorage.setItem(CLE, JSON.stringify(souvenir));
  } catch {
    // Stockage bloqué : la modale reviendra à la prochaine visite, tant pis.
  }
}

function memeJour(a: number, b: number): boolean {
  return new Date(a).toDateString() === new Date(b).toDateString();
}

/**
 * Une fois par jour au plus sur un même appareil (jour du calendrier), et plus jamais après
 * « Je réserve ». Avec `?bd` dans l'adresse, même avant l'ouverture à toutes et même après la sortie ;
 * sans, seulement si elle est ouverte à toutes, jusqu'au jour de sortie inclus.
 */
export function doitAfficherBd(
  maintenant = Date.now(),
  adresse = location.search,
  pourTous = POUR_TOUS,
): boolean {
  const apercu = new URLSearchParams(adresse).has("bd");
  if (!apercu && (!pourTous || maintenant >= FIN)) return false;
  const { vue, reserve } = lireSouvenir();
  if (reserve) return false;
  return vue === undefined || !memeJour(vue, maintenant);
}

/** À l'ouverture : la modale compte pour la journée, quelle que soit la façon de la fermer. */
export function noterBdVue(maintenant = Date.now()): void {
  garder({ ...lireSouvenir(), vue: maintenant });
}

export function noterReservation(): void {
  garder({ ...lireSouvenir(), reserve: true });
}
