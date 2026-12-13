/**
 * /api/equipe : ajouter (POST) ou retirer (DELETE) un membre de l'équipe. Réservé aux admins.
 *
 * Ces deux gestes créent ou suppriment aussi le compte de connexion, ce que seule la clé secrète
 * permet : ils passent donc par ici et non directement par la page. Changer un nom ou un rôle, en
 * revanche, se fait depuis la page : les règles de la base suffisent.
 */
import type { Reglages } from "./depot.ts";

export const ROLES = ["admin", "editeur"] as const;
export type Role = (typeof ROLES)[number];
export type Membre = { user_id: string; email: string; nom: string; role: Role };

const NOM_MAX = 60;
const CORPS_MAX = 2_000;
const DELAI_MAX_MS = 10_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const MESSAGES_EQUIPE = {
  connexion: "Reconnecte-toi, ta session a expiré.",
  pasAdmin: "Seule une admin peut ajouter ou retirer quelqu'un.",
  invalide: "Vérifie l'adresse e-mail, le nom (60 signes au plus) et le rôle.",
  dejaLa: "Cette adresse fait déjà partie de l'équipe.",
  toiMeme: "Tu ne peux pas te retirer toi-même : demande à une autre admin.",
  derniereAdmin: "Il faut garder au moins une admin dans l'équipe.",
  introuvable: "Ce membre n'est plus dans l'équipe.",
  panne: "Souci de notre côté, réessaie dans un instant.",
} as const;

function repondre(statut: number, corps: Record<string, unknown>): Response {
  return Response.json(corps, { status: statut, headers: { "cache-control": "no-store" } });
}

const refuser = (statut: number, erreur: string) => repondre(statut, { erreur });

/** Ce qu'il faut pour ajouter quelqu'un, nettoyé ; `null` si ce n'est pas valable. */
export function lireNouveauMembre(donnees: unknown): Omit<Membre, "user_id"> | null {
  if (typeof donnees !== "object" || donnees === null) return null;
  const { email, nom, role } = donnees as Record<string, unknown>;
  if (typeof email !== "string" || typeof nom !== "string" || typeof role !== "string") return null;
  const adresse = email.trim().toLowerCase();
  const propre = nom.trim();
  if (adresse.length > 254 || !EMAIL.test(adresse)) return null;
  if (!propre || propre.length > NOM_MAX) return null;
  if (!(ROLES as readonly string[]).includes(role)) return null;
  return { email: adresse, nom: propre, role: role as Role };
}

export async function gererEquipe(
  requete: Request,
  reglages: Reglages | undefined,
  appeler: typeof fetch = fetch,
): Promise<Response> {
  if (requete.method !== "POST" && requete.method !== "DELETE") {
    return refuser(405, MESSAGES_EQUIPE.invalide);
  }
  // Comme pour le dépôt : seules nos pages peuvent appeler.
  const origine = requete.headers.get("origin");
  if (origine && origine !== new URL(requete.url).origin) {
    return refuser(403, MESSAGES_EQUIPE.pasAdmin);
  }
  const jeton = /^Bearer (\S+)$/.exec(requete.headers.get("authorization") ?? "")?.[1];
  if (!jeton) return refuser(401, MESSAGES_EQUIPE.connexion);
  if (!reglages) {
    console.error("Réglages Supabase absents : SUPABASE_URL, SUPABASE_SECRET_KEY, EMPREINTE_SEL");
    return refuser(500, MESSAGES_EQUIPE.panne);
  }

  // Comme supabase-js : une clé `sb_secret_…` va dans `apikey` seule, jamais en `Bearer` ;
  // les anciennes clés (des jetons) vont aussi en `Bearer`.
  const parDefaut: Record<string, string> = { apikey: reglages.cle };
  if (!reglages.cle.startsWith("sb_")) parDefaut.authorization = `Bearer ${reglages.cle}`;
  const supabase = (chemin: string, init: RequestInit = {}, entetes: Record<string, string> = {}) =>
    appeler(`${reglages.supabase}${chemin}`, {
      ...init,
      headers: { ...parDefaut, "content-type": "application/json", ...entetes },
      signal: AbortSignal.timeout(DELAI_MAX_MS),
    });

  try {
    // Qui appelle ? Le jeton de sa session, vérifié par Supabase.
    const moi = await supabase("/auth/v1/user", {}, { authorization: `Bearer ${jeton}` });
    if (!moi.ok) return refuser(401, MESSAGES_EQUIPE.connexion);
    const { id } = (await moi.json()) as { id: string };
    // Admin ? Même règle que la base : adresse confirmée, compte non bloqué.
    const role = await supabase("/rest/v1/rpc/role_de", {
      method: "POST",
      body: JSON.stringify({ compte: id }),
    });
    if (!role.ok) throw new Error(`role_de : ${role.status}`);
    if ((await role.json()) !== "admin") return refuser(403, MESSAGES_EQUIPE.pasAdmin);

    return requete.method === "POST"
      ? await ajouter(requete, supabase)
      : await retirer(requete, id, supabase);
  } catch (erreur) {
    console.error("Gestion de l'équipe en panne", erreur);
    return refuser(502, MESSAGES_EQUIPE.panne);
  }
}

