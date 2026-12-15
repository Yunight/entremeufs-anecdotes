import { createHash } from "node:crypto";
import { resolve } from "node:path";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, loadEnv, type Plugin } from "vite-plus";
import { deposer, reglagesDepuis } from "./serveur/depot.ts";
import { gererEquipe } from "./serveur/equipe.ts";
import { donnerThemes } from "./serveur/themes.ts";
import { type Images, stickersHtml, themesHtml } from "./src/rendu.ts";
import { DESSINS, themes } from "./src/themes.ts";

/** À la construction, Vite remplace `/src/dessins/…` par le fichier final. */
const imageALaConstruction: Images = (dessin) =>
  (DESSINS as readonly string[]).includes(dessin) ? `/src/dessins/${dessin}.webp` : dessin;

/**
 * Écrit les thèmes dans la page à la construction : au chargement, rien n'apparaît après coup. Ceux
 * modifiés depuis dans les coulisses arrivent ensuite par `/api/themes` (voir `src/catalogue.ts`).
 */
const themesDansLaPage: Plugin = {
  name: "themes-dans-la-page",
  transformIndexHtml: {
    order: "pre",
    handler: (html, { path }) =>
      path.startsWith("/coulisses")
        ? html
        : html
            .replace("<!-- stickers -->", stickersHtml(themes, imageALaConstruction))
            .replace("<!-- themes -->", themesHtml(themes, imageALaConstruction)),
  },
};

function empreinte(code: string): string {
  return `'sha256-${createHash("sha256").update(code).digest("base64")}'`;
}

/**
 * Politique de sécurité (CSP), écrite dans chaque page. Le navigateur n'exécute que les scripts du
 * site et ceux, écrits dans la page, dont l'empreinte est calculée ici. La page publique ne parle
 * qu'à notre API ; les coulisses, qu'à notre projet Supabase. Seulement à la construction : en
 * développement, le rechargement à chaud de Vite serait bloqué.
 */
const securite = (supabase: string): Plugin => ({
  name: "securite",
  apply: "build",
  transformIndexHtml: {
    order: "post",
    handler: (html, { path }) => {
      // Les coulisses parlent à Supabase, et à notre API pour ajouter ou retirer un membre.
      const destinations = path.startsWith("/coulisses") ? `'self' ${supabase}` : "'self'";
      const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(([, code]) => code);
      const attributs = [...html.matchAll(/\son[a-z]+="([^"]*)"/g)].map(([, code]) => code);
      const regles = [
        "default-src 'none'",
        [
          "script-src 'self'",
          ...scripts.map(empreinte),
          ...(attributs.length ? ["'unsafe-hashes'", ...attributs.map(empreinte)] : []),
        ].join(" "),
        // Les positions des stickers sont écrites dans la page (`style="…"`).
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data:",
        "font-src 'self'",
        `connect-src ${destinations}`,
        "form-action 'self'",
        "base-uri 'none'",
        "object-src 'none'",
      ];
      return html.replace(
        /<meta charset="UTF-8" \/>/,
        (charset) =>
          `${charset}\n    <meta http-equiv="Content-Security-Policy" content="${regles.join("; ")}" />`,
      );
    },
  },
});

/** En développement, `/api/anecdotes` tourne dans Vite (en ligne, c'est une fonction Vercel). */
const apiEnDeveloppement = (env: Record<string, string>): Plugin => ({
  name: "api-en-developppement",
  apply: "serve",
  configureServer(serveur) {
    for (const [chemin, traiter] of [
      ["/api/anecdotes", deposer],
      ["/api/equipe", gererEquipe],
      ["/api/themes", donnerThemes],
    ] as const) {
      serveur.middlewares.use(chemin, async (entree, sortie) => {
        const morceaux: Buffer[] = [];
        for await (const morceau of entree) morceaux.push(morceau as Buffer);
        const requete = new Request(
          `http://${entree.headers.host}${entree.originalUrl ?? chemin}`,
          {
            method: entree.method,
            headers: entree.headers as Record<string, string>,
            body: entree.method === "POST" ? Buffer.concat(morceaux) : undefined,
          },
        );
        const reponse = await traiter(requete, reglagesDepuis(env));
        sortie.writeHead(reponse.status, Object.fromEntries(reponse.headers));
        sortie.end(Buffer.from(await reponse.arrayBuffer()));
      });
    }
  },
});

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const supabase = env.VITE_SUPABASE_URL
    ? `${env.VITE_SUPABASE_URL} ${env.VITE_SUPABASE_URL.replace(/^http/, "ws")}`
    : "https://*.supabase.co";
  return {
    base: "/",
    server: {
      // En ligne, `vercel.json` sert les dessins téléversés depuis le stockage Supabase.
      proxy: env.VITE_SUPABASE_URL
        ? {
            "/dessins/": {
              target: env.VITE_SUPABASE_URL,
              changeOrigin: true,
              rewrite: (chemin: string) => `/storage/v1/object/public${chemin}`,
            },
          }
        : undefined,
    },
    build: {
      // Les images restent des fichiers (mis en cache) plutôt que d'alourdir le JavaScript.
      assetsInlineLimit: (fichier: string) => (fichier.endsWith(".webp") ? false : undefined),
      rollupOptions: {
        input: { index: resolve("index.html"), coulisses: resolve("coulisses/index.html") },
      },
    },
    plugins: [themesDansLaPage, tailwindcss(), securite(supabase), apiEnDeveloppement(env)],
    fmt: {},
    lint: {
      jsPlugins: [{ name: "vite-plus", specifier: "vite-plus/oxlint-plugin" }],
      rules: { "vite-plus/prefer-vite-plus-imports": "error" },
      options: { typeAware: true, typeCheck: true },
    },
  };
});
