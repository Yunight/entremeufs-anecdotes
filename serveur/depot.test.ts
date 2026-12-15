import { expect, test, vi } from "vite-plus/test";
import {
  deposer,
  empreinte,
  lireAnecdotes,
  lireAuteur,
  MESSAGES,
  type Reglages,
  cleDAdresse,
  reglagesDepuis,
} from "./depot.ts";

const REGLAGES: Reglages = {
  supabase: "https://projet.supabase.co",
  cle: "sb_secret_x",
  sel: "sel",
};
const SITE = "https://anecdotes.test";

function requete(corps: unknown, entetes: Record<string, string> = {}): Request {
  return new Request(`${SITE}/api/anecdotes`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: SITE, ...entetes },
    body: typeof corps === "string" ? corps : JSON.stringify(corps),
  });
}

function supabase(statut = 200) {
  return vi.fn<typeof fetch>(async () => new Response("{}", { status: statut }));
}

const BON = { anecdotes: [{ theme: "ex", texte: "  Il a gardé mon chat  " }] };

test("dépose les anecdotes nettoyées dans Supabase, avec la clé secrète", async () => {
  const appeler = supabase();
  const reponse = await deposer(
    requete(BON, { "x-forwarded-for": "1.2.3.4, 10.0.0.1" }),
    REGLAGES,
    appeler,
  );
  expect(reponse.status).toBe(201);
  const [adresse, options] = appeler.mock.calls[0];
  expect(adresse).toBe("https://projet.supabase.co/rest/v1/rpc/deposer_anecdotes");
  expect(options?.headers).toEqual({ apikey: "sb_secret_x", "content-type": "application/json" });
  const envoye = JSON.parse(options?.body as string);
  expect(envoye.anecdotes).toEqual([{ theme: "ex", texte: "Il a gardé mon chat" }]);
  // Jamais l'adresse IP elle-même.
  expect(envoye.empreinte).toBe(empreinte("1.2.3.4", "sel"));
  expect(options?.body as string).not.toContain("1.2.3.4");
});

test("une ancienne clé service_role part aussi en Bearer", async () => {
  const appeler = supabase();
  await deposer(requete(BON), { ...REGLAGES, cle: "eyJhbGciOi" }, appeler);
  expect(appeler.mock.calls[0][1]?.headers).toMatchObject({ authorization: "Bearer eyJhbGciOi" });
});

test("l'empreinte change chaque jour et dépend du sel", () => {
  const lundi = new Date("2026-12-14T10:00:00Z");
  const mardi = new Date("2026-12-15T10:00:00Z");
  expect(empreinte("1.2.3.4", "sel", lundi)).toBe(empreinte("1.2.3.4", "sel", lundi));
  expect(empreinte("1.2.3.4", "sel", lundi)).not.toBe(empreinte("1.2.3.4", "sel", mardi));
  expect(empreinte("1.2.3.4", "sel", lundi)).not.toBe(empreinte("1.2.3.4", "autre", lundi));
});

test.each([
  ["pas un objet", "[]"],
  ["sans anecdotes", {}],
  ["liste vide", { anecdotes: [] }],
  ["identifiant de thème mal formé", { anecdotes: [{ theme: "../equipe", texte: "x" }] }],
  [
    "trop d'anecdotes",
    { anecdotes: Array.from({ length: 21 }, (_, i) => ({ theme: `t${i}`, texte: "x" })) },
  ],
  [
    "thème en double",
    {
      anecdotes: [
        { theme: "ex", texte: "a" },
        { theme: "ex", texte: "b" },
      ],
    },
  ],
  ["texte vide", { anecdotes: [{ theme: "ex", texte: "  \n " }] }],
  ["texte pas une chaîne", { anecdotes: [{ theme: "ex", texte: 42 }] }],
  ["texte trop long", { anecdotes: [{ theme: "ex", texte: "a".repeat(30_001) }] }],
  ["anecdote nulle", { anecdotes: [null] }],
])("refuse un envoi mal formé : %s", async (_, corps) => {
  const appeler = supabase();
  const reponse = await deposer(requete(corps), REGLAGES, appeler);
  expect(reponse.status).toBe(400);
  expect(await reponse.json()).toEqual({ erreur: MESSAGES.invalide });
  expect(appeler).not.toHaveBeenCalled();
});

test("accepte exactement 30 000 signes et une anecdote par thème", () => {
  expect(lireAnecdotes({ anecdotes: [{ theme: "ex", texte: "a".repeat(30_000) }] })).toHaveLength(
    1,
  );
});

test("refuse le JSON cassé, un autre type de contenu, un corps énorme", async () => {
  const appeler = supabase();
  expect((await deposer(requete("{pas du json"), REGLAGES, appeler)).status).toBe(400);
  expect(
    (await deposer(requete(BON, { "content-type": "text/plain" }), REGLAGES, appeler)).status,
  ).toBe(415);
  const enorme = { anecdotes: [{ theme: "ex", texte: "a".repeat(1_300_000) }] };
  expect((await deposer(requete(enorme), REGLAGES, appeler)).status).toBe(413);
  expect(appeler).not.toHaveBeenCalled();
});

test("refuse un envoi venu d'un autre site", async () => {
  const appeler = supabase();
  const reponse = await deposer(requete(BON, { origin: "https://pirate.test" }), REGLAGES, appeler);
  expect(reponse.status).toBe(403);
  expect(appeler).not.toHaveBeenCalled();
});

test("refuse autre chose qu'un POST", async () => {
  const reponse = await deposer(new Request(`${SITE}/api/anecdotes`), REGLAGES, supabase());
  expect(reponse.status).toBe(405);
});

