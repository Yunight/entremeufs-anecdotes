# Lundis : mode focus pour l'enregistrement, et page réorganisée

22 décembre 2026. Conception validée par l'équipe avant tout code.

## Pourquoi

Le podcast s'enregistre sur **un seul PC portable**, avec **deux personnes côte à côte qui lisent
les anecdotes à tour de rôle**. Aujourd'hui, sur la page Lundis :

- le lundi à enregistrer n'est pas visible à l'ouverture : l'intro, la réserve et « Cette semaine »
  (l'épisode déjà en ligne) remplissent l'écran ; sur téléphone, la réserve seule le remplit ;
- un texte déplié s'affiche en petit au milieu de la liste et repousse le reste de l'épisode loin
  en bas : illisible à 60-80 cm, de biais, à deux ;
- ↑ ↓ Déplacer Retirer sont sur chaque anecdote : du bruit, et un « Retirer » touché par erreur
  pendant une lecture ;
- « Piocher dans la réserve » fait quitter la page et perdre le lundi qu'on remplissait.

## Objectifs

1. Un **mode focus** : un lundi en grand, une anecdote à la fois, lisible par deux personnes à
   distance, qu'on fait avancer sans bruit pendant l'enregistrement.
2. Une page qui met **le prochain lundi en premier**.
3. Moins de boutons visibles sur chaque anecdote.
4. **Ajouter depuis la réserve** sans quitter le lundi.

**Hors sujet** : synchroniser plusieurs écrans (un seul portable), défilement automatique façon
prompteur, chronomètre d'enregistrement, champ « qui lit » (la note de l'équipe suffit),
glisser-déposer.

**À éviter absolument** : modifier l'épisode par erreur pendant l'enregistrement ; tout bruit,
son, animation ou encart du temps réel dans le mode focus ; perdre sa place (rechargement, autre
personne qui change le lundi).

## Approches envisagées

- **Retenue : un calque plein écran sur la page Lundis, avec sa propre adresse.** Les données sont
  déjà chargées, la connexion est la même ; un rechargement garde la place.
- Une page séparée : il faudrait se reconnecter et tout recharger, sans rien gagner.
- Une fenêtre à part pour un second écran : inutile avec un seul portable.
- Un export PDF : ne suit pas les changements, pas de navigation.

## Le mode focus

```
┌───────────────────────────────────────────────────────┐
│ Lundi 28 déc. · ●●○○○ 2/5 · reste ~31 min  A− A+  ⛶ ✕ │
│                                                       │
│   LES EXS DE LA MUERTE · 7 min                        │
│   ┃ Note : Léa la lit                                 │
│                                                       │
│   Mon ex m'a renvoyé ma brosse                        │
│   à dents par la Poste. Je vous                       │
│   jure que c'est vrai…                                │
│                                                       │
│   ← Précédente                        Suivante →      │
└───────────────────────────────────────────────────────┘
```

- **Ouverture** : « Ouvrir en grand » sur chaque lundi qui a des anecdotes (bouton principal sur le
  prochain lundi), et un clic sur une anecdote de la liste ouvre le mode focus sur elle. Le
  dépliage du texte dans la liste disparaît.
