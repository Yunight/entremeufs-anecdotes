/**
 * Lecture d'un fichier Excel (.xlsx), sans bibliothèque lourde : un .xlsx est un zip de fichiers
 * XML. On n'en tire que ce dont l'import a besoin : les feuilles, le texte des cases, les dates, et
 * la couleur de fond (une case noire ou grise = anecdote déjà lue à l'antenne).
 */
import { strFromU8, unzipSync } from "fflate";

export type Case = { texte: string; date?: Date; lue: boolean };
export type Ligne = { numero: number; cases: Map<number, Case> };
export type Feuille = { nom: string; lignes: Ligne[] };

/** Les entités XML de base, et les caractères écrits en code (`&#10;`, `&#x2019;`). */
function decoder(texte: string): string {
  return texte.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, code: string) => {
    if (code[0] === "#") {
      const nombre =
        code[1] === "x" || code[1] === "X" ? parseInt(code.slice(2), 16) : +code.slice(1);
      return String.fromCodePoint(nombre);
    }
    return { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" }[code.toLowerCase()] ?? "";
  });
}

/** Les balises peuvent porter un préfixe (`x:c`) selon le logiciel qui a écrit le fichier. */
const balise = (nom: string, drapeaux = "g") =>
  new RegExp(`<(?:\\w+:)?${nom}\\b([^>]*?)(?:/>|>([\\s\\S]*?)</(?:\\w+:)?${nom}>)`, drapeaux);

function attribut(attributs: string, nom: string): string | undefined {
  const valeur = new RegExp(`\\b${nom}="([^"]*)"`).exec(attributs)?.[1];
  return valeur === undefined ? undefined : decoder(valeur);
}

/** Tout le texte d'un bloc : les morceaux `<t>` (un texte mis en forme en a plusieurs). */
function texteDe(xml: string): string {
  // Les annotations phonétiques (`<rPh>`, japonais) ne font pas partie du texte.
  const sansPhonetique = xml.replace(balise("rPh"), "");
  return [...sansPhonetique.matchAll(balise("t"))].map(([, , t]) => decoder(t ?? "")).join("");
}

/** « AB12 » → 27 (colonne A = 0). */
export function colonneDe(reference: string): number {
  let colonne = 0;
  for (const lettre of /^[A-Z]+/i.exec(reference)?.[0].toUpperCase() ?? "") {
    colonne = colonne * 26 + lettre.charCodeAt(0) - 64;
  }
  return colonne - 1;
}

/** Noir ou gris : pas de couleur franche, et plus foncé qu'un fond blanc cassé. */
function grisOuNoir(argb: string): boolean {
  const rgb = argb.slice(-6);
  const [r, v, b] = [0, 2, 4].map((i) => parseInt(rgb.slice(i, i + 2), 16) / 255);
  const ecart = Math.max(r, v, b) - Math.min(r, v, b);
  return ecart < 0.08 && Math.max(r, v, b) < 0.9;
}

/** Couleurs de la palette d'Excel (`indexed`) qui sont noires ou grises. */
const INDEXES_GRIS = new Set([8, 22, 23, 55, 63]);

/** Pour chaque style de case (`s="…"`), si son fond est noir ou gris. */
function stylesLus(xml: string | undefined): boolean[] {
  if (!xml) return [];
  const fonds = [
    ...(/<(?:\w+:)?fills\b[\s\S]*?<\/(?:\w+:)?fills>/.exec(xml)?.[0] ?? "").matchAll(
      balise("fill"),
    ),
  ].map(([, , contenu = ""]) => {
    const motif = balise("patternFill", "").exec(contenu);
    if (!motif || attribut(motif[1] ?? "", "patternType") !== "solid") return false;
    const couleur = /<(?:\w+:)?fgColor\b([^>]*)/.exec(motif[2] ?? "")?.[1] ?? "";
    const rgb = attribut(couleur, "rgb");
    if (rgb) return grisOuNoir(rgb);
    // Thème 1 : la couleur du texte (noir) ; on ignore les nuances, rares pour un fond.
    if (attribut(couleur, "theme") === "1") return true;
    const indexe = attribut(couleur, "indexed");
    return indexe !== undefined && INDEXES_GRIS.has(Number(indexe));
  });
  const formats = /<(?:\w+:)?cellXfs\b[\s\S]*?<\/(?:\w+:)?cellXfs>/.exec(xml)?.[0] ?? "";
  return [...formats.matchAll(balise("xf"))].map(([, attributs = ""]) => {
    return fonds[Number(attribut(attributs, "fillId") ?? 0)] ?? false;
  });
}

/** Styles de case qui affichent une date (formats intégrés 14 à 22, ou un format avec d/m/y). */
function stylesDates(xml: string | undefined): boolean[] {
  if (!xml) return [];
  const personnalises = new Map<number, string>();
  for (const [, attributs = ""] of xml.matchAll(balise("numFmt"))) {
    personnalises.set(
      Number(attribut(attributs, "numFmtId")),
      attribut(attributs, "formatCode") ?? "",
    );
  }
  const formats = /<(?:\w+:)?cellXfs\b[\s\S]*?<\/(?:\w+:)?cellXfs>/.exec(xml)?.[0] ?? "";
  return [...formats.matchAll(balise("xf"))].map(([, attributs = ""]) => {
    const id = Number(attribut(attributs, "numFmtId") ?? 0);
    if (id >= 14 && id <= 22) return true;
    // Sans les parties entre guillemets ou crochets (texte, couleurs) : reste-t-il un jour, un an ?
    const code = (personnalises.get(id) ?? "").replace(/"[^"]*"|\[[^\]]*\]/g, "");
    return /[dy]/i.test(code);
  });
}

