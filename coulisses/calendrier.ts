/**
 * Le calendrier des lundis : le podcast sort chaque lundi. Les jours s'écrivent `AAAA-MM-JJ` et se
 * comptent à l'heure de Paris, quel que soit le fuseau de l'appareil.
 */
import { MOTS_PAR_MINUTE } from "./donnees.ts";

const FUSEAU = "Europe/Paris";
const JOUR_MS = 86_400_000;

/** Le temps de lecture visé quand un lundi n'a pas encore de réglage, en minutes. */
export const CIBLE_PAR_DEFAUT = 45;
/** Une lecture à voix haute n'est jamais exacte : un lundi est plein à 5 minutes près. */
const MARGE_MINUTES = 5;

/** Aujourd'hui à Paris. */
export function aujourdhui(maintenant = new Date()): string {
  // Le suédois écrit les dates `AAAA-MM-JJ`.
  return new Intl.DateTimeFormat("sv-SE", { timeZone: FUSEAU, dateStyle: "short" }).format(
    maintenant,
  );
}

/** Minuit UTC de ce jour : les calculs se font en UTC, sans changement d'heure. */
function versDate(jour: string): Date {
  const [annee, mois, date] = jour.split("-").map(Number);
  return new Date(Date.UTC(annee, mois - 1, date));
}