test("trop d'envois : le message gentil de la limite", async () => {
  const reponse = await deposer(requete(BON), REGLAGES, supabase(429));
  expect(reponse.status).toBe(429);
  expect(await reponse.json()).toEqual({ erreur: MESSAGES.tropDEnvois });
});

test("Supabase en panne ou injoignable : 502 sans rien révéler", async () => {
  const erreur = vi.spyOn(console, "error").mockImplementation(() => {});
  for (const appeler of [
    supabase(503),
    vi.fn<typeof fetch>(() => Promise.reject(new TypeError("x"))),
  ]) {
    const reponse = await deposer(requete(BON), REGLAGES, appeler);
    expect(reponse.status).toBe(502);
    expect(await reponse.json()).toEqual({ erreur: MESSAGES.panne });
  }
  // Les journaux ne contiennent jamais le texte des anecdotes.
  expect(JSON.stringify(erreur.mock.calls)).not.toContain("chat");
  erreur.mockRestore();
});

test("sans réglages, rien ne part et l'erreur est claire", async () => {
  const erreur = vi.spyOn(console, "error").mockImplementation(() => {});
  const reponse = await deposer(requete(BON), reglagesDepuis({}), supabase());
  expect(reponse.status).toBe(500);
  erreur.mockRestore();
});

test("les réglages se lisent dans l'environnement, sans la barre finale", () => {
  expect(
    reglagesDepuis({
      SUPABASE_URL: "https://p.supabase.co/",
      SUPABASE_SECRET_KEY: "k",
      EMPREINTE_SEL: "s",
    }),
  ).toEqual({ supabase: "https://p.supabase.co", cle: "k", sel: "s" });
});

test("la clé publiable mise à la place de la secrète est refusée, avec un message clair", () => {
  const erreur = vi.spyOn(console, "error").mockImplementation(() => {});
  expect(
    reglagesDepuis({
      SUPABASE_URL: "https://p.supabase.co",
      SUPABASE_SECRET_KEY: "sb_publishable_abc",
      EMPREINTE_SEL: "s",
    }),
  ).toBeUndefined();
  expect(erreur).toHaveBeenCalledWith(expect.stringContaining("clé publiable"));
  erreur.mockRestore();
});

test("IPv6 : tout le bloc /64 compte pour une seule connexion", () => {
  expect(cleDAdresse("2a01:cb00:1234:5678:aaaa:bbbb:cccc:dddd")).toBe("2a01:cb00:1234:5678::/64");
  expect(cleDAdresse("2a01:cb00:1234:5678::1")).toBe("2a01:cb00:1234:5678::/64");
  expect(cleDAdresse("2A01:CB00:1234:5678:0:0:0:2")).toBe("2a01:cb00:1234:5678::/64");
  expect(cleDAdresse("2a01:cb00::1")).toBe("2a01:cb00:0:0::/64");
  expect(cleDAdresse("2a01:0cb0:0001:0000::9")).toBe("2a01:cb0:1:0::/64");
  expect(cleDAdresse("[2a01:cb00:1:2::3]")).toBe("2a01:cb00:1:2::/64");
  expect(cleDAdresse("fe80::1%eth0")).toBe("fe80:0:0:0::/64");
});

test("IPv4, même écrite à la mode IPv6, reste l'adresse entière", () => {
  expect(cleDAdresse("203.0.113.7")).toBe("203.0.113.7");
  expect(cleDAdresse("::ffff:203.0.113.7")).toBe("203.0.113.7");
  expect(cleDAdresse(" 203.0.113.7 ")).toBe("203.0.113.7");
  expect(cleDAdresse("inconnue")).toBe("inconnue");
});

test("deux adresses du même bloc IPv6 donnent la même empreinte", async () => {
  const corps: string[] = [];
  const appeler = (async (_url: string, init?: RequestInit) => {
    corps.push(init?.body as string);
    return new Response("null", { status: 200 });
  }) as typeof fetch;
  const reglages = { supabase: "https://p.supabase.co", cle: "sb_secret_x", sel: "s" };
  for (const ip of ["2a01:cb00:1:2::a", "2a01:cb00:1:2:ffff::b"]) {
    const r = requete(BON);
    r.headers.set("x-forwarded-for", ip);
    await deposer(r, reglages, appeler);
  }
  const empreintes = corps.map((c) => (JSON.parse(c) as { empreinte: string }).empreinte);
  expect(empreintes[0]).toBe(empreintes[1]);
});

test("l'identifiant anonyme part avec l'envoi ; absent ou abîmé, l'envoi part quand même", async () => {
  const auteur = "8A1D2C3B-4E5F-4A6B-9C7D-0E1F2A3B4C5D";
  expect(lireAuteur({ auteur })).toBe(auteur.toLowerCase());
  expect(lireAuteur({})).toBeNull();
  expect(lireAuteur({ auteur: "moi@exemple.fr" })).toBeNull();
  expect(lireAuteur({ auteur: 42 })).toBeNull();
  expect(lireAuteur(null)).toBeNull();

  const corps: string[] = [];
  const appeler = (async (_url: string, init?: RequestInit) => {
    corps.push(init?.body as string);
    return new Response("null", { status: 200 });
  }) as typeof fetch;
  expect((await deposer(requete({ ...BON, auteur }), REGLAGES, appeler)).status).toBe(201);
  expect((await deposer(requete({ ...BON, auteur: "pas un id" }), REGLAGES, appeler)).status).toBe(
    201,
  );
  expect(corps.map((c) => (JSON.parse(c) as { auteur: string | null }).auteur)).toEqual([
    auteur.toLowerCase(),
    null,
  ]);
});
