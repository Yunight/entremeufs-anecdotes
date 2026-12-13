import { expect, test, vi } from "vite-plus/test";
import type { Reglages } from "./depot.ts";
import { gererEquipe, lireNouveauMembre, MESSAGES_EQUIPE } from "./equipe.ts";

const REGLAGES: Reglages = { supabase: "https://projet.supabase.co", cle: "sb_secret_x", sel: "s" };
const SITE = "https://anecdotes.test";
const ADMIN = "00000000-0000-4000-8000-000000000001";
const AUTRE = "00000000-0000-4000-8000-000000000002";

type Reponses = Partial<Record<string, () => Response>>;

/** Faux Supabase : une réponse par « MÉTHODE /chemin », et la liste des appels reçus. */
function faux(reponses: Reponses = {}) {
  const parDefaut: Reponses = {
    "GET /auth/v1/user": () => Response.json({ id: ADMIN }),
    "POST /rest/v1/rpc/role_de": () => Response.json("admin"),
    "POST /auth/v1/admin/users": () => Response.json({ id: AUTRE }),
    "POST /rest/v1/equipe": () =>
      Response.json(
        { user_id: AUTRE, email: "lea@exemple.fr", nom: "Léa", role: "editeur" },
        { status: 201 },
      ),
    "DELETE /rest/v1/equipe": () => Response.json([{ user_id: AUTRE }]),
    [`DELETE /auth/v1/admin/users/${AUTRE}`]: () => new Response(null, { status: 200 }),
  };
  const appels: { cle: string; init: RequestInit }[] = [];
  const appeler = vi.fn<typeof fetch>(async (adresse, init = {}) => {
    const url = new URL(adresse as string);
    const cle = `${init.method ?? "GET"} ${url.pathname}`;
    appels.push({ cle, init });
    const repondre = reponses[cle] ?? parDefaut[cle];
    if (!repondre) throw new Error(`appel inattendu : ${cle}`);
    return repondre();
  });
  return { appeler, appels, chemins: () => appels.map((a) => a.cle) };
}

function requete(
  methode: "POST" | "DELETE" | "GET",
  { corps, chemin = "/api/equipe", entetes = {} } = {} as {
    corps?: unknown;
    chemin?: string;
    entetes?: Record<string, string>;
  },
): Request {
  return new Request(`${SITE}${chemin}`, {
    method: methode,
    headers: {
      "content-type": "application/json",
      origin: SITE,
      authorization: "Bearer jeton-de-session",
      ...entetes,
    },
    ...(corps === undefined ? {} : { body: JSON.stringify(corps) }),
  });
}

const LEA = { email: " Lea@Exemple.fr ", nom: " Léa ", role: "editeur" };

test("une admin ajoute un membre : compte créé, adresse confirmée, puis ajout à l'équipe", async () => {
  const { appeler, appels, chemins } = faux();
  const reponse = await gererEquipe(requete("POST", { corps: LEA }), REGLAGES, appeler);
  expect(reponse.status).toBe(201);
  expect(await reponse.json()).toMatchObject({ membre: { nom: "Léa", role: "editeur" } });
  expect(chemins()).toEqual([
    "GET /auth/v1/user",
    "POST /rest/v1/rpc/role_de",
    "POST /auth/v1/admin/users",
    "POST /rest/v1/equipe",
  ]);
  // Le jeton de la personne sert à savoir qui elle est ; la clé secrète, à tout le reste.
  expect(appels[0]?.init.headers).toMatchObject({
    apikey: "sb_secret_x",
    authorization: "Bearer jeton-de-session",
  });
  expect(appels[2]?.init.headers).not.toHaveProperty("authorization");
  expect(JSON.parse(appels[2]?.init.body as string)).toEqual({
    email: "lea@exemple.fr",
    email_confirm: true,
  });
  expect(JSON.parse(appels[3]?.init.body as string)).toEqual({
    user_id: AUTRE,
    email: "lea@exemple.fr",
    nom: "Léa",
    role: "editeur",
  });
});

test("une adresse qui a déjà un compte le réutilise", async () => {
  const { appeler, chemins } = faux({
    "POST /auth/v1/admin/users": () => Response.json({ code: "email_exists" }, { status: 422 }),
    "POST /rest/v1/rpc/compte_de": () => Response.json(AUTRE),
  });
  const reponse = await gererEquipe(requete("POST", { corps: LEA }), REGLAGES, appeler);
  expect(reponse.status).toBe(201);
  expect(chemins()).toContain("POST /rest/v1/rpc/compte_de");
});

test("ajout dans l'équipe raté : le compte tout juste créé est supprimé", async () => {
  const erreur = vi.spyOn(console, "error").mockImplementation(() => {});
  for (const statut of [409, 500]) {
    const { appeler, chemins } = faux({
      "POST /rest/v1/equipe": () => Response.json({}, { status: statut }),
    });
    await gererEquipe(requete("POST", { corps: LEA }), REGLAGES, appeler);
    expect(chemins()).toContain(`DELETE /auth/v1/admin/users/${AUTRE}`);
  }
  // Un compte qui existait avant, lui, n'est jamais supprimé.
  const { appeler, chemins } = faux({
    "POST /auth/v1/admin/users": () => Response.json({ code: "email_exists" }, { status: 422 }),
    "POST /rest/v1/rpc/compte_de": () => Response.json(AUTRE),
    "POST /rest/v1/equipe": () => Response.json({}, { status: 409 }),
  });
  await gererEquipe(requete("POST", { corps: LEA }), REGLAGES, appeler);
  expect(chemins()).not.toContain(`DELETE /auth/v1/admin/users/${AUTRE}`);
  erreur.mockRestore();
});

