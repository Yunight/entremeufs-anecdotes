/**
 * Faux projet Supabase pour tester les coulisses sans réseau : connexion par lien, table des
 * anecdotes avec ses filtres, statistiques, temps réel. Juste ce que la page demande, comme PostgREST le ferait.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import type { BrowserContext, Route } from "@playwright/test";
import { normaliser } from "../coulisses/import.ts";
import { SUPABASE_E2E } from "../playwright.config.ts";
import { type LigneTheme, themes } from "../src/themes.ts";

export type Ligne = {
  id: string;
  envoi: string;
  auteur: string | null;
  theme: string;
  texte: string;
  statut: "nouvelle" | "retenue" | "lue" | "ecartee";
  favori: boolean;
  note: string | null;
  cree_le: string;
  modifie_le: string | null;
  modifie_par: string | null;
};

/** Comme Supabase : le navigateur a le droit de lire le nombre total d'anecdotes. */
const CORS = {
  "access-control-allow-origin": "*",
  "access-control-expose-headers": "content-range",
};
export const EQUIPE = "animatrice@exemple.fr";

export type Membre = { user_id: string; email: string; nom: string; role: "admin" | "editeur" };

/** Un identifiant de compte par adresse, toujours le même. */
export function idDe(email: string): string {
  const h = createHash("sha256").update(email).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** Un membre de l'équipe : admin par défaut, nommé d'après son adresse. */
export function membre(email: string, champs: Partial<Membre> = {}): Membre {
  return { user_id: idDe(email), email, nom: email.split("@")[0], role: "admin", ...champs };
}

function base64url(objet: object): string {
  return Buffer.from(JSON.stringify(objet)).toString("base64url");
}

function session(email: string) {
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const user = {
    id: idDe(email),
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
    auteur: null,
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
  /** Adresses qui ont demandé un lien. */
  liensDemandes: string[];
  /** Pages où le lien de l'e-mail doit ramener. */
  redirections: (string | null)[];
  /** Filtres reçus par la dernière lecture des anecdotes. */
  derniereLecture: URLSearchParams | undefined;
  /** Fait échouer la prochaine modification. */
  panneAuProchainChangement: boolean;
  /** Retarde la réponse de la prochaine modification (déjà enregistrée), en millisecondes. */
  lenteurAuProchainChangement: number;
  /** Refuse le prochain changement de rôle avec ce code (règles de la base). */
  refusAuProchainRole: "PT409" | undefined;
  /** Nombre de lectures de la table `equipe`. */
  lectures: number;
  /** La table `equipe`. */
  membres: Membre[];
  /** Changements d'adresse demandés : nouvelle adresse et page où ramène le lien. */
  changementsAdresse: { email: string; retour: string | null }[];
  /** Le temps réel : comme si une autre personne de l'équipe, ou un envoi, changeait la table. */
  direct: {
    /** Pages abonnées aux changements de la table des anecdotes. */
    abonnees: () => number;
    ajouter: (...lignes: Ligne[]) => void;
    modifier: (id: string, changement: Partial<Ligne>) => void;
    supprimer: (id: string) => void;
  };
  /** La table des thèmes du formulaire, et les dessins téléversés (nom → contenu). */
  themes: LigneTheme[];
  /** `lu` : faux si le navigateur ne nous a pas montré le fichier (voir `fichierEnvoye`). */
  dessins: Map<string, { type: string; contenu: Buffer; lu: boolean }>;
  /** Taille de chaque lot reçu par l'import Excel. */
  lotsImportes: number[];
};

/** Les thèmes de départ, tels que la migration les range. */
export function themesDeDepart(): LigneTheme[] {
  return themes.map((t, i) => ({
    slug: t.slug,
    titre: t.titre,
    sous_titre: t.sousTitre ?? null,
    invite: t.invite,
    dessin: t.dessin,
    mouvement: t.mouvement,
    ordre: i + 1,
    actif: true,
  }));
}

type Abonnee = { envoyer: (message: string) => void; sujet: string; liaison: number };

/** Les messages du serveur Realtime (Phoenix, format 2.0.0 : un tableau JSON). */
function messageRealtime(
  abonnee: Abonnee,
  type: "INSERT" | "UPDATE" | "DELETE",
  ligne: Partial<Ligne>,
): string {
  return JSON.stringify([
    null,
    null,
    abonnee.sujet,
    "postgres_changes",
    {
      ids: [abonnee.liaison],
      data: {
        type,
        schema: "public",
        table: "anecdotes",
        commit_timestamp: new Date().toISOString(),
        columns: [],
        record: type === "DELETE" ? {} : ligne,
        old_record: type === "INSERT" ? {} : { id: ligne.id },
        errors: null,
      },
    },
  ]);
}

/** Le fichier d'un envoi `multipart/form-data` (Supabase Storage reçoit les Blob ainsi).
    WebKit montre à Playwright les champs texte de l'envoi, mais pas le fichier : sans image
    reconnaissable (signature webp ou png), on garde un dessin de remplacement, pour que la
    suite du parcours (l'affichage) se vérifie quand même. */
function fichierEnvoye(
  type: string,
  corps: Buffer | null,
): { type: string; contenu: Buffer; lu: boolean } {
  const limite = /boundary=(.+)$/.exec(type)?.[1];
  let fichier = corps ?? Buffer.alloc(0);
  let typeFichier = type;
  const debutPartie = fichier.indexOf("Content-Type: image/");
  if (limite && debutPartie >= 0) {
    typeFichier =
      /Content-Type: (\S+)/.exec(fichier.subarray(debutPartie, debutPartie + 60).toString())?.[1] ??
      "image/webp";
    const debut = fichier.indexOf("\r\n\r\n", debutPartie) + 4;
    fichier = fichier.subarray(debut, fichier.indexOf(`\r\n--${limite}`, debut));
  }
  const image =
    (fichier.subarray(0, 4).toString("latin1") === "RIFF" &&
      fichier.subarray(8, 12).toString("latin1") === "WEBP") ||
    fichier.subarray(0, 8).equals(Buffer.from("\x89PNG\r\n\x1a\n", "latin1"));
  if (!image) return { type: "image/webp", contenu: REMPLACANT, lu: false };
  return { type: typeFichier, contenu: fichier, lu: true };
}

const REMPLACANT = readFileSync("src/dessins/coeur.webp");

export async function fauxSupabase(
  context: BrowserContext,
  lignes: Ligne[] = [],
  equipe: (string | Membre)[] = [EQUIPE],
): Promise<FauxSupabase> {
  const etat: FauxSupabase = {
    // Copie : un test qui modifie une anecdote ne change pas celles des tests suivants.
    lignes: lignes.map((l) => ({ ...l })),
    liensDemandes: [],
    redirections: [],
    derniereLecture: undefined,
    panneAuProchainChangement: false,
    lenteurAuProchainChangement: 0,
    refusAuProchainRole: undefined,
    lectures: 0,
    membres: equipe.map((m) => (typeof m === "string" ? membre(m) : { ...m })),
    changementsAdresse: [],
    themes: themesDeDepart(),
    dessins: new Map(),
    lotsImportes: [],
    direct: {
      abonnees: () => abonnees.length,
      ajouter: (...nouvelles) => {
        for (const ligne of nouvelles) {
          etat.lignes.push({ ...ligne });
          for (const a of abonnees) a.envoyer(messageRealtime(a, "INSERT", ligne));
        }
      },
      modifier: (id, changement) => {
        const ligne = etat.lignes.find((l) => l.id === id);
        if (!ligne) throw new Error(`Anecdote ${id} introuvable`);
        Object.assign(ligne, changement);
        for (const a of abonnees) a.envoyer(messageRealtime(a, "UPDATE", ligne));
      },
      supprimer: (id) => {
        etat.lignes = etat.lignes.filter((l) => l.id !== id);
        for (const a of abonnees) a.envoyer(messageRealtime(a, "DELETE", { id }));
      },
    },
  };
  const abonnees: Abonnee[] = [];

  // Le serveur Realtime : rejoindre le canal, battements de cœur, départ.
  await context.routeWebSocket(/\/realtime\/v1\/websocket/, (ws) => {
    let abonnee: Abonnee | undefined;
    const quitter = () => {
      if (abonnee) abonnees.splice(abonnees.indexOf(abonnee), 1);
      abonnee = undefined;
    };
    ws.onMessage((brut) => {
      const [rejoint, ref, sujet, evenement, contenu] = JSON.parse(String(brut)) as [
        string | null,
        string,
        string,
        string,
        { config?: { postgres_changes?: object[] } },
      ];
      const repondre = (reponse: object) =>
        ws.send(
          JSON.stringify([rejoint, ref, sujet, "phx_reply", { status: "ok", response: reponse }]),
        );
      if (evenement === "phx_join") {
        const liaisons = (contenu.config?.postgres_changes ?? []).map((filtre, i) => ({
          ...filtre,
          id: i + 1,
        }));
        repondre({ postgres_changes: liaisons });
        if (liaisons.length) {
          quitter();
          abonnee = { envoyer: (m) => ws.send(m), sujet, liaison: 1 };
          abonnees.push(abonnee);
        }
      } else if (evenement === "phx_leave") {
        quitter();
        repondre({});
      } else if (evenement === "heartbeat") {
        repondre({});
      }
    });
    ws.onClose(quitter);
  });
  const membreDe = (email: string | undefined) => etat.membres.find((m) => m.email === email);
  let connectee: string | undefined;

  await context.route(`${SUPABASE_E2E}/**`, async (route: Route) => {
    const requete = route.request();
    const url = new URL(requete.url());
    const chemin = url.pathname;
    const methode = requete.method();

    if (chemin === "/auth/v1/otp") {
      etat.liensDemandes.push((requete.postDataJSON() as { email: string }).email);
      etat.redirections.push(url.searchParams.get("redirect_to"));
      return route.fulfill({ json: {} });
    }
    if (chemin === "/auth/v1/user") {
      // Arrivée par le lien de l'e-mail : la session vient du jeton de l'ancre.
      const jeton = requete.headers()["authorization"]?.split(" ")[1]?.split(".")[1];
      if (!connectee && jeton) {
        connectee = (JSON.parse(Buffer.from(jeton, "base64url").toString()) as { email: string })
          .email;
      }
    }
    if (chemin === "/auth/v1/user" && methode === "PUT") {
      const { email } = requete.postDataJSON() as { email: string };
      if (etat.membres.some((m) => m.email === email)) {
        return route.fulfill({
          status: 422,
          json: { code: 422, error_code: "email_exists", msg: "Email address already registered" },
        });
      }
      etat.changementsAdresse.push({ email, retour: url.searchParams.get("redirect_to") });
      return route.fulfill({ json: session(connectee ?? "").user });
    }
    if (chemin === "/auth/v1/user") return route.fulfill({ json: session(connectee ?? "").user });
    if (chemin === "/auth/v1/logout") {
      connectee = undefined;
      return route.fulfill({ status: 204 });
    }

    const moi = membreDe(connectee);
    const dansEquipe = !!moi;
    if (chemin === "/rest/v1/equipe") {
      if (methode === "GET") etat.lectures += 1;
      // Les règles de la base : l'équipe se voit ; on se modifie soi-même, l'admin modifie tout le monde.
      let choisis = dansEquipe ? etat.membres : [];
      for (const [colonne, filtre] of url.searchParams) {
        if (colonne === "select" || colonne === "order") continue;
        const [, valeur] = /^eq\.(.*)$/.exec(filtre) ?? [];
        if (valeur === undefined) throw new Error(`Filtre non imité : ${colonne}=${filtre}`);
        choisis = choisis.filter((m) => m[colonne as keyof Membre] === valeur);
      }
      const objet = requete.headers().accept?.includes("vnd.pgrst.object");
      if (methode === "PATCH") {
        const champs = requete.postDataJSON() as Partial<Membre>;
        if (moi?.role !== "admin") choisis = choisis.filter((m) => m === moi);
        if (champs.role && moi?.role !== "admin") {
          return route.fulfill({ status: 403, json: { code: "PT403", message: "réservé" } });
        }
        if (champs.role && etat.refusAuProchainRole) {
          const code = etat.refusAuProchainRole;
          etat.refusAuProchainRole = undefined;
          return route.fulfill({ status: 409, json: { code, message: "refusé" } });
        }
        const admins = etat.membres.filter((m) => m.role === "admin");
        if (champs.role === "editeur" && admins.every((a) => choisis.includes(a))) {
          return route.fulfill({ status: 409, json: { code: "PT409", message: "dernière admin" } });
        }
        for (const m of choisis) Object.assign(m, champs);
      } else {
        choisis = [...choisis].sort((a, b) => a.nom.localeCompare(b.nom));
      }
      if (objet) {
        if (choisis.length !== 1) {
          return route.fulfill({
            status: 406,
            json: { code: "PGRST116", message: "pas une ligne" },
          });
        }
        return route.fulfill({ json: { ...choisis[0] }, headers: CORS });
      }
      return route.fulfill({ json: choisis.map((m) => ({ ...m })), headers: CORS });
    }
    if (chemin === "/rest/v1/themes") {
      // Tout le monde lit ; seules les admins écrivent (sinon : aucune ligne touchée, comme RLS).
      const admin = moi?.role === "admin";
      const [, slug] = /^eq\.(.*)$/.exec(url.searchParams.get("slug") ?? "") ?? [];
      const visees = etat.themes.filter((t) => slug === undefined || t.slug === slug);
      const copie = (liste: LigneTheme[]) => liste.map((t) => ({ ...t }));
      if (methode === "GET") {
        return route.fulfill({
          json: copie([...visees].sort((a, b) => a.ordre - b.ordre)),
          headers: CORS,
        });
      }
      if (methode === "POST") {
        if (!admin) {
          return route.fulfill({ status: 403, json: { code: "42501", message: "RLS" } });
        }
        const nouveau = requete.postDataJSON() as Partial<LigneTheme> & { slug: string };
        if (etat.themes.some((t) => t.slug === nouveau.slug)) {
          return route.fulfill({ status: 409, json: { code: "23505", message: "doublon" } });
        }
        const ligne = { sous_titre: null, invite: "", actif: true, ...nouveau } as LigneTheme;
        etat.themes.push(ligne);
        return route.fulfill({ status: 201, json: copie([ligne]), headers: CORS });
      }
      const touchees = admin ? visees : [];
      if (methode === "PATCH") {
        for (const t of touchees) Object.assign(t, requete.postDataJSON());
        return route.fulfill({ json: copie(touchees), headers: CORS });
      }
      if (methode === "DELETE") {
        if (touchees.some((t) => etat.lignes.some((l) => l.theme === t.slug))) {
          return route.fulfill({ status: 409, json: { code: "23503", message: "anecdotes" } });
        }
        etat.themes = etat.themes.filter((t) => !touchees.includes(t));
        return route.fulfill({ json: copie(touchees), headers: CORS });
      }
    }
    if (chemin === "/storage/v1/object/list/dessins") {
      return route.fulfill({
        json: [...etat.dessins.keys()].map((name) => ({ name, id: name })),
        headers: CORS,
      });
    }
    if (chemin.startsWith("/storage/v1/object/dessins/") && methode === "POST") {
      if (moi?.role !== "admin") {
        return route.fulfill({ status: 403, json: { statusCode: "403", error: "RLS" } });
      }
      const nom = chemin.slice("/storage/v1/object/dessins/".length);
      etat.dessins.set(
        nom,
        fichierEnvoye(requete.headers()["content-type"] ?? "", requete.postDataBuffer()),
      );
      return route.fulfill({ json: { Key: `dessins/${nom}`, Id: nom }, headers: CORS });
    }
    // Import Excel : comme la base, réservé aux admins, sans rien ajouter de ce qu'elle a déjà.
    if (chemin === "/rest/v1/rpc/importer_anecdotes") {
      if (moi?.role !== "admin") {
        return route.fulfill({
          status: 403,
          json: { code: "PT403", message: "Réservé aux admins" },
        });
      }
      const { lignes } = requete.postDataJSON() as {
        lignes: { envoi: string; theme: string; texte: string; cree_le: string | null }[];
      };
      etat.lotsImportes.push(lignes.length);
      const cle = (l: { theme: string; texte: string }) => `${l.theme}\n${normaliser(l.texte)}`;
      const deja = new Set(etat.lignes.map(cle));
      let ajoutees = 0;
      for (const l of lignes) {
        if (deja.has(cle(l))) continue;
        deja.add(cle(l));
        etat.lignes.push({
          ...ligne(etat.lignes.length + 1000),
          id: crypto.randomUUID(),
          envoi: l.envoi,
          theme: l.theme,
          texte: l.texte.trim(),
          cree_le: l.cree_le ?? new Date().toISOString(),
        });
        ajoutees++;
      }
      return route.fulfill({ json: ajoutees });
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
          // Comme Realtime : toutes les pages ouvertes l'apprennent, celle qui supprime comprise.
          for (const { id } of choisies) {
            for (const a of abonnees) a.envoyer(messageRealtime(a, "DELETE", { id }));
          }
          // `.delete().select("id")` : la base renvoie les lignes supprimées.
          if (requete.headers().prefer?.includes("return=representation")) {
            return route.fulfill({ json: choisies.map(({ id }) => ({ id })), headers: CORS });
          }
        } else {
          for (const l of choisies) {
            Object.assign(l, requete.postDataJSON(), {
              modifie_le: new Date().toISOString(),
              modifie_par: moi?.nom ?? connectee,
            });
            for (const a of abonnees) a.envoyer(messageRealtime(a, "UPDATE", l));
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

  // Les dessins téléversés, servis par notre site (en ligne, `vercel.json` les prend au stockage).
  await context.route(
    /^http:\/\/localhost:\d+\/dessins\/[a-z0-9-]+\.(webp|png)$/,
    async (route: Route) => {
      const nom = new URL(route.request().url()).pathname.split("/").pop() ?? "";
      const dessin = etat.dessins.get(nom);
      if (!dessin) return route.fulfill({ status: 404 });
      return route.fulfill({ body: dessin.contenu, contentType: dessin.type });
    },
  );

  // Notre API de l'équipe (ajouter, retirer) : elle vérifie le jeton, comme la vraie.
  await context.route("**/api/equipe**", async (route: Route) => {
    const requete = route.request();
    const jeton = requete.headers()["authorization"]?.split(" ")[1]?.split(".")[1];
    const email = jeton
      ? (JSON.parse(Buffer.from(jeton, "base64url").toString()) as { email: string }).email
      : undefined;
    if (membreDe(email)?.role !== "admin") {
      return route.fulfill({ status: 403, json: { erreur: "Réservé aux admins." } });
    }
    if (requete.method() === "POST") {
      const nouveau = requete.postDataJSON() as Omit<Membre, "user_id">;
      if (membreDe(nouveau.email)) {
        return route.fulfill({
          status: 409,
          json: { erreur: "Cette adresse est déjà dans l'équipe." },
        });
      }
      const ajoute = membre(nouveau.email, nouveau);
      etat.membres.push(ajoute);
      return route.fulfill({ status: 201, json: { membre: ajoute } });
    }
    const id = new URL(requete.url()).searchParams.get("id");
    etat.membres = etat.membres.filter((m) => m.user_id !== id);
    return route.fulfill({ status: 204 });
  });
  return etat;
}
