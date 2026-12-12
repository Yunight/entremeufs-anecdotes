import { expect, test, vi } from "vite-plus/test";
import type { Reglages } from "./depot.ts";
import { reveiller } from "./reveil.ts";

const REGLAGES: Reglages = { supabase: "https://projet.supabase.co", cle: "sb_secret_x", sel: "s" };

function requete(secret?: string): Request {
  return new Request("https://anecdotes.test/api/reveil", {
    headers: secret ? { authorization: `Bearer ${secret}` } : {},
  });
}

test("interroge vraiment la base, avec la clé secrète", async () => {
  const appeler = vi.fn<typeof fetch>(async () => Response.json([{ slug: "ex" }]));
  const reponse = await reveiller(requete("chut"), REGLAGES, "chut", appeler);
  expect(reponse.status).toBe(200);
  expect(appeler).toHaveBeenCalledWith(
    "https://projet.supabase.co/rest/v1/themes?select=slug&limit=1",
    expect.objectContaining({ headers: { apikey: "sb_secret_x" } }),
  );
});

test("sans le bon secret, personne ne peut le déclencher", async () => {
  const appeler = vi.fn<typeof fetch>();
  expect((await reveiller(requete(), REGLAGES, "chut", appeler)).status).toBe(401);
  expect((await reveiller(requete("faux"), REGLAGES, "chut", appeler)).status).toBe(401);
  // Secret oublié dans Vercel : fermé, pas ouvert à tous.
  expect((await reveiller(requete("undefined"), REGLAGES, undefined, appeler)).status).toBe(401);
  expect(appeler).not.toHaveBeenCalled();
});

test("signale une base en pause ou injoignable", async () => {
  const enPause = vi.fn<typeof fetch>(async () => new Response(null, { status: 540 }));
  expect((await reveiller(requete("chut"), REGLAGES, "chut", enPause)).status).toBe(502);
  const coupee = vi.fn<typeof fetch>(() => Promise.reject(new TypeError("x")));
  expect((await reveiller(requete("chut"), REGLAGES, "chut", coupee)).status).toBe(502);
});
