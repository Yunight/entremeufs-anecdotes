# Entre Meufs : les anecdotes

La page « Raconte ton anecdote » du podcast Entre Meufs, avec sa propre base de données :

- **`/`** : la page publique, celle du dépôt `entremeufs`, qui envoie désormais à notre API ;
- **`/coulisses/`** : le tableau de bord de l'équipe pour lire, trier, chercher, annoter et
  exporter les anecdotes (toutes celles des filtres, ou une sélection cochée à la main). Les
  longues histoires se lisent en entier, avec leur durée à voix haute. Les admins y règlent aussi les thèmes du
  formulaire public (page **Formulaire**), et y importent les réponses d'un Excel (.xlsx) : cases
  noires ou grises (déjà lues), doublons et réponses déjà en base écartés.

Stack : Vite+ (TypeScript, Tailwind, daisyUI), Supabase (Postgres + connexion par e-mail), Vercel
(site + fonctions `api/`). Choix et règles détaillés : [`docs/design.md`](docs/design.md).

```
api/            fonctions Vercel : /api/anecdotes (dépôt), /api/themes (thèmes à jour), /api/reveil (anti-pause)
serveur/        leur code, testé
src/            la page publique
coulisses/      le tableau de bord
supabase/       la migration (tables, droits) et ses tests
e2e/            tests dans de vrais navigateurs
```

## Mise en route (une seule fois)

### 1. Supabase

1. Créer un projet sur [supabase.com](https://supabase.com) (région Europe, Paris ou Francfort).
2. **SQL Editor** : coller et lancer `supabase/migrations/20261212000000_anecdotes.sql`.
   (Ou, avec la CLI : `supabase link` puis `supabase db push`.)
3. **Authentication → Sign In / Providers** : laisser « Email » actif, **désactiver « Allow new
   users to sign up »**. Personne ne peut alors se créer un compte tout seul.
4. **Authentication → URL Configuration** : _Site URL_ = `https://<ton-site>.vercel.app/coulisses/`,
   et ajouter la même adresse dans _Redirect URLs_. C'est là que ramène le lien de l'e-mail de
   connexion : il suffit de cliquer dessus.
   La connexion se fait uniquement par ce lien magique (pas de code à recopier). Facultatif, avec
   un SMTP à soi (Resend, Brevo…) : **Authentication → Emails → Magic Link** permet de mettre
   l'e-mail en français :
   ```html
   <h2>Les coulisses d'Entre Meufs</h2>
   <p><a href="{{ .ConfirmationURL }}">Entrer dans les coulisses</a></p>
   <p>Ce lien ne sert qu'une fois et expire vite.</p>
   ```
   Sans SMTP à soi, les modèles ne sont pas modifiables (l'e-mail reste en anglais, « Sign in ») et
   Supabase n'envoie que quelques mails par heure : assez pour une petite équipe.
5. La première admin (les suivantes s'ajoutent depuis la page **Équipe** des coulisses) :
   - **Authentication → Users → Add user → Create new user** avec son adresse (sans mot de passe,
     « Auto confirm » coché) ;
   - **SQL Editor** :
     `insert into public.equipe (user_id, email, nom, role) select id, email, 'Prénom', 'admin' from auth.users where email = 'prenom@exemple.fr';`
6. **Project Settings → API Keys** : noter l'adresse du projet, la clé publiable
   (`sb_publishable_…`) et la clé secrète (`sb_secret_…`).

Les mails de connexion de Supabase sont limités sur l'offre gratuite (quelques-uns par heure) : assez
pour une petite équipe. Au-delà, brancher un service d'envoi (Resend, Brevo…) dans **Authentication →
Emails → SMTP Settings**.

### 2. Vercel

1. **Add New → Project**, importer ce dépôt GitHub. Vercel lit `vercel.json` : rien à régler sur la
   construction.
2. **Settings → Environment Variables** (Production et Preview) :

   | Variable                        | Valeur                                                  |
   | ------------------------------- | ------------------------------------------------------- |
   | `VITE_SUPABASE_URL`             | `https://xxxx.supabase.co`                              |
   | `VITE_SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_…` (publique, sans danger)              |
   | `SUPABASE_URL`                  | la même adresse                                         |
   | `SUPABASE_SECRET_KEY`           | `sb_secret_…` (**secrète** : seulement ici)             |
   | `EMPREINTE_SEL`                 | une longue chaîne au hasard (`openssl rand -base64 32`) |
   | `CRON_SECRET`                   | une autre chaîne au hasard (protège `/api/reveil`)      |
   | `ENABLE_EXPERIMENTAL_COREPACK`  | `1` (pour la bonne version de pnpm)                     |

3. Déployer. Chaque envoi sur `main` remet le site en ligne, chaque branche a son aperçu.
4. Mettre l'adresse définitive dans les balises `og:` d'`index.html`.

### 3. Ne jamais laisser Supabase se mettre en pause

L'offre gratuite de Supabase met en pause un projet sans activité pendant une semaine. Deux réveils
s'en chargent :

- **Vercel Cron**, chaque jour à 6 h 17 (UTC) : il appelle `/api/reveil`, qui fait une vraie
  requête à la base. Rien à faire de plus que régler `CRON_SECRET`. Vérifier dans **Settings →
  Cron Jobs** qu'il apparaît.
- **GitHub Actions**, en secours, tous les trois jours (`.github/workflows/reveil.yml`). Dans
  **Settings → Secrets and variables → Actions** du dépôt : variable `SITE_URL` (adresse du site)
  et secret `CRON_SECRET` (le même que sur Vercel). Attention : GitHub coupe les tâches planifiées
  d'un dépôt sans aucun envoi pendant 60 jours, d'où Vercel en premier.

Pour vérifier à la main :
`curl -H "Authorization: Bearer $CRON_SECRET" https://<site>/api/reveil` répond « Supabase est
réveillé ».

## Travailler sur le projet

Il faut Node 24 et pnpm 12 (`corepack enable`).

```sh
pnpm install
cp .env.example .env.local   # puis remplir avec un projet Supabase de test
pnpm dev                     # page sur http://localhost:5173, coulisses sur /coulisses/
```

En local, `/api/anecdotes` et `/api/themes` tournent dans Vite avec les mêmes variables ; `/dessins/…`
(dessins téléversés) est relayé vers le stockage Supabase.

| Commande        | Ce qu'elle vérifie                                                        |
| --------------- | ------------------------------------------------------------------------- |
| `pnpm test`     | la logique : API, réveil, filtres, export, brouillon, modale              |
| `pnpm test:db`  | la migration et les droits, sur un Postgres local (`PGURL` pour un autre) |
| `pnpm test:e2e` | la page et les coulisses dans de vrais navigateurs, 4 tailles d'écran     |
| `vp lint`       | le code                                                                   |

Tout tourne sur GitHub à chaque envoi (`.github/workflows/verifications.yml`).

## Reprendre les anciennes réponses du Google Form

Exporter les réponses en CSV depuis Google Forms, puis les importer dans la table `anecdotes`
(une ligne par anecdote : `envoi` = un identifiant par ligne du formulaire, `theme` = le slug du
thème, `texte`, `cree_le` = l'horodatage). Je peux écrire ce script d'import si besoin.
