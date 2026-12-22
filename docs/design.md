# Page « Raconte ton anecdote », Entre Meufs Podcast

10 décembre 2026. Validé sur maquette, puis complété avec le logo et les dessins de l'Instagram.
12 décembre 2026 : les anecdotes arrivent dans notre propre base (Supabase), lues dans les
coulisses. Mise en route : `README.md`.

## But

Remplacer le Google Form comme porte d'entrée des anecdotes. Les auditrices arrivent surtout au
téléphone, depuis le lien de la bio Instagram.

## Approches envisagées

1. **Le Google Form existant** (première version, dépôt `entremeufs`). Simple, sans serveur, mais
   pas d'accusé de réception, et trier les réponses se fait dans un tableur.
2. **Base de données à nous (retenu ici).** Supabase garde les anecdotes, une petite fonction Vercel
   les reçoit, et l'équipe les trie dans les coulisses (`/coulisses/`). La page sait si l'envoi est
   vraiment arrivé.
3. **Google Form intégré en iframe.** Rapide, mais impossible à mettre aux couleurs du podcast.

## Architecture

```
téléphone ──POST /api/anecdotes──▶ fonction Vercel ──clé secrète──▶ Supabase (deposer_anecdotes)
coulisses ──lien magique──▶ Supabase Auth ──règles RLS──▶ lecture, tri, notes, export
Vercel Cron (chaque jour) ──▶ /api/reveil ──▶ une requête à la base : le projet ne se met pas en pause
```

- Le public ne parle jamais à la base : seule la fonction Vercel (`serveur/depot.ts`) connaît la clé
  secrète. Elle vérifie l'envoi (1 à 30 000 signes ; la base refuse un thème inconnu ou masqué),
  refuse les autres sites, et limite à 5 envois par adresse en 10 minutes.
- Les thèmes à jour arrivent par `/api/themes` (`serveur/themes.ts`, gardé 15 s en cache par
  Vercel) ; les dessins téléversés, par `/dessins/…`, que `vercel.json` prend au stockage Supabase.
  Le public ne contacte toujours que notre site.
- Cette limite garde une empreinte de l'adresse IP (HMAC avec un sel, changée chaque jour), jamais
  l'adresse, dans une table sans lien avec les anecdotes, effacée au bout d'un jour.
- La base elle-même refuse tout le reste (`supabase/migrations`) : seule l'équipe lit, personne ne
  peut réécrire le texte ou la date d'une anecdote. Ajouter ou retirer un membre passe par
  `/api/equipe`, qui vérifie que la demande vient d'une admin avant d'utiliser la clé secrète.

## Ce que fait la page

- Panneau rose avec le logo, puis les 10 thèmes en gros titres dépliables, un dessin par thème.
- On peut répondre à plusieurs thèmes, tout part en un seul envoi.
- Rien n'est obligatoire, mais il faut au moins une anecdote pour envoyer.
- États prévus : champ vide (l'erreur s'affiche sous le champ), envoi en cours, panne réseau ou
  refus du serveur, avec son message (le texte est conservé), merci.
- 30 000 signes au plus par anecdote : le champ s'arrête là. Les vraies réponses du Google Form
  vont jusqu'à 16 000 (médiane 1 700), d'où la marge.
- Le texte en cours est gardé sur l'appareil (`localStorage`), car l'alerte « tu quittes la page » ne
  marche pas sur iPhone. Pour rester discret sur un téléphone partagé, il est effacé à l'envoi ou
  avec « Tout effacer », et n'est jamais réaffiché après 24 h.
- Chaque envoi porte un identifiant anonyme de l'appareil (`src/auteur.ts`) : tiré au hasard la
  première fois, gardé dans le navigateur (`localStorage`, clé `entremeufs-auteur`). Il ne contient
  ni nom, ni adresse, ni lien avec l'adresse IP ; il dit seulement « ces anecdotes viennent du même
  appareil ». Vider les données du site, changer de navigateur ou la navigation privée en tirent un
  autre. Absent ou abîmé, l'envoi part quand même, sans identifiant.
