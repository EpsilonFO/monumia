-- Monumia Réseau : l'espace d'entraide entre membres (2026-12-05).
--
-- Première version, reprise du prototype « Monumia Réseau » : chacun entre avec
-- ce qu'il cherche et ce qu'il peut apporter, puis échange dans des
-- discussions (tout le réseau, sa région, son département, son type de lieu),
-- des groupes créés par les membres et des messages directs. S'y ajoutent les
-- infos du réseau, les relations, les recommandations, les points d'entraide
-- et le parrainage.
--
-- Rien ici n'est lu par le navigateur : toutes les tables sont écrites et lues
-- par le backend (service-role), derrière les gardes de `services/reseau.py`.
-- RLS activé et aucune policy, comme les autres tables de service.
--
-- Les listes fermées qui portent du sens produit (domaines d'entraide, travaux,
-- aides obtenues) sont tenues par le backend (`services/reseau.py`) et son
-- miroir `frontend/src/lib/reseau.ts`, pas par la base : elles vont bouger avec
-- les premiers retours, et une contrainte `check` imposerait une migration à
-- chaque retouche. La base ne ferme que les états techniques.


-- ---------------------------------------------------------------------------
-- 1. La carte de membre
-- ---------------------------------------------------------------------------
-- Une ligne par compte entré dans le réseau. Rien n'est publié tant que le
-- compte n'a pas rempli l'entrée : nom affiché, lieu, ce qu'il cherche, ce
-- qu'il apporte. Le lieu, la commune et la protection sont RECOPIÉS de la
-- fiche du monument choisi (et non lus par jointure) : c'est une carte de
-- visite, que le membre relit et corrige avant de la montrer.
create table public.reseau_profils (
    user_id uuid not null references public.users (id) on delete cascade,
    monument_id uuid references public.monuments (id) on delete set null,
    nom_affiche text not null check (char_length(nom_affiche) between 1 and 80),
    lieu text not null check (char_length(lieu) between 1 and 120),
    code_insee text,
    commune text not null default '',
    departement text not null default '',
    departement_num text not null default '',
    region text not null default '',
    region_code text not null default '',
    -- Centre de la COMMUNE (geo.api.gouv.fr), jamais l'adresse du bien.
    latitude double precision,
    longitude double precision,
    genre_lieu text not null default 'autre'
        check (genre_lieu in ('chateau', 'abbaye', 'manoir', 'eglise', 'autre')),
    protection text not null default 'non_protege',
    statut text not null default 'prive' check (statut in ('prive', 'public', 'asso')),
    bio text not null default '',
    site text not null default '',
    cherche text[] not null default '{}',
    apporte text[] not null default '{}',
    cherche_phrase text not null default '',
    apporte_phrase text not null default '',
    epoque text not null default '',
    travaux text[] not null default '{}',
    aides text[] not null default '{}',
    ouverture text check (ouverture in ('oui', 'saison', 'projet', 'non')),
    prochain_chantier text not null default '',
    parcours_fait boolean not null default false,
    -- « Parrain d'expérience » : volontaire pour accompagner un nouveau membre.
    mentor boolean not null default false,
    parrain_id uuid references public.users (id) on delete set null,
    -- Cumuls, recalculés par le backend depuis `reseau_points` et `reseau_avis`
    -- après chaque écriture : les relire est toujours juste, les incrémenter
    -- ne le serait pas (deux écritures concurrentes en perdraient une).
    points integer not null default 0,
    note_somme integer not null default 0,
    note_nombre integer not null default 0,
    -- Rang d'arrivée (« membre fondateur n° 14 »).
    numero bigint generated always as identity,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint reseau_profils_pkey primary key (user_id)
);

create index idx_reseau_profils_parrain on public.reseau_profils using btree (parrain_id);

create trigger reseau_profils_updated_at
    before update on public.reseau_profils
    for each row execute function public.update_updated_at();

alter table public.reseau_profils enable row level security;
revoke all on public.reseau_profils from anon, authenticated;