test("déjà dans l'équipe : refus clair", async () => {
  const { appeler } = faux({
    "POST /rest/v1/equipe": () => Response.json({ code: "23505" }, { status: 409 }),
  });
  const reponse = await gererEquipe(requete("POST", { corps: LEA }), REGLAGES, appeler);
  expect(reponse.status).toBe(409);
  expect(await reponse.json()).toEqual({ erreur: MESSAGES_EQUIPE.dejaLa });
});

test("une éditrice ne peut ni ajouter ni retirer", async () => {
  for (const role of ["editeur", null]) {
    const { appeler, chemins } = faux({ "POST /rest/v1/rpc/role_de": () => Response.json(role) });
    const ajout = await gererEquipe(requete("POST", { corps: LEA }), REGLAGES, appeler);
    expect(ajout.status).toBe(403);
    const retrait = await gererEquipe(
      requete("DELETE", { chemin: `/api/equipe?id=${AUTRE}` }),
      REGLAGES,
      appeler,
    );
    expect(retrait.status).toBe(403);
    expect(chemins()).not.toContain("POST /auth/v1/admin/users");
    expect(chemins()).not.toContain("DELETE /rest/v1/equipe");
  }
});

test("sans session valable, ou depuis un autre site : rien ne se passe", async () => {
  const sansJeton = faux();
  const r1 = await gererEquipe(
    requete("POST", { corps: LEA, entetes: { authorization: "" } }),
    REGLAGES,
    sansJeton.appeler,
  );
  expect(r1.status).toBe(401);
  expect(sansJeton.appeler).not.toHaveBeenCalled();

  const expiree = faux({ "GET /auth/v1/user": () => new Response("{}", { status: 401 }) });
  const r2 = await gererEquipe(requete("POST", { corps: LEA }), REGLAGES, expiree.appeler);
  expect(r2.status).toBe(401);
  expect(expiree.chemins()).toEqual(["GET /auth/v1/user"]);

  const ailleurs = faux();
  const r3 = await gererEquipe(
    requete("POST", { corps: LEA, entetes: { origin: "https://pirate.test" } }),
    REGLAGES,
    ailleurs.appeler,
  );
  expect(r3.status).toBe(403);
  expect(ailleurs.appeler).not.toHaveBeenCalled();

  const get = faux();
  expect((await gererEquipe(requete("GET"), REGLAGES, get.appeler)).status).toBe(405);
});

test("adresse, nom ou rôle invalides : refusés avant toute création", () => {
  expect(lireNouveauMembre(LEA)).toEqual({ email: "lea@exemple.fr", nom: "Léa", role: "editeur" });
  for (const mauvais of [
    { ...LEA, email: "pas-une-adresse" },
    { ...LEA, email: "a b@c.fr" },
    { ...LEA, nom: "   " },
    { ...LEA, nom: "x".repeat(61) },
    { ...LEA, role: "superadmin" },
    { ...LEA, role: undefined },
    null,
    "texte",
  ]) {
    expect(lireNouveauMembre(mauvais)).toBeNull();
  }
});

test("retirer : d'abord l'équipe, puis le compte", async () => {
  const { appeler, chemins } = faux();
  const reponse = await gererEquipe(
    requete("DELETE", { chemin: `/api/equipe?id=${AUTRE}` }),
    REGLAGES,
    appeler,
  );
  expect(reponse.status).toBe(200);
  expect(chemins().slice(2)).toEqual([
    "DELETE /rest/v1/equipe",
    `DELETE /auth/v1/admin/users/${AUTRE}`,
  ]);
});

test("retirer : pas soi-même, pas la dernière admin, pas un identifiant bizarre", async () => {
  const soi = faux();
  const r1 = await gererEquipe(
    requete("DELETE", { chemin: `/api/equipe?id=${ADMIN}` }),
    REGLAGES,
    soi.appeler,
  );
  expect(await r1.json()).toEqual({ erreur: MESSAGES_EQUIPE.toiMeme });

  const derniere = faux({
    "DELETE /rest/v1/equipe": () => Response.json({ code: "PT409" }, { status: 409 }),
  });
  const r2 = await gererEquipe(
    requete("DELETE", { chemin: `/api/equipe?id=${AUTRE}` }),
    REGLAGES,
    derniere.appeler,
  );
  expect(r2.status).toBe(409);
  expect(derniere.chemins()).not.toContain(`DELETE /auth/v1/admin/users/${AUTRE}`);

  const bizarre = faux();
  const r3 = await gererEquipe(
    requete("DELETE", { chemin: "/api/equipe?id=x%27%20or%201=1" }),
    REGLAGES,
    bizarre.appeler,
  );
  expect(r3.status).toBe(400);

  const partie = faux({ "DELETE /rest/v1/equipe": () => Response.json([]) });
  const r4 = await gererEquipe(
    requete("DELETE", { chemin: `/api/equipe?id=${AUTRE}` }),
    REGLAGES,
    partie.appeler,
  );
  expect(r4.status).toBe(404);
});

test("Supabase en panne : message clair, rien d'inventé", async () => {
  const erreur = vi.spyOn(console, "error").mockImplementation(() => {});
  const { appeler } = faux({
    "POST /auth/v1/admin/users": () => new Response("{}", { status: 500 }),
  });
  const reponse = await gererEquipe(requete("POST", { corps: LEA }), REGLAGES, appeler);
  expect(reponse.status).toBe(502);
  expect(await reponse.json()).toEqual({ erreur: MESSAGES_EQUIPE.panne });
  erreur.mockRestore();
});