- Au doigt, ouvrir un thème (ou toucher son sticker) le fait monter en haut de l'écran et ouvre
  le clavier dans son champ : titre, dessin et champ restent visibles au-dessus du clavier (le
  dessin rapetisse sur les écrans peu hauts). À la souris, le titre touché reste en place, même si
  un autre thème se referme au-dessus.
- Pendant qu'on écrit : le champ grandit avec le texte, les dessins s'arrêtent de bouger et, au
  doigt, le bouton d'envoi ne suit plus l'écran (avec le clavier ouvert, il cachait le texte).
- Un piège à robots (champ invisible `website`) bloque l'envoi s'il est rempli. Il est vidé aussitôt,
  pour qu'une vraie personne piégée par une extension puisse réessayer. Un robot qui posterait
  directement à l'API tombe sur ses vérifications et sa limite d'envois.
- Les stickers du haut ouvrent leur thème, à la souris ou au doigt. Au clavier, on passe par la liste.

## Annonce de la BD

- Pour l'instant, elle ne s'ouvre qu'avec `?bd` dans l'adresse
  (`/?bd`), pour la montrer sans l'imposer. Pour l'ouvrir à toutes
  les visiteuses : `POUR_TOUS = true` dans `src/bd.ts`. Elle s'arrête alors après le jour de sortie
  (4 février 2027) ; avec `?bd`, elle continue.
- Une fois par jour au plus sur un même appareil (jour du calendrier) : le jour où elle s'est
  affichée est gardé dans le navigateur (`localStorage`, clé `entremeufs-bd`), quelle que soit la
  façon de la fermer. Pour la revoir le jour même : une fenêtre de navigation privée.
- « Je réserve » ouvre le lien dans un nouvel onglet, et la modale ne revient plus sur cet appareil.
- Elle s'ouvre 1,5 s après l'arrivée (le temps que le logo se pose), jamais par-dessus quelqu'un
  qui a déjà commencé à écrire.
- Style « case de BD » : rose bordé de noir avec une ombre pleine, trois dessins qui dépassent, la
  date en tampon noir.

## Les coulisses

Tableau de bord de l'équipe, à `/coulisses/`, non indexé par les moteurs de recherche.

- Connexion par un lien magique reçu par e-mail : pas de mot de passe. Seules les adresses
  inscrites par l'équipe reçoivent un lien, et la page répond pareil pour une adresse inconnue.
- En direct, à plusieurs sur la page (Supabase Realtime, sous les mêmes règles RLS) : une
  anecdote qui arrive apparaît en tête avec un encart « Nouveau » quelques secondes, si elle passe
  les filtres en cours ; un changement fait par une autre personne met la carte à jour avec
  « Modifiée » ; une suppression la retire. Ses propres changements n'ont pas d'encart.
  Onglet en arrière-plan : une pastille avec le nombre de nouvelles anecdotes sur l'icône de
  l'onglet et « (3) » devant le titre ; au retour, tout s'efface et les encarts « Nouveau »
  apparaissent à ce moment-là.