-- ---------------------------------------------------------------------------
-- 2. Les canaux : discussions, groupes, messages directs
-- ---------------------------------------------------------------------------
-- Trois genres, une seule table, parce qu'un message, une réaction et un
-- « lu jusqu'à » s'y comportent pareil :
--
--   * `discussion` — ouverte par Monumia, une par périmètre. Sa `cle` la
--     désigne : `nat`, `reg:<code région>`, `dep:<numéro>`, `type:<genre>`,
--     `statut:public`. Créée à la demande, à la première entrée d'un membre
--     du périmètre.
--   * `groupe`     — créé par un membre, public ou sur demande (`prive`).
--   * `direct`     — deux membres. `cle` = `direct:<uuid min>:<uuid max>`,
--     ce qui garantit une seule conversation par paire.
create table public.reseau_canaux (
    id uuid not null default gen_random_uuid(),
    genre text not null check (genre in ('discussion', 'groupe', 'direct')),
    cle text,
    nom text not null default '',
    description text not null default '',
    couleur text not null default '#0a369d',
    createur_id uuid references public.users (id) on delete set null,
    domaine text,
    territoire text not null default '',
    prive boolean not null default false,
    created_at timestamptz not null default now(),
    constraint reseau_canaux_pkey primary key (id),
    constraint reseau_canaux_cle_unique unique (cle),
    constraint reseau_canaux_cle_coherente check ((genre = 'groupe') = (cle is null))
);

alter table public.reseau_canaux enable row level security;
revoke all on public.reseau_canaux from anon, authenticated;

create table public.reseau_canal_membres (
    canal_id uuid not null references public.reseau_canaux (id) on delete cascade,
    user_id uuid not null references public.users (id) on delete cascade,
    -- `demande` : adhésion à un groupe privé en attente de son créateur.
    etat text not null default 'membre' check (etat in ('membre', 'demande')),
    -- Tout message postérieur compte comme non lu.
    lu_le timestamptz not null default now(),
    created_at timestamptz not null default now(),
    constraint reseau_canal_membres_pkey primary key (canal_id, user_id)
);

create index idx_reseau_canal_membres_user on public.reseau_canal_membres using btree (user_id);

alter table public.reseau_canal_membres enable row level security;
revoke all on public.reseau_canal_membres from anon, authenticated;


-- ---------------------------------------------------------------------------
-- 3. Les messages, leurs fils et leurs réactions
-- ---------------------------------------------------------------------------
create table public.reseau_messages (
    id uuid not null default gen_random_uuid(),
    canal_id uuid not null references public.reseau_canaux (id) on delete cascade,
    -- Nul = message de l'équipe Monumia (bienvenue, création d'un groupe).
    auteur_id uuid references public.users (id) on delete set null,
    -- Réponse dans un fil : un seul niveau, le parent est toujours un message
    -- de premier rang (tenu par le backend).
    parent_id uuid references public.reseau_messages (id) on delete cascade,
    texte text not null check (char_length(texte) between 1 and 4000),
    demande_aide boolean not null default false,
    -- Les membres que Monumia a désignés pour répondre à une demande d'aide.
    prevenus uuid[] not null default '{}',
    created_at timestamptz not null default now(),
    constraint reseau_messages_pkey primary key (id)
);

create index idx_reseau_messages_canal on public.reseau_messages using btree (canal_id, created_at);
create index idx_reseau_messages_parent on public.reseau_messages using btree (parent_id);
create index idx_reseau_messages_auteur on public.reseau_messages using btree (auteur_id);

alter table public.reseau_messages enable row level security;
revoke all on public.reseau_messages from anon, authenticated;

-- `canal_id` est recopié du message : le fil d'un canal se lit en une requête,
-- sans liste d'identifiants de messages dans l'URL.
create table public.reseau_reactions (
    message_id uuid not null references public.reseau_messages (id) on delete cascade,
    canal_id uuid not null references public.reseau_canaux (id) on delete cascade,
    user_id uuid not null references public.users (id) on delete cascade,
    emoji text not null check (char_length(emoji) between 1 and 16),
    created_at timestamptz not null default now(),
    constraint reseau_reactions_pkey primary key (message_id, user_id, emoji)
);

create index idx_reseau_reactions_canal on public.reseau_reactions using btree (canal_id);

alter table public.reseau_reactions enable row level security;
revoke all on public.reseau_reactions from anon, authenticated;


-- ---------------------------------------------------------------------------
-- 4. Les infos du réseau
-- ---------------------------------------------------------------------------
-- Une info est adressée à un périmètre, écrit comme la clé d'une discussion
-- (`nat`, `reg:84`, `dep:43`, `type:chateau`, `statut:public`).
create table public.reseau_infos (
    id uuid not null default gen_random_uuid(),
    auteur_id uuid not null references public.users (id) on delete cascade,
    genre text not null check (genre in ('aide', 'contact', 'alerte', 'evenement', 'retour')),
    audience text not null,
    texte text not null check (char_length(texte) between 1 and 2000),
    created_at timestamptz not null default now(),
    constraint reseau_infos_pkey primary key (id)
);

create index idx_reseau_infos_date on public.reseau_infos using btree (created_at desc);

alter table public.reseau_infos enable row level security;
revoke all on public.reseau_infos from anon, authenticated;

