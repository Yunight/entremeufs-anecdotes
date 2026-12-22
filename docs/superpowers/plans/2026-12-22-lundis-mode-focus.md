# Lundis : mode focus et page réorganisée — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** un mode focus plein écran pour lire un lundi pendant l'enregistrement, une page Lundis
qui met le prochain épisode en premier, un menu « … » par anecdote et l'ajout depuis la réserve
sans quitter la page.

**Architecture :** la logique pure (ordre, adresses, taille du texte, repères, place après un
changement, ordre de la réserve, phrase de la réserve) va dans `coulisses/lundis-logique.ts`,
testée seule. Le mode focus est un `<dialog>` modal (`coulisses/focus.ts`) et l'ajout depuis la
réserve un autre (`coulisses/ajout.ts`), branchés par `coulisses/lundis.ts`, qui garde le rendu de
la page. L'adresse `#lundis/AAAA-MM-JJ/N` porte l'état du mode focus.

**Tech Stack :** TypeScript sans framework, Vite+ (`vp`), Tailwind v4 + daisyUI 5, Supabase JS,
tests `vite-plus/test` et Playwright avec le faux Supabase (`e2e/faux-supabase.ts`).

**Spec :** `docs/superpowers/specs/2026-12-22-lundis-mode-focus-design.md`

## Global Constraints

- Branche `claude/laughing-planck-m5euln` (repartie de `main`) ; rien sur `main` sans l'accord de
  l'utilisatrice ou l'utilisateur.
- Aucun changement de base de données.
- CSP stricte : pas de script ni de gestionnaire en ligne dans le HTML.
- Interface en français, tutoiement, mêmes mots que le reste des coulisses.
- Aucun son, aucune animation dans le mode focus.
- Taille du texte du mode focus : 30 px au départ, de 20 à 48 px par pas de 2, clé
  `localStorage` `coulisses:taille-focus`.
- Toute promesse Wake Lock / Fullscreen est rattrapée : le fixture e2e échoue sur la moindre
  erreur JavaScript, Safari compris (GitHub).
- Avant chaque commit : `pnpm exec vp fmt`, puis `pnpm exec vp lint`, `pnpm exec tsc`,
  `pnpm exec tsc -p e2e/tsconfig.json --noEmit` sans erreur.
- Commits terminés par :
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` et
  `Claude-Session: https://claude.ai/code/session_011QH72YLrzLNRgiLMBnfecL`.

## Review Focus

1. **Texte très long, sans espace, au plus grand (48 px) sur `petit-telephone`** : rien ne déborde
   sur les côtés, le texte défile en hauteur. → Tâche 4, test « rien ne déborde dans le mode
   focus ».
2. **Raccourcis clavier** : Alt+← (retour du navigateur) ou une flèche pendant que la confirmation
   est ouverte ne changent pas d'anecdote. → Tâche 4, test « les flèches ignorent Alt et la
   confirmation ».
3. **Adresses tordues** (`#lundis/2026-12-29/1` pas un lundi, `#lundis/2026-12-28/9` sur 5
   anecdotes, lundi vide) : place bornée, ou retour sur `#lundis` sans erreur. → Tâche 1
   (`lireAdresseFocus`) et Tâche 4 (lundi vide).