function versJour(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function decaler(jour: string, jours: number): string {
  return versJour(new Date(versDate(jour).getTime() + jours * JOUR_MS));
}

/** L'écart en jours entre deux dates (positif si `jour` vient après `depuis`). */
function ecart(jour: string, depuis: string): number {
  return Math.round((versDate(jour).getTime() - versDate(depuis).getTime()) / JOUR_MS);
}

/** Le lundi de la semaine de ce jour. */
export function lundiDe(jour: string): string {
  const rang = (versDate(jour).getUTCDay() + 6) % 7; // 0 le lundi, 6 le dimanche
  return decaler(jour, -rang);
}

export function estLundi(jour: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(jour) && lundiDe(jour) === jour;
}

/** Les lundis à venir, à partir de celui de la semaine prochaine (celui d'aujourd'hui est sorti). */
export function prochainsLundis(jour: string, nombre: number): string[] {
  const premier = decaler(lundiDe(jour), 7);
  return Array.from({ length: nombre }, (_, i) => decaler(premier, 7 * i));
}

/** Les lundis déjà sortis : celui de cette semaine, puis en remontant. */
export function lundisPasses(jour: string, nombre: number): string[] {
  const dernier = lundiDe(jour);
  return Array.from({ length: nombre }, (_, i) => decaler(dernier, -7 * i));
}

const formatLong = new Intl.DateTimeFormat("fr-FR", {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone: "UTC",
});
const formatLongAnnee = new Intl.DateTimeFormat("fr-FR", {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const formatCourt = new Intl.DateTimeFormat("fr-FR", {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

/** « lundi 28 décembre », « lundi 1er février 2027 » (l'année si elle n'est pas celle en cours). */
export function nomDuJour(date: string, jour = aujourdhui()): string {
  const format = date.slice(0, 4) === jour.slice(0, 4) ? formatLong : formatLongAnnee;
  return format.format(versDate(date)).replace(/^(\S+) 1 /, "$1 1er ");
}

/** « lun. 4 janv. » */
export function nomCourt(lundi: string): string {
  return formatCourt.format(versDate(lundi));
}

export function dansCombien(lundi: string, jour = aujourdhui()): string {
  const jours = ecart(lundi, jour);
  if (jours === 0) return "aujourd'hui";
  if (jours === 1) return "demain";
  if (jours < 14) return `dans ${jours} jours`;
  return `dans ${Math.round(jours / 7)} semaines`;
}

/** Minutes à voix haute pour ce nombre de mots. */
export function minutes(mots: number): number {
  return mots / MOTS_PAR_MINUTE;
}

/** « 31 min », « < 1 min », « 1 h 30 ». */
export function dureeLisible(mots: number): string {
  const total = minutes(mots);
  if (total === 0) return "0 min";
  if (total < 1) return "< 1 min";
  const arrondi = Math.round(total);
  if (arrondi < 60) return `${arrondi} min`;
  return `${Math.floor(arrondi / 60)} h ${String(arrondi % 60).padStart(2, "0")}`;
}

export type EtatJauge = "vide" | "partiel" | "plein" | "trop";

/**
 * Plein à 5 minutes près du temps visé (de 40 à 50 min pour 45), en minutes arrondies comme
 * à l'écran : « 40 min sur 45 » est plein.
 */
export function etatJauge(mots: number, cible: number): EtatJauge {
  if (mots === 0) return "vide";
  const duree = Math.round(minutes(mots));
  if (duree < cible - MARGE_MINUTES) return "partiel";
  return duree <= cible + MARGE_MINUTES ? "plein" : "trop";
}

export type Remplissage = { lundi: string; mots: number; duree_cible: number; pause: boolean };

/** Le premier lundi qui a encore de la place : celui que propose une carte. */
export function lundiConseille(lundis: readonly Remplissage[]): string | undefined {
  return lundis.find(
    (l) => !l.pause && ["vide", "partiel"].includes(etatJauge(l.mots, l.duree_cible)),
  )?.lundi;
}

/** Combien de lundis la réserve remplirait, chacun au minimum de sa jauge pleine. */
export function lundisDeReserve(mots: number, cible: number): number {
  return Math.floor(Math.round(minutes(mots)) / Math.max(1, cible - MARGE_MINUTES));
}

/** Pâques (calcul grégorien de Meeus), pour la Pentecôte. */
function paques(annee: number): string {
  const a = annee % 19;
  const b = Math.floor(annee / 100);
  const c = annee % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mois = Math.floor((h + l - 7 * m + 114) / 31);
  const jour = ((h + l - 7 * m + 114) % 31) + 1;
  return versJour(new Date(Date.UTC(annee, mois - 1, jour)));
}

/** En France : le dernier dimanche de mai, ou le premier de juin s'il tombe à la Pentecôte. */
export function fetesDesMeres(annee: number): string {
  const finMai = `${annee}-05-31`;
  // `getUTCDay` vaut 0 le dimanche : on recule jusqu'au dimanche.
  const dernierDimanche = decaler(finMai, -versDate(finMai).getUTCDay());
  return dernierDimanche === decaler(paques(annee), 49)
    ? decaler(dernierDimanche, 7)
    : dernierDimanche;
}

export type DateQuiCompte = {
  jour: string;
  nom: string;
  /** Des thèmes qui vont bien ce lundi-là (ceux qui n'existent plus sont ignorés à l'affichage). */
  themes: string[];
};

function datesDeLAnnee(annee: number): DateQuiCompte[] {
  return [
    { jour: `${annee}-01-01`, nom: "Nouvel An", themes: ["anecdote-folle", "droles"] },
    {
      jour: `${annee}-02-14`,
      nom: "Saint-Valentin",
      themes: ["dates", "rencontres", "coeur", "trompe"],
    },
    { jour: `${annee}-03-08`, nom: "Journée des droits des femmes", themes: ["amities", "coeur"] },
    { jour: fetesDesMeres(annee), nom: "Fête des mères", themes: ["famille", "beaux-parents"] },
    { jour: `${annee}-07-01`, nom: "Grandes vacances", themes: ["voyage", "mariages"] },
    { jour: `${annee}-09-01`, nom: "Rentrée", themes: ["colocation", "voisins"] },
    { jour: `${annee}-10-31`, nom: "Halloween", themes: ["mort-imminente", "secret"] },
    { jour: `${annee}-12-25`, nom: "Noël", themes: ["famille", "beaux-parents"] },
  ];
}

/** Les dates propres au podcast. La sortie de la BD est aussi dans `src/bd.ts`. */
const DATES_DU_PODCAST: DateQuiCompte[] = [
  { jour: "2027-02-04", nom: "Sortie de la BD", themes: [] },
];

/** Les dates qui tombent dans la semaine de ce lundi. */
export function datesDuLundi(lundi: string): DateQuiCompte[] {
  const dimanche = decaler(lundi, 6);
  const annees = new Set([Number(lundi.slice(0, 4)), Number(dimanche.slice(0, 4))]);
  return [...[...annees].flatMap(datesDeLAnnee), ...DATES_DU_PODCAST]
    .filter(({ jour }) => jour >= lundi && jour <= dimanche)
    .sort((a, b) => a.jour.localeCompare(b.jour));
}
