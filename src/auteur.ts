/**
 * Identifiant anonyme de l'appareil : un tirage au hasard, gardé dans le navigateur, envoyé avec
 * chaque envoi. Il ne dit rien de la personne (ni nom, ni adresse, ni lien avec l'adresse IP) ;
 * il permet seulement à l'équipe de voir que plusieurs anecdotes viennent du même appareil.
 * « Tout effacer » ou vider les données du site en tirent un nouveau.
 */

// Préfixée : les coulisses vivent à la même adresse et ont leurs propres clés.
const CLE = "entremeufs-auteur";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** `crypto.randomUUID` manque aux navigateurs d'avant 2022 : même tirage, à la main. */
function tirer(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const o = crypto.getRandomValues(new Uint8Array(16));
  o[6] = (o[6] & 0x0f) | 0x40;
  o[8] = (o[8] & 0x3f) | 0x80;
  const h = [...o].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/**
 * Oublie l'identifiant (« Tout effacer ») : sur un téléphone partagé, la personne suivante en aura
 * un autre et ne sera pas confondue avec la précédente.
 */
export function oublierIdentifiant(): void {
  deSecours = undefined;
  try {
    localStorage.removeItem(CLE);
  } catch {
    // Stockage bloqué : rien n'était gardé.
  }
}

/** Stockage bloqué (navigation privée stricte) : un identifiant pour la visite, au moins. */
let deSecours: string | undefined;

export function identifiantAnonyme(): string {
  try {
    const garde = localStorage.getItem(CLE);
    if (garde && UUID.test(garde)) return garde;
    const nouveau = tirer();
    localStorage.setItem(CLE, nouveau);
    return nouveau;
  } catch {
    deSecours ??= tirer();
    return deSecours;
  }
}
