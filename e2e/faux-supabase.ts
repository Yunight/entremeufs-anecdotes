/**
 * Faux projet Supabase pour tester les coulisses sans réseau : connexion par code, table des
 * anecdotes avec ses filtres, statistiques. Juste ce que la page demande, comme PostgREST le ferait.
 */
import type { BrowserContext, Route } from "@playwright/test";
import { SUPABASE_E2E } from "../playwright.config.ts";

export type Ligne = {
  id: string;
  envoi: string;
  theme: string;
  texte: string;
  statut: "nouvelle" | "retenue" | "lue" | "ecartee";
  favori: boolean;
  note: string | null;
  cree_le: string;
  modifie_le: string | null;
  modifie_par: string | null;
};

export const CODE = "123456";

/** Comme Supabase : le navigateur a le droit de lire le nombre total d'anecdotes. */
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-expose-headers": "content-range",
};
export const EQUIPE = "animatrice@exemple.fr";

function base64url(objet: object): string {
  return Buffer.from(JSON.stringify(objet)).toString("base64url");
}

function session(email: string) {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const user = {
    id: "00000000-0000-4000-8000-000000000001",
    aud: "authenticated",
    role: "authenticated",
    email,
    app_metadata: {},
    user_metadata: {},
    created_at: new Date().toISOString(),
  };
  return {
    access_token: `${base64url({ alg: "HS256", typ: "JWT" })}.${base64url({ sub: user.id, email, exp, role: "authenticated" })}.signature`,
    token_type: "bearer",
    expires_in: 3600,
    expires_at: exp,
    refresh_token: "rafraichir",
    user,
  };
}

/** L'ancre de l'adresse où ramène le lien reçu par e-mail (flux « implicit » de Supabase). */
export function retourDuLien(email: string): string {
  const { access_token, refresh_token, expires_in, expires_at, token_type } = session(email);
  return `#${new URLSearchParams({
    access_token,
    refresh_token,
    expires_in: String(expires_in),
    expires_at: String(expires_at),
    token_type,
    type: "magiclink",
  })}`;
}

/** Une anecdote de test. `il_y_a` en heures. */
export function ligne(id: number, champs: Partial<Ligne> & { il_y_a?: number } = {}): Ligne {
  const { il_y_a = id, ...reste } = champs;
  return {
    id: `00000000-0000-4000-8000-${String(id).padStart(12, "0")}`,
    envoi: `10000000-0000-4000-8000-${String(id).padStart(12, "0")}`,
    theme: "ex",
    texte: `Anecdote numéro ${id}`,
    statut: "nouvelle",
    favori: false,
    note: null,
    cree_le: new Date(Date.now() - il_y_a * 3_600_000).toISOString(),
    modifie_le: null,
    modifie_par: null,
    ...reste,
  };
}

/** Applique un filtre PostgREST (`eq.x`, `in.(a,b)`, `gte.x`, `lt.x`, `wfts(francais).x`). */
function garder(ligne: Ligne, colonne: string, filtre: string): boolean {
  const valeur = String(ligne[colonne as keyof Ligne] ?? "");
  const [, operateur, argument] = /^([a-z]+(?:\([a-z]+\))?)\.(.*)$/s.exec(filtre) ?? [];
  switch (operateur) {
    case "eq":
      return valeur === argument;
    case "in":
      return argument.slice(1, -1).split(",").includes(valeur);
    case "gte":
      return valeur >= argument;
    case "lt":
      return valeur < argument;
    case "wfts(francais)": {
      const sansAccents = (t: string) =>
        t
          .normalize("NFD")
          .replace(/\p{Diacritic}/gu, "")
          .toLowerCase();
      return sansAccents(argument)
        .split(/\s+/)
        .every((mot) => sansAccents(ligne.texte).includes(mot));
    }
    default:
      throw new Error(`Filtre non imité : ${colonne}=${filtre}`);
  }
}

export type FauxSupabase = {
  lignes: Ligne[];
  /** Adresses qui ont demandé un code. */
  codesDemandes: string[];
  /** Pages où le lien de l'e-mail doit ramener. */
  redirections: (string | null)[];
  /** Filtres reçus par la dernière lecture des anecdotes. */
  derniereLecture: URLSearchParams | undefined;
  /** Fait échouer la prochaine modification. */
  panneAuProchainChangement: boolean;
  /** Retarde la réponse de la prochaine modification (déjà enregistrée), en millisecondes. */
  lenteurAuProchainChangement: number;
};

