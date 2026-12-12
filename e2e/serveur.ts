/**
 * Sert `dist` comme Vercel : la page publique à la racine, les coulisses sous /coulisses/, une vraie
 * 404 pour un fichier absent. L'API n'existe pas ici : les tests l'imitent (voir `outils.ts`).
 */
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";

const DOSSIER = join(import.meta.dirname, "..", "dist");
const PREFIXE = "/";
const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".png": "image/png",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".svg": "image/svg+xml",
};

createServer(async (requete, reponse) => {
  const chemin = decodeURIComponent(new URL(requete.url ?? "/", "http://x").pathname);
  if (!chemin.startsWith(PREFIXE)) {
    reponse.writeHead(404).end();
    return;
  }
  let fichier = normalize(join(DOSSIER, chemin.slice(PREFIXE.length)));
  if (!fichier.startsWith(DOSSIER)) {
    reponse.writeHead(403).end();
    return;
  }
  if (chemin.endsWith("/")) fichier = join(fichier, "index.html");
  try {
    const contenu = await readFile(fichier);
    reponse.writeHead(200, {
      "content-type": TYPES[extname(fichier)] ?? "application/octet-stream",
    });
    reponse.end(contenu);
  } catch {
    reponse.writeHead(404).end();
  }
}).listen(Number(process.env.PORT ?? 4173));
