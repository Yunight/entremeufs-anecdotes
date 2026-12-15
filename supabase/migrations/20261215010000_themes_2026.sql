-- Les thèmes de 2026 (tri du fichier des réponses) : on garde, on remet en ligne d'anciens thèmes,
-- on en ajoute deux. Les dessins des nouveaux thèmes reprennent ceux du site : ils se changent
-- depuis les coulisses (page Formulaire). « Découverte de l'orgasme » et « EVJF » partent dans la
-- migration suivante, appliquée en même temps que la nouvelle page (l'ancienne les affiche encore).
insert into public.themes (slug, titre, sous_titre, invite, dessin, mouvement, ordre, actif) values
  ('ex', 'Les exs de la muerte', null, 'Alors, il a fait quoi ?', 'ex', 'soupir', 1, true),
  ('droles', 'Vos anecdotes drôles', 'Hontes, bourdes, etc.', 'La honte de ta vie, c''était quoi ?', 'droles', 'fouRire', 2, true),
  ('beaux-parents', 'Les beaux-parents (belles-mères) toxiques', null, 'Qu''est-ce qu''elle a encore dit ?', 'amities', 'tremblement', 3, true),
  ('rencontres', 'Rencontres improbables/insolites - j’ai rencontré l’amour, le vrai', 'Je veux vos plus belles anecdotes <3', 'Comment vous vous êtes rencontrés ?', 'coeur', 'battement', 4, true),
  ('famille', 'Parents/familles toxiques', null, 'Raconte, on t''écoute.', 'voisins', 'soupir', 5, true),
  ('mariages', 'Pires anecdotes de mariages', null, 'À quel moment ça a dérapé ?', 'evjf', 'saut', 6, true),
  ('mort-imminente', 'Expérience de mort imminente', null, 'Qu''est-ce qui s''est passé ?', 'orgasme', 'envol', 7, true),
  ('dates', 'Les pires dates', null, 'À quel moment t''as voulu partir ?', 'dates', 'courbette', 8, true),
  ('amities', 'Les amitiés toxiques', 'Le pire vice de tes potes, les crasses entre copines', 'Elle t''a fait quoi ?', 'amities', 'danse', 9, true),
  ('plus-age', 'Sortir avec femme/homme bcp plus âgé', null, 'Raconte-nous tout.', 'dates', 'balancier', 10, true),
  ('trompe', 'Comment j''ai découvert qu''il me trompait', 'Anecdotes insolites svp', 'Comment tu l''as grillé ?', 'trompe', 'vibreur', 11, true),
  ('voyage', 'Ma pire anecdote de voyage', null, 'Ça s''est passé où ?', 'voyage', 'balancier', 12, true),
  ('coeur', 'Vos courriers du cœur', 'Raconte-nous ton problème ma puce', 'Dis-nous tout', 'coeur', 'battement', 13, true),
  ('secret', 'Partagez-moi votre secret le plus sombre', 'Pas trop non plus ptdr on veut pas finir à la police', 'Promis, on dira rien.', 'trompe', 'vibreur', 14, true),
  ('voisins', 'Pires anecdotes de voisins', null, 'Qu''est-ce qu''ils ont encore fait ?', 'voisins', 'tremblement', 15, true),
  ('colocation', 'Vos pires anecdotes de colocation', null, 'C''était quoi, le pire ?', 'voisins', 'danse', 16, true),
  ('anecdote-folle', 'Vous avez une anecdote folle qui ne rentre nulle part ? La mettre ici', null, 'Vas-y, lâche-toi.', 'droles', 'fouRire', 17, true)
on conflict (slug) do update set titre = excluded.titre, sous_titre = excluded.sous_titre,
  invite = excluded.invite, dessin = excluded.dessin, mouvement = excluded.mouvement,
  ordre = excluded.ordre, actif = excluded.actif;
update public.themes set ordre = 90 + ordre where slug in ('orgasme', 'evjf');
