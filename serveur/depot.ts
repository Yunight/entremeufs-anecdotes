/**
 * Reçoit les anecdotes de la page publique et les dépose dans Supabase. Seul ce code connaît la
 * clé secrète : le navigateur du public ne parle jamais à la base.
 */
import { createHmac } from "node:crypto";
import { TEXTE_MAX } from "../src/limites.js";
import { SLUG, THEMES_MAX } from "../src/themes.js";

export type Reglages = {
  /** Adresse du projet Supabase, `https://xxxx.supabase.co`. */
  supabase: string;
  /** Clé secrète (`sb_secret_…`, ou l'ancienne `service_role`). */
  cle: string;
  /** Sel de l'empreinte des adresses IP : sans lui, on ne peut pas retrouver une adresse. */
  sel: string;
};

export type Anecdote = { theme: string; texte: string };

/**
 * Au-delà, le corps n'est même pas lu. Dix anecdotes de 30 000 signes, accents et émojis compris
 * (jusqu'à 3 ou 4 octets par signe), tiennent dans 1,2 Mo ; Vercel accepte jusqu'à 4,5 Mo.
 */
const CORPS_MAX = 1_200_000;
const DELAI_MAX_MS = 10_000;

export const MESSAGES = {
  invalide: "Ça n'est pas parti : recharge la page et réessaie, ton texte est gardé.",
  tropDEnvois: "Doucement ma puce, ça fait beaucoup d'envois d'un coup. Réessaie dans 10 minutes.",
  panne: "Ça n'est pas parti, souci de notre côté. Réessaie un peu plus tard, ton texte est gardé.",
} as const;

export function reglagesDepuis(env: Record<string, string | undefined>): Reglages | undefined {
  const { SUPABASE_URL, SUPABASE_SECRET_KEY, EMPREINTE_SEL } = env;
  if (!SUPABASE_URL || !SUPABASE_SECRET_KEY || !EMPREINTE_SEL) return undefined;
  // Erreur facile : la clé publiable n'a pas le droit de déposer, Supabase répondrait 401.
  if (SUPABASE_SECRET_KEY.startsWith("sb_publishable_")) {
    console.error("SUPABASE_SECRET_KEY contient la clé publiable : il faut la clé sb_secret_…");
    return undefined;
  }
  return {
    supabase: SUPABASE_URL.replace(/\/+$/, ""),
    cle: SUPABASE_SECRET_KEY,
    sel: EMPREINTE_SEL,
  };
}