-- « Bien reçu ».
create table public.reseau_infos_recus (
    info_id uuid not null references public.reseau_infos (id) on delete cascade,
    user_id uuid not null references public.users (id) on delete cascade,
    created_at timestamptz not null default now(),
    constraint reseau_infos_recus_pkey primary key (info_id, user_id)
);

alter table public.reseau_infos_recus enable row level security;
revoke all on public.reseau_infos_recus from anon, authenticated;


-- ---------------------------------------------------------------------------
-- 5. Relations, recommandations, remerciements
-- ---------------------------------------------------------------------------
create table public.reseau_relations (
    demandeur_id uuid not null references public.users (id) on delete cascade,
    cible_id uuid not null references public.users (id) on delete cascade,
    etat text not null default 'demande' check (etat in ('demande', 'acceptee')),
    created_at timestamptz not null default now(),
    constraint reseau_relations_pkey primary key (demandeur_id, cible_id),
    constraint reseau_relations_pas_soi check (demandeur_id <> cible_id)
);

create index idx_reseau_relations_cible on public.reseau_relations using btree (cible_id);

alter table public.reseau_relations enable row level security;
revoke all on public.reseau_relations from anon, authenticated;

create table public.reseau_recommandations (
    id uuid not null default gen_random_uuid(),
    auteur_id uuid not null references public.users (id) on delete cascade,
    cible_id uuid not null references public.users (id) on delete cascade,
    domaine text not null,
    texte text not null check (char_length(texte) between 1 and 600),
    created_at timestamptz not null default now(),
    constraint reseau_recommandations_pkey primary key (id),
    constraint reseau_recommandations_pas_soi check (auteur_id <> cible_id),
    -- Une recommandation par sujet : en publier une seconde remplace la première.
    constraint reseau_recommandations_unique unique (auteur_id, cible_id, domaine)
);

create index idx_reseau_recommandations_cible on public.reseau_recommandations using btree (cible_id);

alter table public.reseau_recommandations enable row level security;
revoke all on public.reseau_recommandations from anon, authenticated;

-- « Dites merci » : l'auteur d'une demande d'aide note une réponse reçue dans
-- son fil. Une note par réponse.
create table public.reseau_avis (
    auteur_id uuid not null references public.users (id) on delete cascade,
    message_id uuid not null references public.reseau_messages (id) on delete cascade,
    cible_id uuid not null references public.users (id) on delete cascade,
    note integer not null check (note between 1 and 5),
    created_at timestamptz not null default now(),
    constraint reseau_avis_pkey primary key (auteur_id, message_id),
    constraint reseau_avis_pas_soi check (auteur_id <> cible_id)
);

create index idx_reseau_avis_cible on public.reseau_avis using btree (cible_id);

alter table public.reseau_avis enable row level security;
revoke all on public.reseau_avis from anon, authenticated;


-- ---------------------------------------------------------------------------
-- 6. Les points d'entraide
-- ---------------------------------------------------------------------------
-- Un journal, pas un compteur : chaque ligne dit pourquoi les points ont été
-- gagnés, et la clé (compte, motif, référence) rend chaque gain unique. Rejouer
-- une écriture ne crédite pas deux fois.
create table public.reseau_points (
    user_id uuid not null references public.users (id) on delete cascade,
    motif text not null,
    ref text not null,
    points integer not null,
    created_at timestamptz not null default now(),
    constraint reseau_points_pkey primary key (user_id, motif, ref)
);

alter table public.reseau_points enable row level security;
revoke all on public.reseau_points from anon, authenticated;


-- ---------------------------------------------------------------------------
-- 7. Le parrainage
-- ---------------------------------------------------------------------------
-- Une invitation nominative. L'état (« invité », « inscrit », « actif ») n'est
-- PAS stocké : il se relit à chaque affichage, en cherchant un compte à cette
-- adresse puis sa carte de membre. Rien à brancher sur l'inscription.
create table public.reseau_parrainages (
    id uuid not null default gen_random_uuid(),
    parrain_id uuid not null references public.users (id) on delete cascade,
    nom text not null check (char_length(nom) between 1 and 120),
    lieu text not null check (char_length(lieu) between 1 and 160),
    -- En minuscules, sans espaces autour (tenu par le backend).
    email text not null,
    mot text not null default '',
    relance_le timestamptz,
    created_at timestamptz not null default now(),
    constraint reseau_parrainages_pkey primary key (id),
    constraint reseau_parrainages_unique unique (parrain_id, email)
);

create index idx_reseau_parrainages_email on public.reseau_parrainages using btree (email);

alter table public.reseau_parrainages enable row level security;
revoke all on public.reseau_parrainages from anon, authenticated;