export async function fauxSupabase(
  context: BrowserContext,
  lignes: Ligne[] = [],
  equipe = [EQUIPE],
): Promise<FauxSupabase> {
  const etat: FauxSupabase = {
    // Copie : un test qui modifie une anecdote ne change pas celles des tests suivants.
    lignes: lignes.map((l) => ({ ...l })),
    codesDemandes: [],
    redirections: [],
    derniereLecture: undefined,
    panneAuProchainChangement: false,
    lenteurAuProchainChangement: 0,
  };
  let connectee: string | undefined;

  await context.route(`${SUPABASE_E2E}/**`, async (route: Route) => {
    const requete = route.request();
    const url = new URL(requete.url());
    const chemin = url.pathname;
    const methode = requete.method();

    if (chemin === "/auth/v1/otp") {
      etat.codesDemandes.push((requete.postDataJSON() as { email: string }).email);
      etat.redirections.push(url.searchParams.get("redirect_to"));
      return route.fulfill({ json: {} });
    }
    if (chemin === "/auth/v1/verify") {
      const { email, token } = requete.postDataJSON() as { email: string; token: string };
      if (token !== CODE) {
        return route.fulfill({
          status: 403,
          json: { code: 403, error_code: "otp_expired", msg: "Token has expired or is invalid" },
        });
      }
      connectee = email;
      return route.fulfill({ json: session(email) });
    }
    if (chemin === "/auth/v1/user") {
      // Arrivée par le lien de l'e-mail : la session vient du jeton, pas d'un code vérifié ici.
      const jeton = requete.headers()["authorization"]?.split(" ")[1]?.split(".")[1];
      if (!connectee && jeton) {
        connectee = (JSON.parse(Buffer.from(jeton, "base64url").toString()) as { email: string })
          .email;
      }
    }
    if (chemin === "/auth/v1/user") return route.fulfill({ json: session(connectee ?? "").user });
    if (chemin === "/auth/v1/logout") {
      connectee = undefined;
      return route.fulfill({ status: 204 });
    }

    const dansEquipe = !!connectee && equipe.includes(connectee);
    if (chemin === "/rest/v1/equipe") {
      return route.fulfill({ json: dansEquipe ? [{ email: connectee }] : [] });
    }
    if (chemin === "/rest/v1/rpc/statistiques") {
      const compte = new Map<string, { theme: string; statut: string; nombre: number }>();
      for (const l of dansEquipe ? etat.lignes : []) {
        const cle = `${l.theme}|${l.statut}`;
        const actuel = compte.get(cle) ?? { theme: l.theme, statut: l.statut, nombre: 0 };
        actuel.nombre += 1;
        compte.set(cle, actuel);
      }
      return route.fulfill({ json: [...compte.values()] });
    }
    if (chemin === "/rest/v1/anecdotes") {
      // Les règles de la base : hors de l'équipe, rien.
      let choisies = dansEquipe ? etat.lignes : [];
      const reglages = new Set(["select", "order", "offset", "limit"]);
      for (const [colonne, filtre] of url.searchParams) {
        if (!reglages.has(colonne)) choisies = choisies.filter((l) => garder(l, colonne, filtre));
      }

      if (methode === "PATCH" || methode === "DELETE") {
        if (etat.panneAuProchainChangement) {
          etat.panneAuProchainChangement = false;
          return route.fulfill({ status: 500, json: { message: "panne" }, headers: CORS });
        }
        if (methode === "DELETE") {
          etat.lignes = etat.lignes.filter((l) => !choisies.includes(l));
          // `.delete().select("id")` : la base renvoie les lignes supprimées.
          if (requete.headers().prefer?.includes("return=representation")) {
            return route.fulfill({ json: choisies.map(({ id }) => ({ id })), headers: CORS });
          }
        } else {
          for (const l of choisies) {
            Object.assign(l, requete.postDataJSON(), {
              modifie_le: new Date().toISOString(),
              modifie_par: connectee,
            });
          }
        }
        // `.select().single()` après une modification : la ligne telle que la base l'a gardée.
        if (requete.headers().accept?.includes("vnd.pgrst.object")) {
          // Copie : la réponse montre la ligne à cet instant, même si elle arrive en retard.
          const reponse = { ...choisies[0] };
          const lenteur = etat.lenteurAuProchainChangement;
          etat.lenteurAuProchainChangement = 0;
          if (lenteur) await new Promise((fini) => setTimeout(fini, lenteur));
          return route.fulfill({ json: reponse, headers: CORS });
        }
        return route.fulfill({ status: 204, headers: CORS });
      }

      etat.derniereLecture = url.searchParams;
      const ancien = url.searchParams.get("order")?.startsWith("cree_le.asc");
      choisies = [...choisies].sort((a, b) =>
        ancien ? a.cree_le.localeCompare(b.cree_le) : b.cree_le.localeCompare(a.cree_le),
      );
      const debut = Number(url.searchParams.get("offset") ?? 0);
      const nombre = Number(url.searchParams.get("limit") ?? choisies.length);
      const page = choisies.slice(debut, debut + nombre);
      const fin = page.length ? debut + page.length - 1 : debut;
      return route.fulfill({
        json: page,
        headers: {
          ...CORS,
          "content-range": `${page.length ? `${debut}-${fin}` : "*"}/${choisies.length}`,
        },
      });
    }
    throw new Error(`Appel Supabase non imité : ${methode} ${chemin}`);
  });
  return etat;
}