- **Adresse** : `#lundis/AAAA-MM-JJ/N` (N = place dans l'épisode, à partir de 1). Recharger la page,
  ou l'ouvrir depuis l'historique, rouvre le même lundi à la même anecdote. Une adresse invalide
  (pas un lundi, lundi sans anecdote) ramène sur `#lundis`.
- **Lecture** : texte d'environ 30 px au départ, lignes d'environ 60 signes, contraste fort, thème
  du site (jour ou nuit). En tête : thème, dessin, durée ; la **note de l'équipe** mise en évidence
  au-dessus du texte.
- **Taille** : A− / A+ (et les touches `-` / `+`), de 20 à 48 px par pas de 2, gardée dans le
  navigateur (`localStorage`).
- **Navigation** : ← / → changent d'anecdote ; Espace et ↓ font défiler un texte long (le navigateur
  le fait déjà) ; deux grands boutons Précédente / Suivante pour le pavé tactile ; les points de
  progression sont cliquables (« Aller à l'anecdote 3 »). En changeant d'anecdote, on revient en
  haut du texte. Ni son, ni animation.
- **Repères** : « 2/5 » et « reste ~31 min » (durée de l'anecdote affichée et des suivantes).
- **Plein écran** : ⛶ (API Fullscreen), caché si le navigateur ne l'a pas.
- **Pas de veille** : tant que le mode focus est ouvert, l'écran ne s'éteint pas (Wake Lock),
  redemandé au retour sur l'onglet ; rien si le navigateur ne l'a pas.
- **Sortie** : Échap ou ✕, retour sur la page Lundis, au lundi qu'on lisait.
- **Une seule action** qui change l'épisode : « Pas lue → réserve », après confirmation. L'anecdote
  quitte le lundi (et redevient « retenue » si elle était déjà passée « lue ») ; le mode focus
  passe à la suivante, ou se ferme s'il n'en reste aucune.
- **Temps réel** : si une autre personne change le lundi, la liste suit, mais l'anecdote à l'écran
  reste la même ; si elle a été retirée, on passe à celle qui la suivait. Aucun encart.
- **Accessibilité** : `<dialog>` modal (focus gardé dedans, Échap natif), position annoncée aux
  lecteurs d'écran, boutons nommés, vérifié par axe de jour et de nuit.

## La page réorganisée

Dans l'ordre :

1. Titre et intro en une phrase.
2. **La réserve en une ligne** : « 2 retenues pas encore prévues · 19 min » + le rappel Insta s'il
   y a lieu + « Voir la réserve ». « Prêts d'avance » reste, en petit.
3. **Le prochain lundi** en premier, en grand, avec « Ouvrir en grand » en bouton principal.
4. Les autres lundis à venir (4 au départ), puis « 4 lundis de plus ».
5. **L'épisode en ligne** (le lundi de la semaine), en compact : date, nombre, durée, « Ouvrir en
   grand », « Remettre en réserve » par anecdote.
6. Les lundis passés, repliés.

Sur chaque anecdote d'un lundi à venir : rang, dessin, thème, durée, début du texte, note, et un
bouton **« … »** (menu) : Monter, Descendre, Déplacer vers (la liste des lundis), Retirer. Après une
action, le focus revient sur le « … » de la même anecdote.

## Ajouter depuis la réserve

« Ajouter depuis la réserve » sur chaque lundi à venir qui n'est pas en pause (remplace « Piocher
dans la réserve ») ouvre une fenêtre :

- en tête, le lundi et sa jauge, mise à jour à chaque ajout (« 32 min sur 45 ») ;
- les retenues sans lundi, favorites d'abord puis les plus anciennes : thème, durée, début du texte
  (le texte entier en dépliant), bouton « Ajouter » (à la fin de l'épisode) ;
- on peut en ajouter plusieurs ; une anecdote ajoutée sort de la liste ;
- réserve vide : un message, et un lien vers les nouvelles anecdotes à trier.

## Contraintes

- Même pile : TypeScript sans framework, Tailwind + daisyUI, CSP stricte (pas de script en ligne).
- Aucun changement de base de données : tout existe (`lundi`, `rang`, `mots`, statuts, temps réel).
- Interface en français, mêmes mots que le reste des coulisses.
- Tests : logique pure en tests unitaires (temps restant, anecdote suivante après un retrait,
  taille du texte bornée, lecture de l'adresse) ; parcours en navigateur (ouvrir, naviguer au
  clavier, recharger, Échap, « Pas lue → réserve », temps réel, menu « … », fenêtre de la réserve,
  ordre de la page) ; axe de jour et de nuit ; rien ne déborde sur les 4 tailles d'écran ; Safari
  sur GitHub.

## Laissé au choix de qui construit

Les tailles exactes, les espacements, les libellés secondaires, le découpage en fichiers
(`coulisses/focus.ts` pour le mode focus semble naturel), et la façon d'afficher le dessin.