type Appel = (
  chemin: string,
  init?: RequestInit,
  entetes?: Record<string, string>,
) => Promise<Response>;

async function ajouter(requete: Request, supabase: Appel): Promise<Response> {
  const texte = await requete.text();
  if (texte.length > CORPS_MAX) return refuser(413, MESSAGES_EQUIPE.invalide);
  let donnees: unknown;
  try {
    donnees = JSON.parse(texte);
  } catch {
    return refuser(400, MESSAGES_EQUIPE.invalide);
  }
  const nouveau = lireNouveauMembre(donnees);
  if (!nouveau) return refuser(400, MESSAGES_EQUIPE.invalide);

  // Le compte : créé avec l'adresse déjà confirmée (c'est l'admin qui s'en porte garante), ou
  // celui qui existe déjà pour cette adresse.
  let compte: string | null = null;
  const creation = await supabase("/auth/v1/admin/users", {
    method: "POST",
    body: JSON.stringify({ email: nouveau.email, email_confirm: true }),
  });
  if (creation.ok) {
    compte = ((await creation.json()) as { id: string }).id;
  } else if (creation.status === 422) {
    const existant = await supabase("/rest/v1/rpc/compte_de", {
      method: "POST",
      body: JSON.stringify({ adresse: nouveau.email }),
    });
    if (existant.ok) compte = (await existant.json()) as string | null;
  }
  if (!compte) throw new Error(`création du compte : ${creation.status}`);

  const ajout = await supabase(
    "/rest/v1/equipe",
    { method: "POST", body: JSON.stringify({ user_id: compte, ...nouveau }) },
    { prefer: "return=representation", accept: "application/vnd.pgrst.object+json" },
  );
  if (!ajout.ok && creation.ok) {
    // Le compte vient d'être créé pour rien : on le supprime, pour ne pas laisser de compte hors équipe.
    const annulation = await supabase(`/auth/v1/admin/users/${compte}`, { method: "DELETE" });
    if (!annulation.ok) console.error(`Compte orphelin non supprimé : ${annulation.status}`);
  }
  if (ajout.status === 409) return refuser(409, MESSAGES_EQUIPE.dejaLa);
  if (!ajout.ok) throw new Error(`ajout dans l'équipe : ${ajout.status}`);
  return repondre(201, { membre: (await ajout.json()) as Membre });
}

async function retirer(requete: Request, moi: string, supabase: Appel): Promise<Response> {
  const cible = new URL(requete.url).searchParams.get("id") ?? "";
  if (!UUID.test(cible)) return refuser(400, MESSAGES_EQUIPE.invalide);
  if (cible === moi) return refuser(400, MESSAGES_EQUIPE.toiMeme);

  // D'abord l'équipe (la base refuse de retirer la dernière admin), puis le compte.
  const retrait = await supabase(
    `/rest/v1/equipe?user_id=eq.${cible}`,
    { method: "DELETE" },
    { prefer: "return=representation" },
  );
  if (retrait.status === 409) return refuser(409, MESSAGES_EQUIPE.derniereAdmin);
  if (!retrait.ok) throw new Error(`retrait de l'équipe : ${retrait.status}`);
  if (((await retrait.json()) as unknown[]).length === 0) {
    return refuser(404, MESSAGES_EQUIPE.introuvable);
  }
  const suppression = await supabase(`/auth/v1/admin/users/${cible}`, { method: "DELETE" });
  // Déjà hors de l'équipe : l'accès est coupé même si le compte reste. On le note seulement.
  if (!suppression.ok) console.error(`Compte non supprimé : ${suppression.status}`);
  return repondre(200, { ok: true });
}
