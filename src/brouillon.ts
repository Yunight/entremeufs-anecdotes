// Préfixée : toutes les pages de yunight.github.io partagent le même stockage.
const CLE = "entremeufs-brouillon";
const DUREE_MAX_MS = 24 * 60 * 60 * 1000;

/** Garde le texte en cours sur l'appareil, ou l'efface s'il n'y a plus rien. */
export function garderBrouillon(corps: URLSearchParams | null): void {
  try {
    if (corps) {
      localStorage.setItem(CLE, JSON.stringify({ date: Date.now(), corps: corps.toString() }));
    } else {
      localStorage.removeItem(CLE);
    }
  } catch {
    // Stockage bloqué par le navigateur : on écrit quand même, sans brouillon.
  }
}

/** Le brouillon de moins de 24 h, vide sinon. Un brouillon périmé est effacé. */
export function lireBrouillon(): URLSearchParams {
  try {
    const { date, corps } = JSON.parse(localStorage.getItem(CLE) ?? "{}");
    if (Date.now() - date < DUREE_MAX_MS) return new URLSearchParams(corps);
  } catch {
    // Stockage bloqué ou contenu illisible : on repart de zéro.
  }
  garderBrouillon(null);
  return new URLSearchParams();
}