/**
 * Un nombre de jours Excel (1 = 1er janvier 1900), lu comme une heure de Paris : c'est l'heure
 * qu'affichait le tableur (Google Forms horodate à l'heure de Paris).
 */
export function dateExcel(jours: number): Date {
  const murale = Math.round((jours - 25569) * 86_400_000);
  // Décalage de Paris à cette date (été ou hiver), puis l'instant réel.
  const decalage = (instant: number) => {
    const morceaux = new Intl.DateTimeFormat("en-US", {
      timeZone: "Europe/Paris",
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    }).formatToParts(instant);
    const p = (type: string) => Number(morceaux.find((m) => m.type === type)?.value);
    return (
      Date.UTC(p("year"), p("month") - 1, p("day"), p("hour"), p("minute"), p("second")) - instant
    );
  };
  const premier = murale - decalage(murale);
  return new Date(murale - decalage(premier));
}

/** « 15/12/2026 10:04:00 » (tableur exporté en texte) → la date, à l'heure de Paris. */
function dateEcrite(texte: string): Date | undefined {
  const morceaux = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(
    texte.trim(),
  );
  if (!morceaux) return undefined;
  const [, j, m, a, h = "0", min = "0", s = "0"] = morceaux;
  const jours = Date.UTC(+a!, +m! - 1, +j!, +h, +min, +s) / 86_400_000 + 25569;
  return dateExcel(jours);
}

export class FichierIllisible extends Error {
  override name = "FichierIllisible";
}

/** Lit toutes les feuilles du classeur, dans l'ordre des onglets. */
export function lireClasseur(octets: Uint8Array): Feuille[] {
  let fichiers: Record<string, Uint8Array>;
  try {
    fichiers = unzipSync(octets, {
      filter: ({ name }) =>
        name.startsWith("xl/") && (name.endsWith(".xml") || name.endsWith(".rels")),
    });
  } catch {
    throw new FichierIllisible("Ce fichier n'est pas un classeur Excel (.xlsx).");
  }
  const lire = (nom: string) => (fichiers[nom] ? strFromU8(fichiers[nom]) : undefined);
  const classeur = lire("xl/workbook.xml");
  if (!classeur) throw new FichierIllisible("Ce fichier n'est pas un classeur Excel (.xlsx).");

  const textes = [...(lire("xl/sharedStrings.xml") ?? "").matchAll(balise("si"))].map(
    ([, , contenu = ""]) => texteDe(contenu),
  );
  const styles = lire("xl/styles.xml");
  const lues = stylesLus(styles);
  const dates = stylesDates(styles);

  const liens = new Map<string, string>();
  for (const [, attributs = ""] of (lire("xl/_rels/workbook.xml.rels") ?? "").matchAll(
    balise("Relationship"),
  )) {
    const cible = attribut(attributs, "Target") ?? "";
    liens.set(
      attribut(attributs, "Id") ?? "",
      cible.startsWith("/") ? cible.slice(1) : `xl/${cible.replace(/^\.\//, "")}`,
    );
  }

  const feuilles: Feuille[] = [];
  for (const [, attributs = ""] of classeur.matchAll(balise("sheet"))) {
    const chemin = liens.get(attribut(attributs, "r:id") ?? "");
    const xml = chemin && lire(chemin);
    if (!xml) continue;
    const lignes: Ligne[] = [];
    for (const [, attributsLigne = "", contenuLigne = ""] of xml.matchAll(balise("row"))) {
      const numero = Number(attribut(attributsLigne, "r")) || lignes.length + 1;
      const cases = new Map<number, Case>();
      let suivante = 0;
      for (const [, attributsCase = "", contenu = ""] of contenuLigne.matchAll(balise("c"))) {
        const reference = attribut(attributsCase, "r");
        const colonne = reference ? colonneDe(reference) : suivante;
        suivante = colonne + 1;
        const type = attribut(attributsCase, "t") ?? "n";
        const style = Number(attribut(attributsCase, "s") ?? 0);
        const brut = decoder(balise("v", "").exec(contenu)?.[2] ?? "");
        let texte: string;
        let date: Date | undefined;
        if (type === "s") texte = textes[Number(brut)] ?? "";
        else if (type === "inlineStr") texte = texteDe(balise("is", "").exec(contenu)?.[2] ?? "");
        else texte = brut;
        if (type === "n" && dates[style] && brut !== "" && Number.isFinite(+brut)) {
          date = dateExcel(+brut);
        } else if (type === "d") {
          const d = new Date(brut);
          if (!Number.isNaN(+d)) date = d;
        } else if (type === "s" || type === "str" || type === "inlineStr") {
          date = dateEcrite(texte);
        }
        if (!texte.trim() && !date) continue;
        cases.set(colonne, { texte, ...(date ? { date } : {}), lue: lues[style] ?? false });
      }
      if (cases.size) lignes.push({ numero, cases });
    }
    feuilles.push({ nom: attribut(attributs, "name") ?? `Feuille ${feuilles.length + 1}`, lignes });
  }
  if (!feuilles.length) throw new FichierIllisible("Aucune feuille lisible dans ce classeur.");
  return feuilles;
}