4. **Quitter la page Lundis mode focus ouvert** (retour arrière jusqu'à `#anecdotes`) : le
   dialogue se ferme, rien ne reste par-dessus la page Anecdotes. → Tâche 4, test « revenir en
   arrière ferme le mode focus ».
5. **Double clic sur « Ajouter »** dans la réserve : l'anecdote est ajoutée une fois, au bon rang.
   → Tâche 5, test « un double clic n'ajoute qu'une fois ».

---

### Task 1 : la logique pure des lundis

**Files :**

- Create : `coulisses/lundis-logique.ts`, `coulisses/lundis-logique.test.ts`
- Modify : `coulisses/lundis.ts` (importe `dansLOrdre` au lieu de le définir)

**Interfaces :**

- Consumes : `Anecdote` (`coulisses/donnees.ts`), `dureeLisible`, `estLundi`, `lundisDeReserve`
  (`coulisses/calendrier.ts`).
- Produces :
  - `dansLOrdre(anecdotes: Anecdote[]): Anecdote[]` (déplacée telle quelle de `lundis.ts`)
  - `adresseFocus(lundi: string, place: number): string` → `"lundis/2026-12-28/2"`
  - `lireAdresseFocus(ancre: string): { lundi: string; place: number } | null`
  - `bornerPlace(place: number, total: number): number`
  - `TAILLE_FOCUS = { depart: 30, min: 20, max: 48, pas: 2 } as const`
  - `lireTaille(stockee: string | null): number`
  - `tailleSuivante(taille: number, sens: 1 | -1): number`
  - `texteRepere(place: number, total: number, motsRestants: number): string`
  - `placeApresChangement(avant: string[], courant: string, apres: string[]): number`
  - `ordreReserve(anecdotes: Anecdote[]): Anecdote[]`
  - `texteReserve(nombre: number, mots: number, cible: number): string`

- [ ] **Step 1 : écrire les tests qui échouent** (`coulisses/lundis-logique.test.ts`)

```ts
test("l'adresse du mode focus : lundi et place, lue avec prudence", () => {
  expect(adresseFocus("2026-12-28", 2)).toBe("lundis/2026-12-28/2");
  expect(lireAdresseFocus("lundis/2026-12-28/2")).toEqual({ lundi: "2026-12-28", place: 2 });
  expect(lireAdresseFocus("lundis/2026-12-28")).toEqual({ lundi: "2026-12-28", place: 1 });
  expect(lireAdresseFocus("lundis/2026-12-28/0")).toEqual({ lundi: "2026-12-28", place: 1 });
  expect(lireAdresseFocus("lundis/2026-12-28/abc")).toEqual({ lundi: "2026-12-28", place: 1 });
  expect(lireAdresseFocus("lundis/2026-12-29/1")).toBeNull(); // un mardi
  expect(lireAdresseFocus("lundis/2026-13-45/1")).toBeNull();
  expect(lireAdresseFocus("lundis")).toBeNull();
  expect(lireAdresseFocus("anecdotes")).toBeNull();
});

test("la place se borne au nombre d'anecdotes", () => {
  expect(bornerPlace(9, 5)).toBe(5);
  expect(bornerPlace(0, 5)).toBe(1);
  expect(bornerPlace(3, 5)).toBe(3);
});

test("la taille du texte : 30 au départ, de 20 à 48 par pas de 2", () => {
  expect(lireTaille(null)).toBe(30);
  expect(lireTaille("abc")).toBe(30);
  expect(lireTaille("100")).toBe(30);
  expect(lireTaille("31")).toBe(30); // pas un pas de 2
  expect(lireTaille("36")).toBe(36);
  expect(tailleSuivante(30, 1)).toBe(32);
  expect(tailleSuivante(48, 1)).toBe(48);
  expect(tailleSuivante(20, -1)).toBe(20);
});

test("le repère : la place et le temps qui reste", () => {
  expect(texteRepere(2, 5, 4_650)).toBe("2/5 · reste ~31 min");
  expect(texteRepere(5, 5, 100)).toBe("5/5 · reste < 1 min");
});

test("après un changement, l'anecdote à l'écran reste, sinon celle qui la suivait", () => {
  expect(placeApresChangement(["a", "b", "c"], "b", ["c", "b", "a"])).toBe(1);
  expect(placeApresChangement(["a", "b", "c"], "b", ["a", "c"])).toBe(1);
  expect(placeApresChangement(["a", "b", "c"], "c", ["a", "b"])).toBe(1); // la dernière
  expect(placeApresChangement(["a"], "a", [])).toBe(-1);
});

test("la réserve : favorites d'abord, puis les plus anciennes", () => {
  // ancre : trois anecdotes (fabrique locale au test), favori et cree_le variés
  expect(ordreReserve([recente, ancienneFavorite, ancienne]).map((a) => a.id)).toEqual([
    "ancienne-favorite",
    "ancienne",
    "recente",
  ]);
});

test("la réserve tient en une ligne", () => {
  expect(texteReserve(0, 0, 45)).toBe("Aucune retenue en attente d'un lundi.");
  expect(texteReserve(1, 900, 45)).toBe(
    "1 retenue pas encore prévue · 6 min · pas de quoi remplir un lundi",
  );
  expect(texteReserve(2, 2_850, 45)).toBe(
    "2 retenues pas encore prévues · 19 min · pas de quoi remplir un lundi",
  );
  expect(texteReserve(3, 12_000, 45)).toBe(
    "3 retenues pas encore prévues · 1 h 20 · de quoi remplir 2 lundis",
  );
  expect(texteReserve(1, 6_000, 45)).toBe(
    "1 retenue pas encore prévue · 40 min · de quoi remplir 1 lundi",
  );
});
```

- [ ] **Step 2 :** `pnpm exec vp test run coulisses/lundis-logique.test.ts` → échoue (module absent).
- [ ] **Step 3 : implémenter `coulisses/lundis-logique.ts`** (aucun import DOM ni Supabase). Le
      nombre de lundis de `texteReserve` vient de `lundisDeReserve(mots, cible)` ; la durée, de
      `dureeLisible`. `lireAdresseFocus` valide la date avec `estLundi` (qui doit refuser une date
      impossible : vérifier, sinon ajouter le contrôle). Déplacer `dansLOrdre` et l'importer dans
      `lundis.ts`.
- [ ] **Step 4 :** `pnpm test` → tout passe (les tests existants + ceux-ci).
- [ ] **Step 5 : commit** « Lundis : logique pure du mode focus et de la réserve ».

---

### Task 2 : la page met le prochain lundi en premier

**Files :**

- Modify : `coulisses/index.html` (section `#page-lundis`), `coulisses/lundis.ts`,
  `coulisses/coulisses.css`, `e2e/lundis.e2e.ts`, `docs/design.md` (section « Les lundis »)

**Interfaces :**

- Consumes : `texteReserve` (Task 1).
- Produces : le premier `.lundi` de `#lundis-a-venir` porte `data-prochain` ; `#lundi-semaine`
  (l'épisode en ligne) vient après `#plus-lundis`. Ids inchangés.

Ordre du DOM dans `#page-lundis` : `h1` · intro (une phrase : « Le podcast sort chaque lundi :
prévois ses anecdotes, dans l'ordre, des semaines à l'avance. ») · `.reserve` compacte
(`#reserve-texte` = `texteReserve(...)`, `#reserve-conseil` en ligne, `#voir-reserve`,
`#avance-texte` en petit, sans titre « La réserve ») · `#erreur-lundis` · `h2` « À venir » ·
`#lundis-a-venir` · `#plus-lundis` · `h2` « En ligne » · `#lundi-semaine` · `#passes`.

Le bloc `data-prochain` : bordure et ombre plus marquées, titre plus grand, une étiquette
« Prochain épisode » au-dessus du titre. Les lundis sortis (`[data-sorti]`) cachent dessin et
extrait de leurs anecdotes (CSS seulement).

- [ ] **Step 1 : tests qui échouent** dans `e2e/lundis.e2e.ts`
  - nouveau test « la page met le prochain lundi en premier, l'épisode en ligne après » :
    `#lundis-a-venir .lundi` premier = `PROCHAIN` avec `data-prochain` et le texte
    « Prochain épisode » ; `#reserve-texte` précède `#lundis-a-venir`, qui précède
    `#lundi-semaine` (comparer `compareDocumentPosition` via `evaluate`) ; aucun `h2`
    « La réserve ».
  - adapter « la réserve mène aux retenues… » : `#reserve-texte` vaut
    « 1 retenue pas encore prévue · 45 min · de quoi remplir 1 lundi ».
  - adapter le test du lundi de la sortie : le titre de section est « En ligne ».
- [ ] **Step 2 :** `pnpm exec playwright test e2e/lundis.e2e.ts --project ordinateur --trace off`
      → les nouveaux tests échouent.
- [ ] **Step 3 : implémenter** (HTML, rendu, CSS). Mettre à jour la puce correspondante de
      `docs/design.md`.
- [ ] **Step 4 :** même commande → tout passe ; puis
      `pnpm exec playwright test e2e/lundis.e2e.ts e2e/accessibilite.e2e.ts --trace off` (4 tailles).
- [ ] **Step 5 : commit** « Lundis : le prochain épisode en premier, réserve en une ligne ».

---

### Task 3 : un menu « … » par anecdote

**Files :**

- Modify : `coulisses/lundis.ts` (`blocAnecdote`, `puisRedessiner`), `coulisses/coulisses.css`,
  `e2e/lundis.e2e.ts`, `e2e/accessibilite.e2e.ts`

**Interfaces :**

- Produces : sur chaque anecdote d'un lundi à venir,
  `<details class="dropdown dropdown-end prevue-menu" data-cle="{id}:menu">` avec
  `<summary class="btn btn-sm btn-ghost btn-square">` contenant `…` (`aria-hidden`) et
  `<span class="sr-only">Plus d'actions</span>`, puis `<ul class="menu dropdown-content">` :
  boutons « Monter d'une place » (absent pour la première), « Descendre d'une place » (absent pour
  la dernière), un bouton « Déplacer vers {nomCourt(lundi)} » par autre lundi à venir (désactivé et
  suffixé « · pas d'anecdotes » s'il est en pause), « Retirer du lundi ».

Comportement : après une action, la page se redessine et le focus va sur le `summary` du menu de
la même anecdote (fermé). Un clic ailleurs ou Échap ferme le menu ouvert (Échap rend le focus au
`summary`), comme `#menu-compte` dans `main.ts`. Les lundis sortis gardent seulement « Remettre en
réserve ».

- [ ] **Step 1 : tests qui échouent** — réécrire « sur un lundi : changer l'ordre, déplacer… » :
      ouvrir le menu (`prevue(...).locator(".prevue-menu summary").click()`), cliquer « Descendre d'une
      place », vérifier l'ordre et les rangs comme aujourd'hui, puis
      `expect(prevue(page, PROCHAIN, "Première").locator(".prevue-menu summary")).toBeFocused()` ;
      la première anecdote n'a pas « Monter d'une place » ; « Déplacer vers {nomCourt(SUIVANT)} » ;
      « Retirer du lundi ». Nouveau test « le menu se ferme d'un clic ailleurs ou avec Échap ».
      Dans `accessibilite.e2e.ts` (test des lundis), ouvrir un menu avant `verifier`.
- [ ] **Step 2 :** lancer `e2e/lundis.e2e.ts` (ordinateur) → échec.
- [ ] **Step 3 : implémenter.** Supprimer les boutons ↑ ↓, le `select` et « Retirer » visibles.
- [ ] **Step 4 :** `pnpm exec playwright test e2e/lundis.e2e.ts e2e/accessibilite.e2e.ts --trace off`
      → tout passe (4 tailles, axe jour et nuit, rien ne déborde menu ouvert).
- [ ] **Step 5 : commit** « Lundis : les actions de chaque anecdote dans un menu « … » ».

---

### Task 4 : le mode focus

**Files :**

- Create : `coulisses/focus.ts`, `e2e/focus.e2e.ts`
- Modify : `coulisses/index.html` (dialogue `#focus`, au niveau de `#confirmer`),
  `coulisses/lundis.ts`, `coulisses/main.ts`, `coulisses/coulisses.css`,
  `e2e/lundis.e2e.ts`, `e2e/accessibilite.e2e.ts`, `docs/design.md`

**Interfaces :**

- Consumes : Task 1 (`adresseFocus`, `lireAdresseFocus`, `bornerPlace`, `lireTaille`,
  `tailleSuivante`, `texteRepere`, `placeApresChangement`, `dansLOrdre`), `demanderConfirmation`
  de `main.ts`.
- Produces :
  - `brancherFocus(outils: { trouver; charger(lundi: string): Promise<Anecdote[] | undefined>;
    remettreEnReserve(a: Anecdote): Promise<boolean>; demanderConfirmation(titre: string,
    texte: string, bouton: string): Promise<boolean>; quandFerme(lundi: string): void })`
    → `{ ouvrir(lundi: string, place: number): Promise<void>; fermer(): void;
    estOuvert(): boolean }`
  - `brancherLundis` renvoie en plus `fermerFocus(): void` ; ses `Outils` reçoivent
    `demanderConfirmation`.

Markup (`#focus`, `<dialog class="focus" aria-labelledby="focus-titre">`) : barre
(`#focus-titre` « Lundi 28 décembre », `ol#focus-points` de boutons « Aller à l'anecdote N »
avec `aria-current="true"` sur l'actuelle, `#focus-position` `aria-live="polite"` =
`texteRepere`, boutons `#focus-moins` « Texte plus petit » (A−), `#focus-plus` « Texte plus
grand » (A+), `#focus-plein-ecran` « Plein écran » (⛶, `hidden` si
`!document.fullscreenEnabled`), `#focus-fermer` « Fermer le mode focus » (✕)) ;
`article#focus-anecdote` (`tabindex="-1"`, seul à défiler) : dessin, `h2` thème, durée, note
(`.focus-note`, cachée sans note), `.focus-texte` ; bouton `#focus-reserve` texte
« Pas lue → réserve », `aria-label` « Pas lue : remettre en réserve » ; `nav` avec
`#focus-precedente` « ← Précédente » et `#focus-suivante` « Suivante → » (désactivés aux bouts).
Taille : variable CSS `--taille-focus` sur le dialogue.

Règles :

- **Ouvrir** : le titre du thème de chaque anecdote devient un lien `href="#lundis/…/N"`, et
  chaque lundi qui a des anecdotes a un lien « Ouvrir en grand » (`btn-primary` sur le prochain,
  `btn-neutral` ailleurs) ; au clic, `preventDefault`, `history.pushState({ focus: true }, "",
  "#" + adresse)` puis `focus.ouvrir(...)`. Le dépliage `<details class="prevue-detail">` de la
  liste disparaît (le début du texte reste, la note aussi).
- **Adresse** : `pageDemandee()` (`main.ts`) renvoie `"lundis"` pour `lundis` et `lundis/…`. À la
  fin de `afficher()` (`lundis.ts`) : `lireAdresseFocus(location.hash.slice(1))` → `ouvrir` ;
  sinon, si ouvert, `fermer()`. `afficherPage()` appelle `lundis.fermerFocus()` quand la page
  n'est pas `lundis`.
- **`ouvrir(lundi, place)`** charge le lundi (`charger`, ordre `dansLOrdre`). Vide → ferme et
  remet `#lundis` (`replaceState`). Déjà ouvert sur ce lundi → garde l'anecdote affichée
  (`placeApresChangement`), sinon `bornerPlace(place, total)`. Réécrit l'adresse
  (`replaceState`, l'état gardé).
- **Changer d'anecdote** (flèches, boutons, points) : `replaceState`, `scrollTop = 0`, focus sur
  l'`article` (`preventScroll`) pour qu'Espace et ↓ fassent défiler le texte.
- **Clavier** (écouteur sur le dialogue) : ← / → si aucune touche Alt, Ctrl, Meta ni Maj ;
  `+` ou `=` agrandit, `-` rapetisse (taille gardée dans `localStorage`, `try/catch`). Échap :
  fermeture native (`cancel`).
- **Fermer** (✕, Échap) : `history.state?.focus ? history.back() : history.replaceState(null,
  "", "#lundis")`, quitte le plein écran s'il est actif, libère le Wake Lock, puis
  `quandFerme(lundi)` fait défiler la page jusqu'au lundi.
- **Wake Lock** : `navigator.wakeLock?.request("screen")` à l'ouverture et au retour sur l'onglet
  (`visibilitychange`), relâché à la fermeture ; erreurs rattrapées.
- **« Pas lue → réserve »** : `demanderConfirmation("Remettre en réserve ?", "« {thème} » quitte
  ce lundi et retourne dans la réserve, toujours retenue.", "Remettre en réserve")` ; si oui,
  `remettreEnReserve(a)` = `changer(a, a.statut === "lue" ? { statut: "retenue", lundi: null } :
  { lundi: null })` puis `afficher()` (qui resynchronise le mode focus).
- **Temps réel** : déjà couvert, `rafraichirBientot` → `afficher()` → `ouvrir` sur le même lundi.

- [ ] **Step 1 : tests qui échouent** (`e2e/focus.e2e.ts`, mêmes outils que `lundis.e2e.ts`) :
  - « ouvrir un lundi en grand, lire au clavier, revenir » : « Ouvrir en grand » → dialogue
    visible, `#focus-titre`, `#focus-position` « 1/3 · reste ~… », → affiche la 2e, adresse
    `#lundis/{PROCHAIN}/2`, ← revient, Échap ferme, adresse `#lundis`.
  - « recharger garde la place » : ouvrir sur la 2e, `page.reload()`, la 2e est affichée.
  - « un clic sur une anecdote de la liste l'ouvre en grand » (lien du thème).
  - « la taille du texte se règle et reste » : A+ deux fois → `--taille-focus` = `34px`, fermer,
    rouvrir → 34 ; A− jusqu'au bout → 20.
  - « Pas lue → réserve, après confirmation » : « Garder » ne change rien ; « Remettre en
    réserve » → la ligne a `lundi: null`, `statut: "retenue"`, le repère passe à « 2/2 » ou à
    la suivante ; retirer la dernière ferme le mode focus.
  - « le temps réel ne fait pas sauter l'anecdote à l'écran » : `supabase.direct.modifier` change
    le rang de la première ; l'anecdote affichée reste ; retirer à distance celle affichée → la
    suivante.
  - Review Focus 2 : « les flèches ignorent Alt et la confirmation ».
  - Review Focus 3 : « un lundi vide ou une adresse tordue ramène sur la page » (`goto` d'un
    lundi sans anecdote, puis d'un mardi : dialogue fermé, page Lundis visible).
  - Review Focus 4 : « revenir en arrière ferme le mode focus » (ouvrir, `goBack` jusqu'à
    Anecdotes : `#focus` fermé, `#tableau` visible).
  - Review Focus 1 : « rien ne déborde dans le mode focus » : texte de 30 000 signes sans espace,
    A+ jusqu'à 48, `attendreRienQuiDeborde` (tourne sur les 4 tailles).
  - Dans `accessibilite.e2e.ts` : le mode focus ouvert, avec une note, de jour et de nuit.
  - Adapter `lundis.e2e.ts` et `accessibilite.e2e.ts` qui cliquaient `.prevue-detail summary`.
- [ ] **Step 2 :** `pnpm exec playwright test e2e/focus.e2e.ts --project ordinateur --trace off`
      → échec.
- [ ] **Step 3 : implémenter** `focus.ts`, le markup, le branchement, le CSS (texte
      `font-size: var(--taille-focus)`, `max-width: 60ch`, `line-height: 1.5`,
      `white-space: pre-line`, `overflow-wrap: anywhere` ; le dialogue occupe tout l'écran, fond du
      thème). Puce « Mode focus » dans `docs/design.md`.
- [ ] **Step 4 :** `pnpm exec playwright test e2e/focus.e2e.ts e2e/lundis.e2e.ts
  e2e/accessibilite.e2e.ts --trace off` → tout passe.
- [ ] **Step 5 : commit** « Lundis : le mode focus pour lire un épisode en grand ».

---

### Task 5 : ajouter depuis la réserve, et vérification finale

**Files :**

- Create : `coulisses/ajout.ts`
- Modify : `coulisses/index.html` (dialogue `#ajout-reserve`), `coulisses/lundis.ts`,
  `coulisses/coulisses.css`, `e2e/lundis.e2e.ts`, `e2e/accessibilite.e2e.ts`, `docs/design.md`,
  `README.md` si la liste des fichiers en parle

**Interfaces :**

- Consumes : `ordreReserve`, `dansLOrdre` (Task 1), `chargerCalendrier`, `remplissageDe`,
  `reglageDe` (`lundis.ts`), `changer` (interne à `brancherLundis`).
- Produces : `brancherAjout(outils: { trouver; signaler; changer(a: Anecdote, changement:
  Partial<Anecdote>): Promise<boolean>; montrerNouvelles(): void; quandFerme(): void })` →
  `{ ouvrir(lundi: string): Promise<void> }`.

Markup (`<dialog id="ajout-reserve" class="modal" aria-labelledby="ajout-titre">`, `.modal-box`) :
`#ajout-titre` « Ajouter au {nomDuJour(lundi)} », jauge (`progress`) et `#ajout-total`
« 32 min sur 45 min », `#ajout-erreur` (`role="alert"`), `ol#ajout-liste` : par anecdote, thème,
durée, début du texte (3 lignes), `<details>` « Lire en entier », bouton « Ajouter »
(`aria-label` « Ajouter « {thème} » à ce lundi ») ; `#ajout-vide` « Aucune anecdote retenue en
attente. » + bouton « Trier les nouvelles » (`montrerNouvelles` : page Anecdotes filtrée sur
`statut: "nouvelle"`) ; bouton « Fermer ».

Règles : la liste vient de `anecdotes` `statut = retenue`, `lundi is null`, `limit(500)`, triée par
`ordreReserve`. « Ajouter » se désactive pendant la requête, appelle `changer(a, { lundi, rang:
remplissageDe(lundi).nombre + 1 })`, retire la ligne, relit `chargerCalendrier()` et met la jauge
à jour. À la fermeture, `quandFerme` → `afficher()`. Le bouton « Ajouter depuis la réserve »
remplace « Piocher dans la réserve » et figure sur chaque lundi à venir qui n'est pas en pause.

- [ ] **Step 1 : tests qui échouent** (`e2e/lundis.e2e.ts`) :
  - « ajouter depuis la réserve sans quitter le lundi » : deux retenues libres (une favorite plus
    récente, une ancienne) → la favorite en premier ; « Ajouter » les deux → `#ajout-total`
    suit, les lignes sortent, `#ajout-vide` visible ; fermer → le lundi montre les deux, rangs 1
    et 2, la page n'a pas changé d'onglet.
  - Review Focus 5 : « un double clic n'ajoute qu'une fois » (`dblclick` → une seule ligne
    prévue, rang 1).
  - « réserve vide : trier les nouvelles » → page Anecdotes, filtre statut « nouvelle ».
  - Dans `accessibilite.e2e.ts` : la fenêtre ouverte avec deux anecdotes, jour et nuit.
- [ ] **Step 2 :** lancer ces tests (ordinateur) → échec.
- [ ] **Step 3 : implémenter.** Puce « Ajouter depuis la réserve » dans `docs/design.md`.
- [ ] **Step 4 : vérification complète** : `pnpm exec vp fmt --check`, `pnpm exec vp lint`,
      `pnpm exec tsc`, `pnpm exec tsc -p e2e/tsconfig.json --noEmit`, `pnpm test`, `pnpm test:db`,
      `pnpm build`, `pnpm exec playwright test --trace off` → tout passe (Safari tourne sur GitHub).
- [ ] **Step 5 : commit** « Lundis : ajouter depuis la réserve sans quitter le lundi », puis
      `git -c push.negotiate=true push origin claude/laughing-planck-m5euln` et vérifier que les
      vérifications GitHub passent et que l'aperçu Vercel est prêt. Captures pour l'utilisatrice ou
      l'utilisateur (page, mode focus jour et nuit, fenêtre de la réserve). Ne pas fusionner.