- En haut, les chiffres (toutes, nouvelles, retenues, lues à l'antenne) : un clic filtre.
- Filtres : thèmes (plusieurs à la fois, avec leur nombre), recherche en français sans tenir compte
  des accents ni du pluriel (« ete » trouve « été »), statut, favorites, période, ordre. Ils sont
  gardés dans l'adresse : un lien partagé ou une page rechargée montre la même sélection.
- Chaque anecdote : son thème et son dessin, sa date, son statut (nouvelle, retenue, lue à
  l'antenne, écartée), une étoile, une note pour l'équipe, qui l'a modifiée en dernier, « Même
  envoi » (les autres anecdotes envoyées avec), « Personne K7Q2M » et « Même personne » (toutes
  celles du même appareil, sur plusieurs envois), copier, supprimer (après confirmation). Le code
  à 5 signes est tiré de l'identifiant anonyme, sans 0/O ni 1/I/L, pour se le dire sans erreur.
- Export de la sélection en CSV (s'ouvre tel quel dans Excel ou Numbers : point-virgule, accents)
  ou en JSON. Une cellule qui commence par `=`, `+`, `-` ou `@` est désamorcée, pour qu'une
  anecdote piégée ne devienne pas une formule Excel.
- 50 anecdotes à la fois, « Voir plus » pour la suite.
- Menu du haut : **Anecdotes**, **Lundis**, **Équipe**, **Formulaire** (admins) ; en haut à droite, son nom d'affichage, qui ouvre
  **Mon profil** (changer son nom, ou son adresse après confirmation par un lien).
- Deux rôles. **Éditeur** : tout sur les anecdotes (lire, trier, annoter, exporter, supprimer).
  **Admin** : en plus, ajouter un membre (adresse, nom d'affichage, rôle), changer un rôle,
  retirer quelqu'un (son compte est supprimé, les anecdotes restent). La base garde toujours au
  moins une admin, et un éditeur ne peut pas changer son propre rôle.
- **Formulaire** (admins) : les thèmes du formulaire public. Ajouter, modifier (titre, sous-titre,
  question du champ vide, dessin, animation), monter ou descendre, masquer, supprimer un thème qui
  n'a encore reçu aucune anecdote (sinon : le masquer). Le dessin se choisit parmi ceux du site ou
  se téléverse : réduit à 600 px et converti en WebP dans le navigateur, rangé dans le stockage
  Supabase (dossier public `dessins`, écrit par les admins seulement). En ligne en moins d'une minute.

## Les lundis

Le podcast sort chaque lundi : la page **Lundis** des coulisses range les anecdotes par épisode,
plusieurs semaines à l'avance, au lieu d'une sélection à la main.

- Chaque lundi est un épisode. En haut, la réserve en une ligne, puis le **prochain épisode**, le
  lundi à enregistrer (le premier qui n'est pas en pause), mis en avant. Les 4 prochains sont toujours là (un mois), « 4 lundis de
  plus » va plus loin ; l'épisode en ligne (le lundi de la semaine) vient après, en compact, et
  les lundis passés repliés en bas (8 à la fois).
- Prévoir : sur la carte d'une anecdote, le choix **Lundi** liste les lundis à venir avec ce qui y
  est déjà (« lun. 4 janv. · 32 min sur 45 ») et conseille le premier à remplir. Elle s'ajoute à
  la fin de l'épisode. Prévue, elle passe « retenue » si elle ne l'était pas ; écartée ou remise
  en « nouvelle », elle quitte son lundi. Filtre « Pas encore prévues » sur la page Anecdotes.
- Sur un lundi : les anecdotes dans l'ordre de lecture (titre, début du texte, note). Les actions
  sont rangées derrière « … » (rien ne se touche par mégarde pendant une lecture) : monter,
  descendre, déplacer sur un autre lundi, retirer (elle reste retenue). Une jauge additionne les
  durées à voix haute (150 mots par minute) face au temps visé : pleine à 5 minutes près (de 40 à
  50 min pour 45), elle prévient au-delà.
- **Mode focus**, pour l'enregistrement (deux personnes lisent à tour de rôle sur un même
  portable) : « Ouvrir en grand » sur un lundi, ou un clic sur le titre d'une anecdote, ouvre
  l'épisode en plein écran, une anecdote à la fois, en très gros (30 px au départ, de 20 à 48 avec
  A− / A+ ou les touches − et +, gardé sur ce navigateur). ← et → changent d'anecdote, Espace et ↓
  font défiler le texte, Échap ou ✕ referme ; « 2/5 · reste ~31 min » dit où on en est. L'écran
  ne se met pas en veille, ⛶ passe en plein écran. Une seule action change l'épisode, après
  confirmation : « Pas lue → réserve ». L'adresse `#lundis/AAAA-MM-JJ/N` garde la place : recharger
  rouvre la même anecdote. Si une autre personne range ou retire pendant la lecture, l'anecdote à
  l'écran reste (retirée : la suivante). Ni son, ni animation (`coulisses/focus.ts`).
- Réglages d'un lundi : un titre (« Spécial Saint-Valentin »), le temps visé, « Pas d'anecdotes ce
  lundi » (vacances, épisode spécial : il ne se choisit plus sur les cartes). Un lundi sans
  réglage vise le dernier temps choisi par l'équipe, 45 minutes au départ (les épisodes durent
  40 à 50 minutes).
- Le lundi de la sortie, ses anecdotes passent « lues à l'antenne » toutes seules
  (`publier_lundis()`, appelée à l'ouverture des coulisses et de la page Lundis). Si l'une a été
  coupée au montage : « Remettre en réserve » la rend retenue, sans lundi.
- **Ajouter depuis la réserve**, sur chaque lundi à venir qui n'est pas en pause : une fenêtre
  liste les retenues pas encore prévues (favorites d'abord, puis les plus anciennes ; le texte
  entier en dépliant). « Ajouter » la range à la fin de l'épisode, la jauge suit, on en ajoute
  plusieurs sans quitter le lundi. Réserve vide : un lien vers les nouvelles à trier.
- La réserve, en une ligne : les retenues pas encore prévues, leur durée, et combien de lundis
  elles remplissent (« 2 retenues pas encore prévues · 19 min · pas de quoi remplir un lundi »).
  À un lundi ou moins, un rappel de relancer un appel aux anecdotes sur Insta.
- Les dates qui comptent s'affichent sur leur semaine (Nouvel An, Saint-Valentin, 8 mars, fête des
  mères, grandes vacances, rentrée, Halloween, Noël, sortie de la BD), avec un lien vers les
  anecdotes pas encore prévues des thèmes qui vont avec (`coulisses/calendrier.ts`).
- Base : colonnes `lundi` (toujours un lundi), `rang` et `mots` (calculé) sur `anecdotes`, table
  `lundis` pour les réglages, sous les mêmes règles (l'équipe seule). Les jours sont comptés à
  l'heure de Paris. Le temps réel suit les anecdotes : un lundi rempli par une autre personne se
  met à jour ; les réglages, eux, au prochain affichage.

## Identité

- Rose du logo `#FF66C4`, rose pâle `#FFE5F5`, noir `#141114`, blanc. Le rose du Google Form
  (`#FF61F7`) jurait à côté du logo, celui du logo l'emporte.
- Téléphone en mode sombre : thème de nuit (fond noir `#141114`, textes et bordures rose pâle,
  ombres roses). Les panneaux roses (une de la page, BD, bandeau et porte des coulisses, barre de
  sélection) restent noir sur rose ; les dessins, au trait noir, gardent un fond clair. Le site
  déclare ses deux thèmes : le navigateur ne l'assombrit plus de lui-même.
- Titres en Anton (proche d'Impact, absent des téléphones), sous-titres en Playfair Display italique.
  Polices embarquées, aucun appel à Google Fonts.
- Logo : fichier original du podcast, seul le fond rose est rendu transparent.
- Dessins : détourés en stickers à partir des vidéos Instagram, un par thème.
- Animations avec Motion : le logo se pose comme un baiser, les stickers se collent, chaque dessin a
  son mouvement quand son thème est ouvert, et tous s'envolent après l'envoi. Tout est coupé si le
  téléphone demande de réduire les animations.
- Un seul thème clair.

## Modifier la page

- Thèmes : depuis les coulisses, page **Formulaire**. La table `themes` a le dernier mot.
  `src/themes.ts` garde les thèmes de départ, écrits dans la page à la construction (`src/rendu.ts`)
  pour un affichage immédiat ; au chargement, la page demande `/api/themes` et ne se réécrit que si
  quelque chose a changé (sinon, ou sans réponse en 2,5 s, elle garde ceux de la construction).
- Arrêter un thème sans perdre ses anecdotes : le masquer (interrupteur « Visible »).
- Ouverture à toutes (`POUR_TOUS`), lien « Je réserve », date de fin et règle « une fois par jour » de l'annonce de la BD : `src/bd.ts`.
  Textes et dessins de la modale : `index.html` (`#bd`).
- Mouvements des dessins : `src/animations.ts`.

## Sécurité et confidentialité

- Aucun service tiers sur la page publique : polices et images sont servies par le site, sans
  traceur ni statistiques. Elle ne parle qu'à notre API (testé), les coulisses qu'à Supabase.
- Politique de sécurité (CSP) écrite dans chaque page à la construction (`vite.config.ts`), plus des
  en-têtes posés par Vercel (`vercel.json`) : pas d'affichage dans un cadre, pas de devinette de type
  de fichier, aucune page d'origine transmise.
- Rien de ce qu'écrit une personne n'est réinjecté comme du HTML, ni dans la page ni dans les
  coulisses (testé avec une anecdote piégée).
- L'envoi part sans cookie ni page d'origine. Les journaux de Vercel ne contiennent jamais le texte
  des anecdotes. Vercel voit l'adresse IP, comme tout hébergeur : « anonyme » veut dire que le
  podcast ne sait pas qui écrit. L'identifiant anonyme de l'appareil ne change rien à ça : l'équipe
  voit qu'une même personne a écrit plusieurs anecdotes, jamais qui elle est.
- Droits de la base testés à chaque changement (`pnpm test:db`) : public, compte hors équipe,
  équipe, clé secrète, adresse non confirmée, compte bloqué, jeton qui reprend l'e-mail d'une autre.
- Faire partie de l'équipe = un compte Supabase à l'adresse confirmée, non bloqué, listé dans
  `equipe`. L'équipe ne peut changer que statut, favori et note ; jamais le texte ni la date.
- Dans `equipe`, chacun ne change que son nom ; le rôle, seule une admin le change (règle de la
  base, testée). L'adresse suit celle du compte Supabase.
- Limites d'envoi : 5 par connexion en 10 minutes (en IPv6, par bloc /64) et 300 par heure en tout,
  pour qu'on ne puisse pas remplir la base. Les empreintes d'adresses s'effacent après un jour.
- Fermé par défaut : une table ou fonction ajoutée plus tard dans `public` n'est pas ouverte à
  l'API tant qu'on ne l'a pas décidé.
- Sur GitHub, les tests n'ont que le droit de lire le dépôt.

## Tests

- `pnpm test` : la logique (envoi, API, réveil, filtres, export, calendrier des lundis,
  brouillon, modale), en quelques
  millisecondes.
- `pnpm test:db` : la migration et les droits de la base, sur un Postgres (local, ou celui de
  GitHub) qui imite Supabase.
- `pnpm test:e2e` : la page et les coulisses construites, dans de vrais navigateurs, sur 4 tailles
  d'écran, plus Safari sur iPhone sur GitHub. L'API et Supabase y sont imités
  (`e2e/faux-supabase.ts`), rien ne part en vrai. Les tests vérifient :
  - que rien ne dépasse de l'écran sur les côtés, avec des textes pièges, chaque thème ouvert, la
    modale ouverte et pendant les animations, et dans les coulisses ;
  - que le champ reste dans sa colonne et grandit au lieu de défiler ;
  - les parcours : envoi, envoi vide, panne réseau, refus du serveur, piège à robots, brouillon,
    « Tout effacer », clavier, stickers, modale de la BD ;
  - les coulisses : connexion, refus hors équipe, filtres et adresse, tri, statut, favori, note,
    échec d'une modification, suppression, même envoi, « Voir plus », export de plus de 1 000 ;
  - les lundis : prévoir depuis une carte, ordre, déplacer, retirer, bascule du lundi de la
    sortie et remise en réserve, réglages, réserve, dates qui comptent, temps réel ;
  - les zones à toucher (44 px minimum), le focus dans les fenêtres, l'accessibilité (axe) ;
  - qu'aucune erreur JavaScript ni fichier introuvable n'apparaît.
- Sur GitHub, tout tourne sur chaque envoi et chaque demande de fusion.

## Mise en ligne

Vercel, à chaque envoi sur `main` (voir `README.md`). Les balises `og:` d'`index.html` (aperçu du
lien sur Instagram, WhatsApp…) doivent porter l'adresse définitive du site.
