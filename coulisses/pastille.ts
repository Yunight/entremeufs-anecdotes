/**
 * Nouveautés arrivées pendant que l'onglet des coulisses est en arrière-plan : une pastille avec
 * leur nombre sur l'icône de l'onglet, et « (3) » devant le titre. Tout s'efface au retour.
 */

const lien = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
const iconeDOrigine = lien?.getAttribute("href") ?? "";
const titreDOrigine = document.title;

let enAttente = 0;
let icone: Promise<HTMLImageElement> | undefined;

/** L'onglet n'est pas sous les yeux : caché, réduit, ou une autre fenêtre au premier plan. */
export function ongletAilleurs(): boolean {
  return document.hidden || !document.hasFocus();
}

function chargerIcone(): Promise<HTMLImageElement> {
  icone ??= new Promise((charge, refuse) => {
    const image = new Image();
    image.onload = () => charge(image);
    image.onerror = refuse;
    image.src = iconeDOrigine;
  });
  return icone;
}

async function dessiner(nombre: number): Promise<void> {
  if (!lien) return;
  const taille = 64;
  const toile = Object.assign(document.createElement("canvas"), { width: taille, height: taille });
  const dessin = toile.getContext("2d");
  if (!dessin) return;
  try {
    dessin.drawImage(await chargerIcone(), 0, 0, taille, taille);
  } catch {
    // Sans l'icône, la pastille seule suffit.
  }
  // Une nouveauté de plus est peut-être arrivée pendant le chargement de l'icône.
  if (nombre !== enAttente) return;
  const rayon = 20;
  const x = taille - rayon;
  const y = rayon;
  dessin.beginPath();
  dessin.arc(x, y, rayon, 0, Math.PI * 2);
  dessin.fillStyle = "#e0004d";
  dessin.fill();
  dessin.lineWidth = 4;
  dessin.strokeStyle = "#ffffff";
  dessin.stroke();
  dessin.fillStyle = "#ffffff";
  dessin.font = `bold ${nombre > 9 ? 20 : 26}px system-ui, sans-serif`;
  dessin.textAlign = "center";
  dessin.textBaseline = "middle";
  dessin.fillText(nombre > 9 ? "9+" : String(nombre), x, y + 1);
  lien.href = toile.toDataURL("image/png");
}

/** À appeler à chaque nouvelle anecdote : ne fait rien si l'onglet est sous les yeux. */
export function signalerNouveautes(nombre: number): void {
  if (nombre <= 0 || !ongletAilleurs()) return;
  enAttente += nombre;
  document.title = `(${enAttente}) ${titreDOrigine}`;
  void dessiner(enAttente);
}

const auRetour: (() => void)[] = [];

/** Lance tout de suite si l'onglet est sous les yeux, sinon au retour sur l'onglet. */
export function quandRevenue(faire: () => void): void {
  if (ongletAilleurs()) auRetour.push(faire);
  else faire();
}

function revenir(): void {
  if (ongletAilleurs()) return;
  if (enAttente) {
    enAttente = 0;
    document.title = titreDOrigine;
    if (lien) lien.href = iconeDOrigine;
  }
  for (const faire of auRetour.splice(0)) faire();
}

// Retour sur l'onglet : la pastille s'efface, les encarts « Nouveau » apparaissent maintenant.
document.addEventListener("visibilitychange", revenir);
window.addEventListener("focus", revenir);