/** Vérifie la forme de l'envoi. Renvoie les anecdotes nettoyées, ou `null`. */
export function lireAnecdotes(donnees: unknown): Anecdote[] | null {
  if (typeof donnees !== "object" || donnees === null || !("anecdotes" in donnees)) return null;
  const { anecdotes } = donnees;
  if (!Array.isArray(anecdotes) || anecdotes.length === 0 || anecdotes.length > THEMES_MAX) {
    return null;
  }
  const vus = new Set<string>();
  const propres: Anecdote[] = [];
  for (const anecdote of anecdotes as unknown[]) {
    if (typeof anecdote !== "object" || anecdote === null) return null;
    const { theme, texte } = anecdote as Record<string, unknown>;
    // Thème inconnu ou masqué : c'est la base qui refuse (elle a la liste à jour).
    if (typeof theme !== "string" || !SLUG.test(theme) || vus.has(theme)) return null;
    if (typeof texte !== "string") return null;
    const propre = texte.trim();
    if (!propre || propre.length > TEXTE_MAX) return null;
    vus.add(theme);
    propres.push({ theme, texte: propre });
  }
  return propres;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * L'identifiant anonyme de l'appareil (`src/auteur.ts`), s'il a la bonne forme. Sinon rien : une
 * anecdote ne se perd jamais pour un identifiant absent ou abîmé.
 */
export function lireAuteur(donnees: unknown): string | null {
  if (typeof donnees !== "object" || donnees === null || !("auteur" in donnees)) return null;
  const { auteur } = donnees;
  return typeof auteur === "string" && UUID.test(auteur) ? auteur.toLowerCase() : null;
}

/**
 * Empreinte de l'adresse IP, pour limiter les envois en rafale. Elle change chaque jour : impossible
 * de suivre quelqu'un d'un jour à l'autre, ni de remonter à l'adresse sans le sel.
 */
export function empreinte(ip: string, sel: string, maintenant = new Date()): string {
  const jour = maintenant.toISOString().slice(0, 10);
  return createHmac("sha256", sel).update(`${jour}|${ip}`).digest("base64url");
}

/**
 * Ce qui identifie une connexion pour la limite d'envois. En IPv6, une seule box reçoit tout un
 * bloc /64 (des milliards d'adresses) : on ne garde que ce bloc, sinon changer d'adresse à chaque
 * envoi contournerait la limite. Une IPv4 écrite à la mode IPv6 (`::ffff:1.2.3.4`) reste une IPv4.
 */
export function cleDAdresse(ip: string): string {
  const adresse =
    ip
      .trim()
      .toLowerCase()
      .replace(/^\[|\]$/g, "")
      .split("%")[0] ?? "";
  const ipv4 = /(?:^|:)(\d{1,3}(?:\.\d{1,3}){3})$/.exec(adresse);
  if (ipv4 && (!adresse.includes(":") || /^(?:0*:)*:?ffff:/.test(adresse))) return ipv4[1];
  if (!adresse.includes(":")) return adresse;
  const [debut = "", fin] = adresse.split("::");
  const gauche = debut ? debut.split(":") : [];
  const droite = fin ? fin.split(":") : [];
  const manquants = fin === undefined ? 0 : 8 - gauche.length - droite.length;
  const groupes = [...gauche, ...Array<string>(Math.max(0, manquants)).fill("0"), ...droite];
  return `${groupes
    .slice(0, 4)
    .map((g) => g.replace(/^0+(?=.)/, ""))
    .join(":")}::/64`;
}

/** Sur Vercel, `x-forwarded-for` est réécrit par Vercel lui-même : impossible d'y glisser une fausse adresse. */
function adresseIp(requete: Request): string {
  const transmise = requete.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return cleDAdresse(transmise || requete.headers.get("x-real-ip") || "inconnue");
}

/** Les nouvelles clés (`sb_secret_…`) vont dans `apikey` seul, les anciennes aussi en `Bearer`. */
export function entetesSupabase(cle: string): Record<string, string> {
  const entetes: Record<string, string> = { apikey: cle, "content-type": "application/json" };
  if (!cle.startsWith("sb_")) entetes.authorization = `Bearer ${cle}`;
  return entetes;
}

function repondre(statut: number, corps: Record<string, unknown>): Response {
  return Response.json(corps, { status: statut, headers: { "cache-control": "no-store" } });
}

function refuser(statut: number, erreur: string): Response {
  return repondre(statut, { erreur });
}

export async function deposer(
  requete: Request,
  reglages: Reglages | undefined,
  appeler: typeof fetch = fetch,
): Promise<Response> {
  if (requete.method !== "POST") return refuser(405, MESSAGES.invalide);

  // Seule notre page peut poster : un autre site ne peut pas se servir de l'API depuis ses visiteurs.
  const origine = requete.headers.get("origin");
  if (origine && origine !== new URL(requete.url).origin) return refuser(403, MESSAGES.invalide);
  if (!requete.headers.get("content-type")?.startsWith("application/json")) {
    return refuser(415, MESSAGES.invalide);
  }
  if (Number(requete.headers.get("content-length") ?? 0) > CORPS_MAX) {
    return refuser(413, MESSAGES.invalide);
  }
  const texte = await requete.text();
  if (texte.length > CORPS_MAX) return refuser(413, MESSAGES.invalide);

  let donnees: unknown;
  try {
    donnees = JSON.parse(texte);
  } catch {
    return refuser(400, MESSAGES.invalide);
  }
  const anecdotes = lireAnecdotes(donnees);
  if (!anecdotes) return refuser(400, MESSAGES.invalide);

  if (!reglages) {
    console.error("Réglages Supabase absents : SUPABASE_URL, SUPABASE_SECRET_KEY, EMPREINTE_SEL");
    return refuser(500, MESSAGES.panne);
  }

  const entetes = entetesSupabase(reglages.cle);

  let reponse: Response;
  try {
    reponse = await appeler(`${reglages.supabase}/rest/v1/rpc/deposer_anecdotes`, {
      method: "POST",
      headers: entetes,
      body: JSON.stringify({
        empreinte: empreinte(adresseIp(requete), reglages.sel),
        anecdotes,
        auteur: lireAuteur(donnees),
      }),
      signal: AbortSignal.timeout(DELAI_MAX_MS),
    });
  } catch (erreur) {
    console.error("Supabase injoignable", erreur);
    return refuser(502, MESSAGES.panne);
  }

  if (reponse.ok) return repondre(201, { ok: true });
  if (reponse.status === 429) return refuser(429, MESSAGES.tropDEnvois);
  if (reponse.status === 400) return refuser(400, MESSAGES.invalide);
  // Jamais le contenu des anecdotes dans les journaux : seulement le code.
  console.error(`Supabase a refusé le dépôt : ${reponse.status}`);
  return refuser(502, MESSAGES.panne);
}
